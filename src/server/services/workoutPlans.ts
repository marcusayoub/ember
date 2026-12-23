// Workouts changed for one day. A plan replaces what Train shows for that saved workout on that date; the saved
// workout itself is never changed. Every write goes through a Writer, so Undo puts things back.
import { and, asc, eq, isNull } from "drizzle-orm";
import type { Ctx } from "../clock";
import { workoutPlans } from "../db/schema";
import { directWriter, type Writer } from "../actions/writer";

export type WorkoutPlanRow = typeof workoutPlans.$inferSelect;

export function plansForDate(ctx: Ctx, date: string): WorkoutPlanRow[] {
  return ctx.db.select().from(workoutPlans).where(eq(workoutPlans.date, date)).orderBy(asc(workoutPlans.id)).all();
}

/** Sets the plan for one saved workout (or none) on a date, replacing one already there. */
export function setWorkoutPlan(ctx: Ctx, input: { date: string; routineId: number | null; details: string }, w: Writer = directWriter(ctx.db)): WorkoutPlanRow {
  const details = input.details.trim();
  const same = ctx.db
    .select()
    .from(workoutPlans)
    .where(and(eq(workoutPlans.date, input.date), input.routineId === null ? isNull(workoutPlans.routineId) : eq(workoutPlans.routineId, input.routineId)))
    .get();
  if (same) return w.update("workout_plans", same.id, { details }) as unknown as WorkoutPlanRow;
  return w.insert("workout_plans", { date: input.date, routineId: input.routineId, details, createdAt: ctx.now.toISOString() }) as unknown as WorkoutPlanRow;
}

/** Removes the plans made for a saved workout, before the saved workout itself is deleted. */
export function deletePlansForRoutine(ctx: Ctx, routineId: number, w: Writer): void {
  const rows = ctx.db.select({ id: workoutPlans.id }).from(workoutPlans).where(eq(workoutPlans.routineId, routineId)).all();
  for (const r of rows) w.delete("workout_plans", r.id);
}
