import { copy } from "@/copy";
import { WorkoutForm } from "@/components/train/WorkoutForm";
import { PageTitle } from "@/components/ui";
import { isDateStr } from "@/domain/dates";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { listExercises } from "@/server/services/workouts";

export const dynamic = "force-dynamic";

export default async function NewWorkoutPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const sp = await searchParams;
  const ctx = makeCtx(getDb());
  const catalog = listExercises(ctx).map((e) => ({ id: e.id, name: e.name, muscleGroup: e.muscleGroup, isBodyweight: e.isBodyweight }));
  const date = sp.date && isDateStr(sp.date) && sp.date <= ctx.today ? sp.date : ctx.today;
  return (
    <div>
      <PageTitle>{copy.train.newWorkout}</PageTitle>
      <WorkoutForm workoutId={null} initial={{ date, notes: "", exercises: [] }} catalog={catalog} unit={ctx.settings.weightUnit} />
    </div>
  );
}
