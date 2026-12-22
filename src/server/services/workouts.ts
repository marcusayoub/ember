import { and, asc, desc, eq, gte, lt, lte, max, sql } from "drizzle-orm";
import { z } from "zod";
import { addDays, isDateStr } from "@/domain/dates";
import { filterRange, MUSCLE_GROUPS, radarTotals, strengthSeries, type StrengthRange } from "@/domain/training";
import type { Ctx } from "../clock";
import { exercises, workoutRoutines, workouts, workoutSets } from "../db/schema";
import { directWriter, type Writer } from "../actions/writer";
import { ServiceError } from "./tasks";

export type ExerciseRow = typeof exercises.$inferSelect;
export type WorkoutRow = typeof workouts.$inferSelect;

const dateStr = z.string().refine(isDateStr, "bad date");

export const setInput = z.object({
  reps: z.number().int().min(0).max(1000),
  weightKg: z.number().min(0).max(1000),
  isWarmup: z.boolean().default(false),
});

export const workoutInput = z.object({
  date: dateStr,
  notes: z.string().max(5000).default(""),
  /** A saved workout this session follows. Sets are optional either way. */
  routineId: z.number().int().positive().nullable().default(null),
  exercises: z
    .array(z.object({ exerciseId: z.number().int().positive(), sets: z.array(setInput).min(1).max(50) }))
    .max(30),
});

export function listExercises(ctx: Ctx): ExerciseRow[] {
  return ctx.db.select().from(exercises).orderBy(asc(exercises.name)).all();
}

export function getExercise(ctx: Ctx, id: number): ExerciseRow | null {
  return ctx.db.select().from(exercises).where(eq(exercises.id, id)).get() ?? null;
}

export const exerciseInput = z.object({
  name: z.string().trim().min(1).max(100),
  muscleGroup: z.enum(MUSCLE_GROUPS),
  isBodyweight: z.boolean().default(false),
});

export function createExercise(ctx: Ctx, input: z.input<typeof exerciseInput>, w: Writer = directWriter(ctx.db)): ExerciseRow {
  const d = exerciseInput.parse(input);
  const existing = ctx.db
    .select()
    .from(exercises)
    .where(sql`lower(${exercises.name}) = lower(${d.name})`)
    .get();
  if (existing) return existing;
  return w.insert("exercises", { ...d, isCustom: true }) as unknown as ExerciseRow;
}

/** Adds exercises with their sets to a workout, after any exercises it already has. */
function insertSets(ctx: Ctx, workoutId: number, list: z.infer<typeof workoutInput>["exercises"], w: Writer): number {
  const start = ctx.db
    .select({ m: max(workoutSets.exercisePosition) })
    .from(workoutSets)
    .where(eq(workoutSets.workoutId, workoutId))
    .get();
  let pos = (start?.m ?? -1) + 1;
  let count = 0;
  for (const ex of list) {
    if (!getExercise(ctx, ex.exerciseId)) throw new ServiceError("not_found");
    ex.sets.forEach((s, i) => {
      w.insert("workout_sets", { workoutId, exerciseId: ex.exerciseId, exercisePosition: pos, setPosition: i, reps: s.reps, weightKg: s.weightKg, isWarmup: s.isWarmup });
      count += 1;
    });
    pos += 1;
  }
  return count;
}

/** The saved workout's link and name for a workout row; the name is kept as it was when logged. */
function routineFields(ctx: Ctx, routineId: number | null): { routineId: number | null; title: string } {
  if (routineId === null) return { routineId: null, title: "" };
  const r = ctx.db.select().from(workoutRoutines).where(eq(workoutRoutines.id, routineId)).get();
  if (!r) throw new ServiceError("not_found");
  return { routineId: r.id, title: r.name };
}

export function createWorkout(ctx: Ctx, input: z.input<typeof workoutInput>, w: Writer = directWriter(ctx.db)): WorkoutRow {
  const d = workoutInput.parse(input);
  return ctx.db.transaction(() => {
    const row = w.insert("workouts", { date: d.date, notes: d.notes, ...routineFields(ctx, d.routineId) }) as unknown as WorkoutRow;
    insertSets(ctx, row.id, d.exercises, w);
    return row;
  });
}

