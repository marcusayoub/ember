"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { formatShortDate, isDateStr } from "@/domain/dates";
import { MUSCLE_GROUPS } from "@/domain/training";
import { fromKg, toKg } from "@/domain/units";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { undoable } from "@/server/actions/undoable";
import { createExercise, createWorkout, deleteWorkout, getWorkout, lastSessionFor, updateWorkout } from "@/server/services/workouts";
import { createRoutine, deleteRoutine, getRoutine, logRoutine, todaysRoutineWorkouts, updateRoutine } from "@/server/services/routines";
import type { ActionResult } from "@/app/(app)/actions";
import { copy } from "@/copy";
import { ServiceError } from "@/server/services/tasks";
import { assertSession } from "@/server/session";

/** Weights arrive in the user's display unit and are stored in kilograms. */
const payload = z.object({
  date: z.string().refine(isDateStr),
  notes: z.string().max(5000),
  routineId: z.number().int().positive().nullable(),
  exercises: z
    .array(
      z.object({
        exerciseId: z.number().int().positive(),
        sets: z.array(z.object({ reps: z.number().int().min(0).max(1000), weight: z.number().min(0).max(2000), isWarmup: z.boolean() })).min(1).max(50),
      }),
    )
    .max(30),
});

export type WorkoutPayload = z.infer<typeof payload>;

export async function saveWorkoutAction(id: number | null, data: WorkoutPayload): Promise<{ id?: number; error?: boolean; empty?: boolean }> {
  await assertSession();
  const parsed = payload.safeParse(data);
  if (!parsed.success) return { error: true };
  // Sets are optional, but a workout needs something: a saved workout, an exercise or a note.
  if (parsed.data.routineId === null && parsed.data.exercises.length === 0 && !parsed.data.notes.trim()) return { error: true, empty: true };
  const ctx = makeCtx(getDb());
  const unit = ctx.settings.weightUnit;
  const input = {
    date: parsed.data.date,
    notes: parsed.data.notes,
    routineId: parsed.data.routineId,
    exercises: parsed.data.exercises.map((e) => ({ exerciseId: e.exerciseId, sets: e.sets.map((s) => ({ reps: s.reps, weightKg: toKg(s.weight, unit), isWarmup: s.isWarmup })) })),
  };
  try {
    let savedId = id ?? 0;
    await undoable((c, w) => {
      const row = id ? updateWorkout(c, id, input, w) : createWorkout(c, input, w);
      savedId = row.id;
      return copy.undo.workoutSaved(formatShortDate(row.date));
    });
    revalidatePath("/train", "layout");
    return { id: savedId };
  } catch (e) {
    if (e instanceof ServiceError || e instanceof z.ZodError) return { error: true };
    throw e;
  }
}

export async function deleteWorkoutAction(id: number): Promise<void> {
  await assertSession();
  await undoable((c, w) => {
    // Already gone, say from a double tap: nothing to write, so no batch and no toast.
    const found = getWorkout(c, z.number().int().positive().parse(id));
    if (!found) return "";
    deleteWorkout(c, found.id, w);
    return copy.undo.workoutDeleted(formatShortDate(found.date));
  });
  revalidatePath("/train", "layout");
}

export async function createExerciseAction(name: string, muscleGroup: string, isBodyweight: boolean) {
  await assertSession();
  const parsed = z.object({ name: z.string().trim().min(1).max(100), muscleGroup: z.enum(MUSCLE_GROUPS), isBodyweight: z.boolean() }).safeParse({ name, muscleGroup, isBodyweight });
  if (!parsed.success) return { error: true as const };
  const ex = createExercise(makeCtx(getDb()), parsed.data);
  return { exercise: { id: ex.id, name: ex.name, muscleGroup: ex.muscleGroup, isBodyweight: ex.isBodyweight } };
}

/** The last session of an exercise, in the display unit, shown while logging. */
export async function lastSessionAction(exerciseId: number, date: string, excludeWorkoutId: number | null) {
  await assertSession();
  if (!isDateStr(date)) return null;
  const ctx = makeCtx(getDb());
  const s = lastSessionFor(ctx, z.number().int().positive().parse(exerciseId), date, excludeWorkoutId ?? undefined);
  if (!s) return null;
  const unit = ctx.settings.weightUnit;
  return { date: s.date, sets: s.sets.map((x) => ({ reps: x.reps, weight: Math.round(fromKg(x.weightKg, unit) * 10) / 10, isWarmup: x.isWarmup })) };
}

// Saved workouts

const routineId = z.coerce.number().int().positive();

function routineFrom(form: FormData) {
  return {
    name: String(form.get("name") ?? ""),
    details: String(form.get("details") ?? ""),
    days: form.getAll("days").map((d) => Number(d)),
  };
}

async function runRoutine(fn: () => void | Promise<void>): Promise<ActionResult> {
  await assertSession();
  try {
    await fn();
  } catch (e) {
    if (e instanceof ServiceError || e instanceof z.ZodError) return { error: copy.app.saveFailed };
    throw e;
  }
  revalidatePath("/train", "layout");
  return { ok: true };
}

/** One tap: logs a saved workout for today with no sets, and offers Undo. */
export async function logRoutineAction(id: number): Promise<ActionResult> {
  return runRoutine(() =>
    undoable((c, w) => {
      const { routine } = logRoutine(c, { routineId: routineId.parse(id), date: c.today }, w);
      return copy.undo.workoutLogged(routine.name);
    }),
  );
}

/**
 * Takes a saved workout back off today: every workout logged from it today goes, with any sets added since,
 * and Undo brings them back.
 */
export async function unlogRoutineAction(id: number): Promise<ActionResult> {
  return runRoutine(() =>
    undoable((c, w) => {
      const routine = getRoutine(c, routineId.parse(id));
      if (!routine) throw new ServiceError("not_found");
      for (const workout of todaysRoutineWorkouts(c, routine.id)) deleteWorkout(c, workout.id, w);
      return copy.undo.workoutUnlogged(routine.name);
    }),
  );
}

export async function createRoutineAction(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const res = await runRoutine(() =>
    undoable((c, w) => {
      const r = createRoutine(c, routineFrom(form), w);
      return copy.undo.routineAdded(r.name);
    }),
  );
  if (res.ok) redirect("/train/routines");
  return res;
}

export async function updateRoutineAction(id: number, _prev: ActionResult, form: FormData): Promise<ActionResult> {
  const res = await runRoutine(() =>
    undoable((c, w) => {
      const fields = routineFrom(form);
      updateRoutine(c, routineId.parse(id), fields, w);
      return copy.undo.routineSaved(fields.name.trim());
    }),
  );
  if (res.ok) redirect("/train/routines");
  return res;
}

export async function deleteRoutineAction(id: number): Promise<void> {
  await assertSession();
  await undoable((c, w) => {
    const routine = getRoutine(c, routineId.parse(id));
    if (!routine) return "";
    deleteRoutine(c, routine.id, w);
    return copy.undo.routineDeleted(routine.name);
  });
  revalidatePath("/train", "layout");
  redirect("/train/routines");
}
