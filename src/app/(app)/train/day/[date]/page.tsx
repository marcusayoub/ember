import { notFound } from "next/navigation";
import { copy } from "@/copy";
import { WorkoutSummary } from "@/components/train/WorkoutSummary";
import { LinkButton, PageTitle } from "@/components/ui";
import { formatDate, isDateStr } from "@/domain/dates";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { listWorkouts } from "@/server/services/workouts";

export const dynamic = "force-dynamic";

export default async function DayPage({ params }: { params: Promise<{ date: string }> }) {
  const { date } = await params;
  if (!isDateStr(date)) notFound();
  const ctx = makeCtx(getDb());
  const list = listWorkouts(ctx, { date });
  return (
    <div className="flex flex-col gap-4">
      <PageTitle back={{ href: "/train", label: copy.nav.train }}>{formatDate(date)}</PageTitle>
      {list.length === 0 ? <p className="text-body text-muted">{copy.train.nothingOnDay}</p> : list.map((w) => <WorkoutSummary key={w.id} workout={w} unit={ctx.settings.weightUnit} />)}
      {date <= ctx.today && (
        <div>
          <LinkButton href={`/train/new?date=${date}`}>{copy.train.logWorkout}</LinkButton>
        </div>
      )}
    </div>
  );
}