/** For the agent: adds to the day's workout if there is one, otherwise starts one. */
export function appendToWorkout(ctx: Ctx, date: string, list: z.input<typeof workoutInput>["exercises"], w: Writer): { workout: WorkoutRow; sets: number } {
  const parsed = workoutInput.shape.exercises.parse(list);
  const existing = ctx.db.select().from(workouts).where(eq(workouts.date, date)).orderBy(desc(workouts.id)).get();
  const workout = existing ?? (w.insert("workouts", { date, notes: "" }) as unknown as WorkoutRow);
  const sets = insertSets(ctx, workout.id, parsed, w);
  return { workout, sets };
}

/** A user edit replaces the whole workout in one transaction; every set goes through the writer, so Undo restores the old one. */
export function updateWorkout(ctx: Ctx, id: number, input: z.input<typeof workoutInput>, w: Writer = directWriter(ctx.db)): WorkoutRow {
  const d = workoutInput.parse(input);
  return ctx.db.transaction(() => {
    const found = ctx.db.select().from(workouts).where(eq(workouts.id, id)).get();
    if (!found) throw new ServiceError("not_found");
    // Keep the name it was logged with unless the saved workout itself changed.
    const routine = d.routineId === found.routineId ? { routineId: found.routineId, title: found.title } : routineFields(ctx, d.routineId);
    const row = w.update("workouts", id, { date: d.date, notes: d.notes, ...routine }) as unknown as WorkoutRow;
    const sets = ctx.db.select({ id: workoutSets.id }).from(workoutSets).where(eq(workoutSets.workoutId, id)).all();
    for (const s of sets) w.delete("workout_sets", s.id);
    insertSets(ctx, id, d.exercises, w);
    return row;
  });
}

/** Deletes the sets one by one through the writer, so Undo can bring the whole workout back. */
export function deleteWorkout(ctx: Ctx, id: number, w: Writer = directWriter(ctx.db)): void {
  ctx.db.transaction(() => {
    const sets = ctx.db.select({ id: workoutSets.id }).from(workoutSets).where(eq(workoutSets.workoutId, id)).all();
    for (const s of sets) w.delete("workout_sets", s.id);
    w.delete("workouts", id);
  });
}

export interface WorkoutDetail extends WorkoutRow {
  exercises: Array<{ exercise: ExerciseRow; sets: Array<{ reps: number; weightKg: number; isWarmup: boolean }> }>;
}

export function getWorkout(ctx: Ctx, id: number): WorkoutDetail | null {
  const w = ctx.db.select().from(workouts).where(eq(workouts.id, id)).get();
  if (!w) return null;
  return { ...w, exercises: groupSets(ctx, [w.id]).get(w.id) ?? [] };
}

function groupSets(ctx: Ctx, ids: number[]) {
  const out = new Map<number, WorkoutDetail["exercises"]>();
  if (!ids.length) return out;
  const rows = ctx.db
    .select({ set: workoutSets, exercise: exercises })
    .from(workoutSets)
    .innerJoin(exercises, eq(workoutSets.exerciseId, exercises.id))
    .where(sql`${workoutSets.workoutId} in ${ids}`)
    .orderBy(asc(workoutSets.workoutId), asc(workoutSets.exercisePosition), asc(workoutSets.setPosition))
    .all();
  const pos = new Map<string, WorkoutDetail["exercises"][number]>();
  for (const r of rows) {
    const key = `${r.set.workoutId}:${r.set.exercisePosition}`;
    let group = pos.get(key);
    if (!group) {
      group = { exercise: r.exercise, sets: [] };
      pos.set(key, group);
      const list = out.get(r.set.workoutId) ?? [];
      list.push(group);
      out.set(r.set.workoutId, list);
    }
    group.sets.push({ reps: r.set.reps, weightKg: r.set.weightKg, isWarmup: r.set.isWarmup });
  }
  return out;
}

