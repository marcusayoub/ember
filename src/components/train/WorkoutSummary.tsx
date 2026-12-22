import Link from "next/link";
import { copy } from "@/copy";
import { formatDate } from "@/domain/dates";
import { displayWeight, type WeightUnit } from "@/domain/units";
import type { WorkoutDetail } from "@/server/services/workouts";

export function WorkoutSummary({ workout, unit }: { workout: WorkoutDetail; unit: WeightUnit }) {
  return (
    <Link href={`/train/${workout.id}`} className="block border-b border-line py-3 hover:bg-surface">
      <div className="flex items-baseline justify-between gap-3">
        <span className="shrink-0 text-body text-text">{formatDate(workout.date)}</span>
        <span className={workout.title ? "clip-fade min-w-0 text-body text-text" : "text-small text-muted"}>
          {workout.title || (workout.exercises.length ? copy.train.exerciseCount(workout.exercises.length) : copy.train.workout)}
        </span>
      </div>
      <ul className="mt-1 space-y-0.5">
        {workout.exercises.map((e, i) => {
          const working = e.sets.filter((s) => !s.isWarmup);
          const top = working.reduce((a, s) => (s.weightKg > a.weightKg || (s.weightKg === a.weightKg && s.reps > a.reps) ? s : a), working[0] ?? e.sets[0]!);
          return (
            <li key={i} className="clip-fade text-small text-muted">
              {e.exercise.name}, {copy.train.sets(working.length)},{" "}
              {e.exercise.isBodyweight && top.weightKg === 0 ? copy.train.bodyweightSummary(top.reps) : copy.train.setsSummary(top.reps, displayWeight(top.weightKg, unit), unit)}
            </li>
          );
        })}
      </ul>
    </Link>
  );
}
