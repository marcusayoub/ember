import { and, asc, desc, eq, lte, max } from "drizzle-orm";
import { z } from "zod";
import { dayOfWeek, isDateStr, localDate } from "@/domain/dates";
import { type Consistency, consistency } from "@/domain/training";
import type { Ctx } from "../clock";
import { workoutRoutines, workouts } from "../db/schema";
import { directWriter, type Writer } from "../actions/writer";
import { ServiceError } from "./tasks";
import { trackingStart } from "./tracking";
import { deletePlansForRoutine } from "./workoutPlans";

export type RoutineRow = typeof workoutRoutines.$inferSelect;
type WorkoutRow = typeof workouts.$inferSelect;

export const routineInput = z.object({
  name: z.string().trim().min(1).max(80),
  details: z.string().max(4000).default(""),
  days: z
    .array(z.number().int().min(1).max(7))
    .max(7)
    .default([])
    .transform((d) => [...new Set(d)].sort((a, b) => a - b)),
});

export function listRoutines(ctx: Ctx): RoutineRow[] {
  return ctx.db.select().from(workoutRoutines).orderBy(asc(workoutRoutines.position), asc(workoutRoutines.id)).all();
}

export function getRoutine(ctx: Ctx, id: number): RoutineRow | null {
  return ctx.db.select().from(workoutRoutines).where(eq(workoutRoutines.id, id)).get() ?? null;
}

export function createRoutine(ctx: Ctx, input: z.input<typeof routineInput>, w: Writer = directWriter(ctx.db)): RoutineRow {
  const d = routineInput.parse(input);
  const last = ctx.db.select({ p: max(workoutRoutines.position) }).from(workoutRoutines).get();
  return w.insert("workout_routines", { ...d, position: (last?.p ?? -1) + 1, createdAt: ctx.now.toISOString() }) as unknown as RoutineRow;
}

/** Renaming leaves workouts already logged with the name they had. */
export function updateRoutine(ctx: Ctx, id: number, input: z.input<typeof routineInput>, w: Writer = directWriter(ctx.db)): void {
  const d = routineInput.parse(input);
  if (!getRoutine(ctx, id)) throw new ServiceError("not_found");
  w.update("workout_routines", id, d);
}

/** Workouts logged from it keep their date and name, and lose only the link. */
export function deleteRoutine(ctx: Ctx, id: number, w: Writer = directWriter(ctx.db)): void {
  ctx.db.transaction((tx) => {
    const linked = tx.select({ id: workouts.id }).from(workouts).where(eq(workouts.routineId, id)).all();
    for (const l of linked) w.update("workouts", l.id, { routineId: null });
    deletePlansForRoutine(ctx, id, w);
    w.delete("workout_routines", id);
  });
}

/** Saved workouts usually done on the weekday of a date. */
export function routinesForDate(ctx: Ctx, date: string): RoutineRow[] {
  const day = dayOfWeek(date);
  return listRoutines(ctx).filter((r) => r.days.includes(day));
}

/** The week view on Train, from the day the user started: every day with a workout, against the saved workouts planned from the day each was saved. */
export function trainingConsistency(ctx: Ctx): Consistency {
  const trainedDays = ctx.db
    .selectDistinct({ date: workouts.date })
    .from(workouts)
    .where(lte(workouts.date, ctx.today))
    .all()
    .map((r) => r.date);
  const planned = listRoutines(ctx).map((r) => ({ name: r.name, days: r.days, from: localDate(new Date(r.createdAt), ctx.settings.timezone) }));
  return consistency({ trainedDays, planned, today: ctx.today, weekStart: ctx.settings.weekStart, start: trackingStart(ctx) });
}

/** Today's logged workouts that came from a saved workout, by routine id. */
export function loggedRoutineIds(ctx: Ctx, date: string): Set<number> {
  const rows = ctx.db.select({ id: workouts.routineId }).from(workouts).where(eq(workouts.date, date)).all();
  return new Set(rows.map((r) => r.id).filter((id): id is number => id !== null));
}

/** Workouts logged today from one saved workout; unlogging removes all of them. */
export function todaysRoutineWorkouts(ctx: Ctx, routineId: number): WorkoutRow[] {
  return ctx.db
    .select()
    .from(workouts)
    .where(and(eq(workouts.date, ctx.today), eq(workouts.routineId, routineId)))
    .all() as WorkoutRow[];
}

/**
 * Logs a saved workout for a date, with no sets. Logging the same one twice for a day returns the
 * first, so a double tap or a repeated voice note cannot make a duplicate.
 */
export function logRoutine(ctx: Ctx, input: { routineId: number; date: string; notes?: string }, w: Writer = directWriter(ctx.db)): { workout: WorkoutRow; routine: RoutineRow; created: boolean } {
  if (!isDateStr(input.date) || input.date > ctx.today) throw new ServiceError("bad_date");
  const routine = getRoutine(ctx, input.routineId);
  if (!routine) throw new ServiceError("not_found");
  const existing = ctx.db
    .select()
    .from(workouts)
    .where(and(eq(workouts.date, input.date), eq(workouts.routineId, routine.id)))
    .orderBy(desc(workouts.id))
    .get();
  if (existing) return { workout: existing, routine, created: false };
  const workout = w.insert("workouts", { date: input.date, notes: input.notes ?? "", routineId: routine.id, title: routine.name }) as unknown as WorkoutRow;
  return { workout, routine, created: true };
}