export function listWorkouts(ctx: Ctx, opts: { limit?: number; date?: string; from?: string; to?: string } = {}): WorkoutDetail[] {
  const conds = [];
  if (opts.date) conds.push(eq(workouts.date, opts.date));
  if (opts.from) conds.push(gte(workouts.date, opts.from));
  if (opts.to) conds.push(lte(workouts.date, opts.to));
  const rows = ctx.db
    .select()
    .from(workouts)
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(desc(workouts.date), desc(workouts.id))
    .limit(opts.limit ?? 20)
    .all();
  const sets = groupSets(
    ctx,
    rows.map((r) => r.id),
  );
  return rows.map((r) => ({ ...r, exercises: sets.get(r.id) ?? [] }));
}

/** The most recent session of an exercise before a date, for display while logging. */
export function lastSessionFor(ctx: Ctx, exerciseId: number, beforeDate: string, excludeWorkoutId?: number) {
  const row = ctx.db
    .select({ workoutId: workoutSets.workoutId, date: workouts.date })
    .from(workoutSets)
    .innerJoin(workouts, eq(workoutSets.workoutId, workouts.id))
    .where(and(eq(workoutSets.exerciseId, exerciseId), lte(workouts.date, beforeDate), excludeWorkoutId ? sql`${workouts.id} <> ${excludeWorkoutId}` : undefined))
    .orderBy(desc(workouts.date), desc(workouts.id))
    .get();
  if (!row) return null;
  const sets = ctx.db
    .select({ reps: workoutSets.reps, weightKg: workoutSets.weightKg, isWarmup: workoutSets.isWarmup })
    .from(workoutSets)
    .where(and(eq(workoutSets.workoutId, row.workoutId), eq(workoutSets.exerciseId, exerciseId)))
    .orderBy(asc(workoutSets.exercisePosition), asc(workoutSets.setPosition))
    .all();
  return { date: row.date, sets };
}

/** Everything the Train charts need. */
export function trainingCharts(ctx: Ctx, opts: { exerciseId?: number; range?: StrengthRange } = {}) {
  const yearAgo = addDays(ctx.today, -400);
  const recent = ctx.db
    .select({ date: workouts.date, isWarmup: workoutSets.isWarmup, muscleGroup: exercises.muscleGroup })
    .from(workoutSets)
    .innerJoin(workouts, eq(workoutSets.workoutId, workouts.id))
    .innerJoin(exercises, eq(workoutSets.exerciseId, exercises.id))
    .where(and(gte(workouts.date, yearAgo), lte(workouts.date, ctx.today)))
    .all();
  // Lifts with history, most logged first, for the strength picker.
  const lifts = ctx.db
    .select({ id: exercises.id, name: exercises.name, isBodyweight: exercises.isBodyweight, n: sql<number>`count(*)` })
    .from(workoutSets)
    .innerJoin(exercises, eq(workoutSets.exerciseId, exercises.id))
    .groupBy(exercises.id)
    .orderBy(desc(sql`count(*)`))
    .all();
  const lift = lifts.find((l) => l.id === opts.exerciseId) ?? lifts[0] ?? null;
  let strength = null;
  if (lift) {
    const sets = ctx.db
      .select({ workoutId: workoutSets.workoutId, date: workouts.date, reps: workoutSets.reps, weightKg: workoutSets.weightKg, isWarmup: workoutSets.isWarmup })
      .from(workoutSets)
      .innerJoin(workouts, eq(workoutSets.workoutId, workouts.id))
      .where(and(eq(workoutSets.exerciseId, lift.id), lt(workouts.date, addDays(ctx.today, 1))))
      .all();
    const series = strengthSeries(sets, lift.isBodyweight);
    strength = { lift, kind: series.kind, points: filterRange(series.points, opts.range ?? "3m", ctx.today) };
  }
  return {
    radar: radarTotals(recent, ctx.today),
    lifts: lifts.map((l) => ({ id: l.id, name: l.name })),
    strength,
  };
}
