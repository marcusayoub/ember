import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, lt, sql } from "drizzle-orm";
import { z } from "zod";
import { isDateStr } from "@/domain/dates";
import { planRollover, rescheduleTask as planReschedule } from "@/domain/rollover";
import type { Ctx } from "../clock";
import { goals, milestones, taskCategories, tasks } from "../db/schema";
import { directWriter, type Writer } from "../actions/writer";

export type TaskRow = typeof tasks.$inferSelect;

export class ServiceError extends Error {
  constructor(
    public code: string,
    message?: string,
  ) {
    super(message ?? code);
  }
}

const dateSchema = z.string().refine(isDateStr, "Invalid date");

/** Moves open past tasks to today. Idempotent, so it runs both at midnight and whenever the app opens. */
export function runRollover(ctx: Ctx): number {
  const open = ctx.db
    .select()
    .from(tasks)
    .where(and(isNull(tasks.completedAt), isNull(tasks.deletedAt), lt(tasks.scheduledDate, ctx.today)))
    .all();
  const plan = planRollover(open, ctx.today);
  if (plan.length === 0) return 0;
  ctx.db.transaction((tx) => {
    for (const p of plan) {
      tx.update(tasks).set({ scheduledDate: p.scheduledDate, rolloverCount: p.rolloverCount, lastRolloverDate: p.lastRolloverDate }).where(eq(tasks.id, p.id)).run();
    }
  });
  return plan.length;
}

export interface TaskView extends TaskRow {
  milestoneTitle: string | null;
  goalId: number | null;
  goalTitle: string | null;
  categoryName: string | null;
}

function taskViewQuery(ctx: Ctx) {
  return ctx.db
    .select({
      task: tasks,
      milestoneTitle: milestones.title,
      goalId: goals.id,
      goalTitle: goals.title,
      categoryName: taskCategories.name,
    })
    .from(tasks)
    .leftJoin(milestones, eq(tasks.milestoneId, milestones.id))
    .leftJoin(goals, eq(milestones.goalId, goals.id))
    .leftJoin(taskCategories, eq(tasks.categoryId, taskCategories.id));
}

function toView(r: { task: TaskRow; milestoneTitle: string | null; goalId: number | null; goalTitle: string | null; categoryName: string | null }): TaskView {
  return { ...r.task, milestoneTitle: r.milestoneTitle, goalId: r.goalId, goalTitle: r.goalTitle, categoryName: r.categoryName };
}

/** Tasks scheduled for a date in the user's order, open first, then done. */
export function tasksForDate(ctx: Ctx, date: string): TaskView[] {
  return taskViewQuery(ctx)
    .where(and(eq(tasks.scheduledDate, date), isNull(tasks.deletedAt)))
    .orderBy(asc(tasks.position), asc(tasks.id))
    .all()
    .map(toView)
    .sort((a, b) => Number(Boolean(a.completedAt)) - Number(Boolean(b.completedAt)));
}

export function tasksForMilestone(ctx: Ctx, milestoneId: number): TaskView[] {
  return taskViewQuery(ctx)
    .where(and(eq(tasks.milestoneId, milestoneId), isNull(tasks.deletedAt)))
    .orderBy(asc(tasks.scheduledDate), asc(tasks.id))
    .all()
    .map(toView);
}

export function getTask(ctx: Ctx, id: number): TaskRow | null {
  return ctx.db.select().from(tasks).where(eq(tasks.id, id)).get() ?? null;
}

/** Open tasks dated after today, soonest first, each day in the user's order. */
export function upcomingTasks(ctx: Ctx): TaskView[] {
  return taskViewQuery(ctx)
    .where(and(gt(tasks.scheduledDate, ctx.today), isNull(tasks.completedAt), isNull(tasks.deletedAt)))
    .orderBy(asc(tasks.scheduledDate), asc(tasks.position), asc(tasks.id))
    .all()
    .map(toView);
}

export function openTasks(ctx: Ctx): TaskView[] {
  return taskViewQuery(ctx)
    .where(and(isNull(tasks.completedAt), isNull(tasks.deletedAt)))
    .orderBy(asc(tasks.scheduledDate), asc(tasks.id))
    .all()
    .map(toView);
}

export const createTaskInput = z.object({
  title: z.string().trim().min(1).max(300),
  scheduledDate: dateSchema.optional(),
  milestoneId: z.number().int().positive().nullable().optional(),
  categoryId: z.number().int().positive().nullable().optional(),
});

function assertCategory(ctx: Ctx, categoryId: number | null | undefined) {
  if (categoryId && !ctx.db.select({ id: taskCategories.id }).from(taskCategories).where(eq(taskCategories.id, categoryId)).get()) {
    throw new ServiceError("category_not_found");
  }
}

