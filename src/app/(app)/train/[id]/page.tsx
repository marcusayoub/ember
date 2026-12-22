import { notFound } from "next/navigation";
import { copy } from "@/copy";
import { WorkoutForm } from "@/components/train/WorkoutForm";
import { PageTitle } from "@/components/ui";
import { fromKg } from "@/domain/units";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { getWorkout, listExercises } from "@/server/services/workouts";
import { listRoutines } from "@/server/services/routines";

export const dynamic = "force-dynamic";

export default async function EditWorkoutPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = makeCtx(getDb());
  const w = getWorkout(ctx, Number(id));
  if (!w) notFound();
  const unit = ctx.settings.weightUnit;
  const option = (e: (typeof w.exercises)[number]["exercise"]) => ({ id: e.id, name: e.name, muscleGroup: e.muscleGroup, isBodyweight: e.isBodyweight });
  const catalog = listExercises(ctx).map(option);
  return (
    <div>
      <PageTitle back={{ href: "/train", label: copy.nav.train }}>{copy.train.edit}</PageTitle>
      <WorkoutForm
        workoutId={w.id}
        initial={{
          date: w.date,
          notes: w.notes,
          routineId: w.routineId,
          exercises: w.exercises.map((e) => ({ exercise: option(e.exercise), sets: e.sets.map((s) => ({ reps: s.reps, weight: Math.round(fromKg(s.weightKg, unit) * 10) / 10, isWarmup: s.isWarmup })) })),
        }}
        catalog={catalog}
        routines={listRoutines(ctx).map((r) => ({ id: r.id, name: r.name, details: r.details, days: r.days }))}
        unit={unit}
      />
    </div>
  );
}
