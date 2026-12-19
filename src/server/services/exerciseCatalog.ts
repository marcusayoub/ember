import { sql } from "drizzle-orm";
import type { MuscleGroup } from "@/domain/training";
import type { Db } from "../db";
import { exercises } from "../db/schema";

/** About 40 common exercises, each with one primary muscle group. */
export const EXERCISE_CATALOG: Array<{ name: string; muscleGroup: MuscleGroup; isBodyweight?: boolean }> = [
  { name: "Bench press", muscleGroup: "Chest" },
  { name: "Incline bench press", muscleGroup: "Chest" },
  { name: "Dumbbell bench press", muscleGroup: "Chest" },
  { name: "Incline dumbbell press", muscleGroup: "Chest" },
  { name: "Chest fly", muscleGroup: "Chest" },
  { name: "Push up", muscleGroup: "Chest", isBodyweight: true },
  { name: "Dip", muscleGroup: "Chest", isBodyweight: true },
  { name: "Deadlift", muscleGroup: "Back" },
  { name: "Barbell row", muscleGroup: "Back" },
  { name: "Dumbbell row", muscleGroup: "Back" },
  { name: "Pull up", muscleGroup: "Back", isBodyweight: true },
  { name: "Chin up", muscleGroup: "Back", isBodyweight: true },
  { name: "Lat pulldown", muscleGroup: "Back" },
  { name: "Seated cable row", muscleGroup: "Back" },
  { name: "Face pull", muscleGroup: "Shoulders" },
  { name: "Overhead press", muscleGroup: "Shoulders" },
  { name: "Dumbbell shoulder press", muscleGroup: "Shoulders" },
  { name: "Lateral raise", muscleGroup: "Shoulders" },
  { name: "Rear delt fly", muscleGroup: "Shoulders" },
  { name: "Barbell curl", muscleGroup: "Arms" },
  { name: "Dumbbell curl", muscleGroup: "Arms" },
  { name: "Hammer curl", muscleGroup: "Arms" },
  { name: "Triceps pushdown", muscleGroup: "Arms" },
  { name: "Skull crusher", muscleGroup: "Arms" },
  { name: "Close grip bench press", muscleGroup: "Arms" },
  { name: "Back squat", muscleGroup: "Legs" },
  { name: "Front squat", muscleGroup: "Legs" },
  { name: "Romanian deadlift", muscleGroup: "Legs" },
  { name: "Leg press", muscleGroup: "Legs" },
  { name: "Walking lunge", muscleGroup: "Legs" },
  { name: "Bulgarian split squat", muscleGroup: "Legs" },
  { name: "Leg curl", muscleGroup: "Legs" },
  { name: "Leg extension", muscleGroup: "Legs" },
  { name: "Calf raise", muscleGroup: "Legs" },
  { name: "Hip thrust", muscleGroup: "Legs" },
  { name: "Plank", muscleGroup: "Core", isBodyweight: true },
  { name: "Hanging leg raise", muscleGroup: "Core", isBodyweight: true },
  { name: "Cable crunch", muscleGroup: "Core" },
  { name: "Ab wheel rollout", muscleGroup: "Core", isBodyweight: true },
  { name: "Russian twist", muscleGroup: "Core", isBodyweight: true },
];

/** Inserts any catalogue exercise that is missing. Safe to run on every start. */
export function ensureExerciseCatalog(db: Db): void {
  const count = db.select({ n: sql<number>`count(*)` }).from(exercises).get()?.n ?? 0;
  if (count >= EXERCISE_CATALOG.length) return;
  db.insert(exercises)
    .values(EXERCISE_CATALOG.map((e) => ({ name: e.name, muscleGroup: e.muscleGroup, isBodyweight: e.isBodyweight ?? false, isCustom: false })))
    .onConflictDoNothing()
    .run();
}