export function createTask(ctx: Ctx, input: z.input<typeof createTaskInput>, w: Writer = directWriter(ctx.db)): TaskRow {
  const data = createTaskInput.parse(input);
  if (data.milestoneId) {
    const m = ctx.db.select().from(milestones).where(eq(milestones.id, data.milestoneId)).get();
    if (!m) throw new ServiceError("milestone_not_found");
  }
  assertCategory(ctx, data.categoryId);
  const date = data.scheduledDate ?? ctx.today;
  // After every other task, so a new task goes to the end of whichever list shows it.
  const last = ctx.db.select({ max: sql<number | null>`max(${tasks.position})` }).from(tasks).get()?.max ?? -1;
  return w.insert("tasks", {
    title: data.title,
    scheduledDate: date,
    originalDate: date,
    milestoneId: data.milestoneId ?? null,
    categoryId: data.categoryId ?? null,
    position: last + 1,
  }) as TaskRow;
}

export const taskOrderInput = z.array(z.number().int().positive()).min(1).max(500).refine((ids) => new Set(ids).size === ids.length, "Repeated task");

/**
 * Saves the order of one list as the user dragged it: the first id goes first. Only the listed tasks move,
 * and only those whose place changed are written. Deleted or unknown tasks refuse the whole order.
 */
export function reorderTasks(ctx: Ctx, ids: number[], w: Writer = directWriter(ctx.db)): void {
  const order = taskOrderInput.parse(ids);
  ctx.db.transaction((tx) => {
    const rows = tx.select({ id: tasks.id, position: tasks.position }).from(tasks).where(and(inArray(tasks.id, order), isNull(tasks.deletedAt))).all();
    if (rows.length !== order.length) throw new ServiceError("task_not_found");
    const was = new Map(rows.map((r) => [r.id, r.position]));
    order.forEach((id, position) => {
      if (was.get(id) !== position) w.update("tasks", id, { position });
    });
  });
}

export function setTaskDone(ctx: Ctx, id: number, done: boolean, w: Writer = directWriter(ctx.db)): TaskRow {
  const t = getTask(ctx, id);
  if (!t || t.deletedAt) throw new ServiceError("task_not_found");
  return w.update("tasks", id, { completedAt: done ? (t.completedAt ?? ctx.now.toISOString()) : null }) as TaskRow;
}

export function rescheduleTask(ctx: Ctx, id: number, date: string, w: Writer = directWriter(ctx.db)): TaskRow {
  dateSchema.parse(date);
  const t = getTask(ctx, id);
  if (!t || t.deletedAt) throw new ServiceError("task_not_found");
  return w.update("tasks", id, planReschedule(t, date, ctx.today)) as TaskRow;
}

export function linkTask(ctx: Ctx, id: number, milestoneId: number | null, w: Writer = directWriter(ctx.db)): TaskRow {
  if (milestoneId !== null && !ctx.db.select().from(milestones).where(eq(milestones.id, milestoneId)).get()) {
    throw new ServiceError("milestone_not_found");
  }
  return w.update("tasks", id, { milestoneId }) as TaskRow;
}

export function setTaskCategory(ctx: Ctx, id: number, categoryId: number | null, w: Writer = directWriter(ctx.db)): TaskRow {
  const t = getTask(ctx, id);
  if (!t || t.deletedAt) throw new ServiceError("task_not_found");
  assertCategory(ctx, categoryId);
  return w.update("tasks", id, { categoryId }) as TaskRow;
}

export function renameTask(ctx: Ctx, id: number, title: string, w: Writer = directWriter(ctx.db)): TaskRow {
  return w.update("tasks", id, { title: z.string().trim().min(1).max(300).parse(title) }) as TaskRow;
}

/** Soft delete. The agent reaches it only through a confirmed pending action. */
export function deleteTask(ctx: Ctx, id: number, w: Writer = directWriter(ctx.db)): TaskRow {
  return w.update("tasks", id, { deletedAt: ctx.now.toISOString() }) as TaskRow;
}

/** Deleted tasks, most recent first, so a deleted one can be found by name and restored. */
export function deletedTasks(ctx: Ctx, limit = 30): TaskRow[] {
  return ctx.db.select().from(tasks).where(isNotNull(tasks.deletedAt)).orderBy(desc(tasks.deletedAt), desc(tasks.id)).limit(limit).all();
}

/** Restores a deleted task, for the list's Undo. */
export function restoreTask(ctx: Ctx, id: number, w: Writer = directWriter(ctx.db)): TaskRow {
  if (!getTask(ctx, id)) throw new ServiceError("task_not_found");
  return w.update("tasks", id, { deletedAt: null }) as TaskRow;
}

export function allTasksForAlignment(ctx: Ctx) {
  return ctx.db.select({ scheduledDate: tasks.scheduledDate, milestoneId: tasks.milestoneId, deletedAt: tasks.deletedAt }).from(tasks).all();
}
