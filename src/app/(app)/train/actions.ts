"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isDateStr } from "@/domain/dates";
import { MUSCLE_GROUPS } from "@/domain/training";
import { fromKg, toKg } from "@/domain/units";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { createExercise, createWorkout, deleteWorkout, lastSessionFor, updateWorkout } from "@/server/services/workouts";
import { ServiceError } from "@/server/services/tasks";
import { assertSession } from "@/server/session";

/** Weights arrive in the user's display unit and are stored in kilograms. */
const payload = z.object({
  date: z.string().refine(isDateStr),
  notes: z.string().max(5000),
  exercises: z
    .array(
      z.object({
        exerciseId: z.number().int().positive(),
        sets: z.array(z.object({ reps: z.number().int().min(0).max(1000), weight: z.number().min(0).max(2000), isWarmup: z.boolean() })).min(1).max(50),
      }),
    )
    .min(1)
    .max(30),
});

export type WorkoutPayload = z.infer<typeof payload>;

export async function saveWorkoutAction(id: number | null, data: WorkoutPayload): Promise<{ id?: number; error?: boolean }> {
  await assertSession();
  const parsed = payload.safeParse(data);
  if (!parsed.success) return { error: true };
  const ctx = makeCtx(getDb());
  const unit = ctx.settings.weightUnit;
  const input = {
    date: parsed.data.date,
    notes: parsed.data.notes,
    exercises: parsed.data.exercises.map((e) => ({ exerciseId: e.exerciseId, sets: e.sets.map((s) => ({ reps: s.reps, weightKg: toKg(s.weight, unit), isWarmup: s.isWarmup })) })),
  };
  try {
    const savedId = id ? (updateWorkout(ctx, id, input), id) : createWorkout(ctx, input).id;
    revalidatePath("/train", "layout");
    return { id: savedId };
  } catch (e) {
    if (e instanceof ServiceError || e instanceof z.ZodError) return { error: true };
    throw e;
  }
}

export async function deleteWorkoutAction(id: number): Promise<void> {
  await assertSession();
  deleteWorkout(makeCtx(getDb()), z.number().int().positive().parse(id));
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
