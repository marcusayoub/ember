import { and, asc, eq, gt, isNull, lt } from "drizzle-orm";
import { z } from "zod";
import { isDateStr } from "@/domain/dates";
import { planRollover, rescheduleTask as planReschedule } from "@/domain/rollover";
import type { Ctx } from "../clock";
import { goals, milestones, tasks } from "../db/schema";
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
}

function taskViewQuery(ctx: Ctx) {
  return ctx.db
    .select({
      task: tasks,
      milestoneTitle: milestones.title,
      goalId: goals.id,
      goalTitle: goals.title,
    })
    .from(tasks)
    .leftJoin(milestones, eq(tasks.milestoneId, milestones.id))
    .leftJoin(goals, eq(milestones.goalId, goals.id));
}

function toView(r: { task: TaskRow; milestoneTitle: string | null; goalId: number | null; goalTitle: string | null }): TaskView {
  return { ...r.task, milestoneTitle: r.milestoneTitle, goalId: r.goalId, goalTitle: r.goalTitle };
}

/** Tasks scheduled for a date, open first, then done. */
export function tasksForDate(ctx: Ctx, date: string): TaskView[] {
  return taskViewQuery(ctx)
    .where(and(eq(tasks.scheduledDate, date), isNull(tasks.deletedAt)))
    .orderBy(asc(tasks.completedAt), asc(tasks.id))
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

/** Open tasks dated after today, soonest first. */
export function upcomingTasks(ctx: Ctx): TaskView[] {
  return taskViewQuery(ctx)
    .where(and(gt(tasks.scheduledDate, ctx.today), isNull(tasks.completedAt), isNull(tasks.deletedAt)))
    .orderBy(asc(tasks.scheduledDate), asc(tasks.id))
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
});

export function createTask(ctx: Ctx, input: z.input<typeof createTaskInput>, w: Writer = directWriter(ctx.db)): TaskRow {
  const data = createTaskInput.parse(input);
  if (data.milestoneId) {
    const m = ctx.db.select().from(milestones).where(eq(milestones.id, data.milestoneId)).get();
    if (!m) throw new ServiceError("milestone_not_found");
  }
  const date = data.scheduledDate ?? ctx.today;
  return w.insert("tasks", {
    title: data.title,
    scheduledDate: date,
    originalDate: date,
    milestoneId: data.milestoneId ?? null,
  }) as TaskRow;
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

export function renameTask(ctx: Ctx, id: number, title: string, w: Writer = directWriter(ctx.db)): TaskRow {
  return w.update("tasks", id, { title: z.string().trim().min(1).max(300).parse(title) }) as TaskRow;
}

/** Soft delete. Never offered to the agent. */
export function deleteTask(ctx: Ctx, id: number, w: Writer = directWriter(ctx.db)): TaskRow {
  return w.update("tasks", id, { deletedAt: ctx.now.toISOString() }) as TaskRow;
}

/** Undo of a delete. Never offered to the agent. */
export function restoreTask(ctx: Ctx, id: number, w: Writer = directWriter(ctx.db)): TaskRow {
  if (!getTask(ctx, id)) throw new ServiceError("task_not_found");
  return w.update("tasks", id, { deletedAt: null }) as TaskRow;
}

export function allTasksForAlignment(ctx: Ctx) {
  return ctx.db.select({ scheduledDate: tasks.scheduledDate, milestoneId: tasks.milestoneId, deletedAt: tasks.deletedAt }).from(tasks).all();
}
