import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { goalProgress, milestoneProgress, nextMilestone } from "@/domain/alignment";
import { isDateStr } from "@/domain/dates";
import type { Ctx } from "../clock";
import { goals, LIFE_AREAS, milestones, tasks } from "../db/schema";
import { directWriter, type Writer } from "../actions/writer";
import { ServiceError } from "./tasks";

export type GoalRow = typeof goals.$inferSelect;
export type MilestoneRow = typeof milestones.$inferSelect;

const optionalDate = z
  .string()
  .refine((s) => s === "" || isDateStr(s))
  .transform((s) => (s === "" ? null : s))
  .nullable()
  .optional();

export const goalInput = z.object({
  title: z.string().trim().min(1).max(200),
  area: z.enum(LIFE_AREAS),
  why: z.string().trim().max(2000).default(""),
  targetDate: optionalDate,
  status: z.enum(["active", "achieved", "dropped"]).optional(),
});

export const milestoneInput = z.object({
  goalId: z.number().int().positive(),
  title: z.string().trim().min(1).max(200),
  measure: z.string().trim().max(500).default(""),
  targetDate: optionalDate,
});

export function createGoal(ctx: Ctx, input: z.input<typeof goalInput>, w: Writer = directWriter(ctx.db)): GoalRow {
  const d = goalInput.parse(input);
  return w.insert("goals", { title: d.title, area: d.area, why: d.why, targetDate: d.targetDate ?? null, status: d.status ?? "active" }) as GoalRow;
}

export function updateGoal(ctx: Ctx, id: number, input: Partial<z.input<typeof goalInput>>, w: Writer = directWriter(ctx.db)): void {
  const d = goalInput.partial().parse(input);
  const patch = Object.fromEntries(Object.entries(d).filter(([, v]) => v !== undefined));
  if (!ctx.db.select({ id: goals.id }).from(goals).where(eq(goals.id, id)).get()) throw new ServiceError("goal_not_found");
  if (Object.keys(patch).length) w.update("goals", id, patch);
}

export function deleteGoal(ctx: Ctx, id: number): void {
  ctx.db.delete(goals).where(eq(goals.id, id)).run();
}

export function createMilestone(ctx: Ctx, input: z.input<typeof milestoneInput>, w: Writer = directWriter(ctx.db)): MilestoneRow {
  const d = milestoneInput.parse(input);
  if (!ctx.db.select().from(goals).where(eq(goals.id, d.goalId)).get()) throw new ServiceError("goal_not_found");
  const last = ctx.db.select({ p: milestones.position }).from(milestones).where(eq(milestones.goalId, d.goalId)).orderBy(desc(milestones.position)).get();
  return w.insert("milestones", { goalId: d.goalId, title: d.title, measure: d.measure, targetDate: d.targetDate ?? null, position: (last?.p ?? -1) + 1 }) as MilestoneRow;
}

function assertMilestone(ctx: Ctx, id: number): void {
  if (!ctx.db.select({ id: milestones.id }).from(milestones).where(eq(milestones.id, id)).get()) throw new ServiceError("milestone_not_found");
}

export function updateMilestone(ctx: Ctx, id: number, input: Partial<Omit<z.input<typeof milestoneInput>, "goalId">>, w: Writer = directWriter(ctx.db)): void {
  const d = milestoneInput.omit({ goalId: true }).partial().parse(input);
  const patch = Object.fromEntries(Object.entries(d).filter(([, v]) => v !== undefined));
  assertMilestone(ctx, id);
  if (Object.keys(patch).length) w.update("milestones", id, patch);
}

export function getMilestone(ctx: Ctx, id: number): MilestoneRow | null {
  return ctx.db.select().from(milestones).where(eq(milestones.id, id)).get() ?? null;
}

/** Achievement is marked by hand: finishing the listed tasks does not prove the outcome. */
export function setMilestoneAchieved(ctx: Ctx, id: number, achieved: boolean, w: Writer = directWriter(ctx.db)): void {
  assertMilestone(ctx, id);
  w.update("milestones", id, { achievedAt: achieved ? ctx.now.toISOString() : null });
}

/** Unlinks the milestone's tasks first, through the writer, so Undo can relink them. */
export function deleteMilestone(ctx: Ctx, id: number, w: Writer = directWriter(ctx.db)): void {
  ctx.db.transaction(() => {
    const linked = ctx.db.select({ id: tasks.id }).from(tasks).where(eq(tasks.milestoneId, id)).all();
    for (const t of linked) w.update("tasks", t.id, { milestoneId: null });
    w.delete("milestones", id);
  });
}

export interface MilestoneView extends MilestoneRow {
  progress: { done: number; total: number };
}

export interface GoalView extends GoalRow {
  milestones: MilestoneView[];
  progress: { achieved: number; total: number };
}

export function listGoals(ctx: Ctx, opts: { status?: GoalRow["status"] } = {}): GoalView[] {
  const gs = ctx.db
    .select()
    .from(goals)
    .where(opts.status ? eq(goals.status, opts.status) : undefined)
    .orderBy(asc(goals.status), asc(goals.targetDate), asc(goals.id))
    .all();
  const ms = ctx.db.select().from(milestones).orderBy(asc(milestones.position), asc(milestones.id)).all();
  const ts = ctx.db
    .select({ milestoneId: tasks.milestoneId, completedAt: tasks.completedAt, deletedAt: tasks.deletedAt })
    .from(tasks)
    .all();
  return gs.map((g) => {
    const gms = ms
      .filter((m) => m.goalId === g.id)
      .map((m) => ({ ...m, progress: milestoneProgress(ts.filter((t) => t.milestoneId === m.id)) }));
    return { ...g, milestones: gms, progress: goalProgress(gms) };
  });
}

export function getGoal(ctx: Ctx, id: number): GoalView | null {
  return listGoals(ctx).find((g) => g.id === id) ?? null;
}

/** Milestones that tasks can link to, with their goal titles. */
export function linkableMilestones(ctx: Ctx) {
  return ctx.db
    .select({ id: milestones.id, title: milestones.title, goalId: goals.id, goalTitle: goals.title })
    .from(milestones)
    .innerJoin(goals, eq(milestones.goalId, goals.id))
    .where(and(eq(goals.status, "active"), isNull(milestones.achievedAt)))
    .orderBy(asc(goals.title), asc(milestones.position))
    .all();
}

export function findNextMilestone(ctx: Ctx) {
  const rows = ctx.db
    .select({ title: milestones.title, goalTitle: goals.title, goalStatus: goals.status, targetDate: milestones.targetDate, achievedAt: milestones.achievedAt })
    .from(milestones)
    .innerJoin(goals, eq(milestones.goalId, goals.id))
    .all();
  return nextMilestone(rows, ctx.today);
}
