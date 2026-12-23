import Link from "next/link";
import { copy } from "@/copy";
import { Radar } from "@/components/charts/Radar";
import { StrengthLine } from "@/components/charts/StrengthLine";
import { LiftPicker } from "@/components/train/LiftPicker";
import { TodayWorkout } from "@/components/train/TodayWorkout";
import { WeekCount, WeekView } from "@/components/train/WeekView";
import { WorkoutSummary } from "@/components/train/WorkoutSummary";
import { cx, PageTitle, SectionHeading } from "@/components/ui";
import type { StrengthRange } from "@/domain/training";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { listWorkouts, trainingCharts } from "@/server/services/workouts";
import { listRoutines, loggedRoutineIds, routinesForDate, trainingConsistency } from "@/server/services/routines";
import { plansForDate } from "@/server/services/workoutPlans";
import { TrainTabs } from "./TrainTabs";
import { ShinyButton } from "@/components/ui/shiny-button";

export const dynamic = "force-dynamic";

const RANGES: Array<{ id: StrengthRange; label: string }> = [
  { id: "3m", label: copy.train.range3m },
  { id: "1y", label: copy.train.range1y },
  { id: "all", label: copy.train.rangeAll },
];

export default async function TrainPage({ searchParams }: { searchParams: Promise<{ lift?: string; range?: string }> }) {
  const sp = await searchParams;
  const range: StrengthRange = sp.range === "1y" || sp.range === "all" ? sp.range : "3m";
  const ctx = makeCtx(getDb());
  const unit = ctx.settings.weightUnit;
  const charts = trainingCharts(ctx, { exerciseId: sp.lift ? Number(sp.lift) : undefined, range });
  const recent = listWorkouts(ctx, { limit: 5 });
  const logged = loggedRoutineIds(ctx, ctx.today);
  const plans = plansForDate(ctx, ctx.today);
  const today = routinesForDate(ctx, ctx.today).map((r) => {
    const plan = plans.find((p) => p.routineId === r.id);
    return { id: r.id, name: r.name, details: plan?.details ?? r.details, logged: logged.has(r.id), changed: Boolean(plan) };
  });
  const ownPlans = plans.filter((p) => p.routineId === null).map((p) => ({ id: p.id, details: p.details }));
  const hasSaved = listRoutines(ctx).length > 0;
  const consistency = trainingConsistency(ctx);
  const week = consistency.thisWeek;
  return (
    <div className="flex flex-col gap-4">
      <PageTitle
        action={
          <ShinyButton size="header" href="/train/new">
            {copy.train.logWorkout}
          </ShinyButton>
        }
      >
        {copy.train.title}
      </PageTitle>
      <TrainTabs active="workouts" />
      <section aria-labelledby="today-heading">
        <SectionHeading
          id="today-heading"
          done={today.length > 0 && today.every((r) => r.logged)}
          action={
            hasSaved ? (
              <Link href="/train/routines" className="label flex h-11 items-center text-muted hover:text-text">
                {copy.train.savedWorkouts}
              </Link>
            ) : undefined
          }
        >
          {copy.train.today}
        </SectionHeading>
        <TodayWorkout routines={today} ownPlans={ownPlans} hasSaved={hasSaved} />
      </section>
      <section aria-labelledby="week-heading">
        <SectionHeading id="week-heading" done={week.planned > 0 && week.trained >= week.planned} action={<WeekCount week={week} />}>
          {copy.train.thisWeek}
        </SectionHeading>
        <WeekView data={consistency} />
      </section>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section aria-labelledby="recent-heading">
          <SectionHeading id="recent-heading">{copy.train.recent}</SectionHeading>
          {recent.length === 0 ? <p className="text-body text-muted">{copy.train.noWorkouts}</p> : recent.map((w) => <WorkoutSummary key={w.id} workout={w} unit={unit} />)}
        </section>
        <section aria-labelledby="strength-heading" className="min-w-0">
          <SectionHeading id="strength-heading">{copy.train.strength}</SectionHeading>
          {charts.strength ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <LiftPicker lifts={charts.lifts} value={charts.strength.lift.id} range={range} />
                <div className="flex overflow-hidden rounded-pill border border-line" role="group" aria-label={copy.train.strength}>
                  {RANGES.map((r) => (
                    <Link
                      key={r.id}
                      href={`/train?lift=${charts.strength!.lift.id}&range=${r.id}`}
                      scroll={false}
                      aria-current={r.id === range ? "true" : undefined}
                      className={cx("label flex h-11 items-center rounded-pill px-3", r.id === range ? "bg-text text-bg" : "text-muted hover:text-text")}
                    >
                      {r.label}
                    </Link>
                  ))}
                </div>
              </div>
              <StrengthLine points={charts.strength.points} kind={charts.strength.kind} unit={unit} />
            </div>
          ) : (
            <p className="text-small text-muted">{copy.train.noData}</p>
          )}
        </section>
        <section aria-labelledby="balance-heading" className="min-w-0">
          <SectionHeading id="balance-heading">{copy.train.balance}</SectionHeading>
          <Radar current={charts.radar.current} previous={charts.radar.previous} />
        </section>
      </div>
    </div>
  );
}
