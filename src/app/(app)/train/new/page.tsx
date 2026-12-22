import { copy } from "@/copy";
import { WorkoutForm } from "@/components/train/WorkoutForm";
import { PageTitle } from "@/components/ui";
import { isDateStr } from "@/domain/dates";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { listExercises } from "@/server/services/workouts";
import { listRoutines } from "@/server/services/routines";

export const dynamic = "force-dynamic";

export default async function NewWorkoutPage({ searchParams }: { searchParams: Promise<{ date?: string; routine?: string }> }) {
  const sp = await searchParams;
  const ctx = makeCtx(getDb());
  const catalog = listExercises(ctx).map((e) => ({ id: e.id, name: e.name, muscleGroup: e.muscleGroup, isBodyweight: e.isBodyweight }));
  const date = sp.date && isDateStr(sp.date) && sp.date <= ctx.today ? sp.date : ctx.today;
  const routines = listRoutines(ctx).map((r) => ({ id: r.id, name: r.name, details: r.details, days: r.days }));
  // A saved workout chosen on the Train page arrives as ?routine=ID.
  const chosen = Number(sp.routine);
  const routineId = routines.some((r) => r.id === chosen) ? chosen : null;
  return (
    <div>
      <PageTitle back={{ href: "/train", label: copy.nav.train }}>{copy.train.newWorkout}</PageTitle>
      <WorkoutForm workoutId={null} initial={{ date, notes: "", routineId, exercises: [] }} catalog={catalog} routines={routines} unit={ctx.settings.weightUnit} />
    </div>
  );
}
