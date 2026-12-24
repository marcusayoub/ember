import { copy, formatTime } from "@/copy";
import { CalendarSection } from "@/components/calendar/CalendarSection";
import { PendingBlocks } from "@/components/calendar/PendingBlocks";
import Link from "next/link";
import { taskItem, taskItemWithCategory } from "@/components/home/views";
import { FormatBoard } from "@/components/formats/FormatBoard";
import { HardestCard, ToBeCard } from "@/components/formats/Extras";
import { TryReview } from "@/components/formats/TryReview";
import { tryDay } from "@/domain/listFormats";
import { CategoryBoard } from "@/components/tasks/CategoryBoard";
import { CategorySection } from "@/components/tasks/CategorySection";
import { TaskList } from "@/components/tasks/TaskList";
import { PageTitle, SectionHeading } from "@/components/ui";
import { addDays, formatDate, localDate, localTime } from "@/domain/dates";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { blocksView, dayPlan, formatState, layoutForDate, tryDueForReview, tryReviewFor } from "@/server/services/listFormats";
import { listGoals } from "@/server/services/goals";
import { pendingProposals } from "@/server/services/proposals";
import { listCategories } from "@/server/services/taskCategories";
import { tasksForDate, upcomingTasks } from "@/server/services/tasks";

export const dynamic = "force-dynamic";

export default async function TasksPage() {
  const ctx = makeCtx(getDb());
  const todayRows = tasksForDate(ctx, ctx.today);
  const fstate = formatState(ctx);
  const reviewTry = tryDueForReview(ctx);
  const trying = !reviewTry && fstate.activeTry ? tryDay(fstate.activeTry.startDate, ctx.today) : null;
  const format = fstate.format;
  // Hardest first takes its task out of the list below and shows it first, large, in every format.
  const hardestId = fstate.extras.hardest ? (fstate.plan?.hardestTaskId ?? null) : null;
  const hardestRow = hardestId ? (todayRows.find((t) => t.id === hardestId) ?? null) : null;
  const listRows = hardestRow ? todayRows.filter((t) => t.id !== hardestRow.id) : todayRows;
  const todayDone = todayRows.length > 0 && todayRows.every((t) => t.completedAt);
  const categories = listCategories(ctx);
  const uncategorised = listRows.filter((t) => t.categoryId === null).map(taskItem);
  const upcoming = upcomingTasks(ctx);
  const dates = [...new Set(upcoming.map((t) => t.scheduledDate))];
  const tomorrow = addDays(ctx.today, 1);
  const tz = ctx.settings.timezone;
  // The Simple list is the page as it always was; any other format lays out the same tasks in its sections.
  const board = (date: string) => layoutForDate(ctx, date, format).map((s) => ({ key: s.key, room: s.room, tasks: s.tasks.map(taskItemWithCategory) }));
  const sections = format === "simple" ? [] : board(ctx.today);
  // From 5 in the evening, Six in order offers tomorrow's six too.
  const evening = localTime(ctx.now, tz) >= "17:00";
  const outcome = format === "outcome" ? outcomeData(ctx, todayRows) : undefined;
  const blocksData = format === "blocks" ? await blocksView(ctx) : undefined;
  const tomorrowSix = format === "six" && evening ? { date: tomorrow, sections: board(tomorrow) } : undefined;
  // Waiting time blocks, soonest first. Titles come from the user or Ember and are shown unchanged.
  const blocks = pendingProposals(ctx)
    .filter((p) => new Date(p.endAt) > ctx.now)
    .reverse()
    .map((p) => {
      const s = new Date(p.startAt);
      return {
        id: p.id,
        title: p.title,
        when: `${formatDate(localDate(s, tz))} ${copy.calendar.range(formatTime(s, tz), formatTime(new Date(p.endAt), tz))}`,
      };
    });
  return (
    <div className="flex flex-col gap-6">
      <PageTitle
        action={
          <Link href="/tasks/formats" className="label flex h-11 items-center rounded-pill border border-line px-4 text-text hover:border-muted">
            {copy.formats.button}
          </Link>
        }
      >
        {copy.tasks.pageTitle}
      </PageTitle>
      <PendingBlocks blocks={blocks} />
      {reviewTry && <TryReview format={reviewTry.format} previous={reviewTry.previousFormat} review={tryReviewFor(ctx, reviewTry)} />}

      <section aria-labelledby="tasks-heading">
        <SectionHeading
          id="tasks-heading"
          done={todayDone}
          action={
            <Link href="/tasks/categories" className="label flex h-11 items-center text-muted hover:text-text">
              {copy.tasks.categories.manage}
            </Link>
          }
        >
          {copy.tasks.today}
        </SectionHeading>
        {trying !== null && fstate.activeTry && (
          <p className="mb-3 text-small text-accent">{copy.formats.tryLine(copy.formats.names[fstate.activeTry.format], trying)}</p>
        )}
        {(fstate.extras.toBe || fstate.extras.hardest) && (
          <div className="mb-5 flex flex-col gap-4">
            {fstate.extras.toBe && <ToBeCard words={fstate.plan?.toBe ?? null} />}
            {fstate.extras.hardest && (
              <HardestCard
                key={hardestRow?.id ?? "none"}
                task={hardestRow ? taskItemWithCategory(hardestRow) : null}
                options={todayRows.filter((t) => !t.completedAt).map((t) => ({ id: t.id, title: t.title }))}
              />
            )}
          </div>
        )}
        {format === "simple" ? (
          <>
            {categories.length === 0 && uncategorised.length === 0 && <TaskList tasks={[]} />}
            <CategoryBoard
              categories={categories.map((c) => ({
                id: c.id,
                name: c.name,
                collapsed: c.collapsed,
                tasks: listRows.filter((t) => t.categoryId === c.id).map(taskItem),
              }))}
            />
            {uncategorised.length > 0 && (
              <CategorySection
                category={{
                  id: null,
                  name: copy.tasks.categories.none,
                  collapsed: false,
                }}
                tasks={uncategorised}
              />
            )}
          </>
        ) : (
          <>
            {trying === null && <p className="mb-3 text-small text-muted">{copy.formats.showing(copy.formats.names[format])}</p>}
            <FormatBoard format={format} date={ctx.today} sections={sections} tomorrow={tomorrowSix} outcome={outcome} blocks={blocksData} />
          </>
        )}
      </section>

      <section aria-labelledby="upcoming-heading" className="flex flex-col gap-2">
        <SectionHeading id="upcoming-heading">{copy.tasks.upcoming}</SectionHeading>
        <p className="prewrap text-small text-muted">{copy.tasks.upcomingIntro}</p>
        <TaskList
          tasks={upcoming.map((t) => ({
            ...taskItemWithCategory(t),
            group: t.scheduledDate,
          }))}
          groups={dates.map((d) => ({
            key: d,
            heading: d === tomorrow ? `${copy.tasks.tomorrow}, ${formatDate(d)}` : formatDate(d),
          }))}
          emptyText={copy.tasks.noUpcoming}
          showAdd={false}
        />
      </section>

      <CalendarSection ctx={ctx} />
    </div>
  );
}

/** Today's result, and the active goals to pick it from; the suggestion is the goal with the most open tasks today. */
function outcomeData(ctx: ReturnType<typeof makeCtx>, todayRows: ReturnType<typeof tasksForDate>) {
  const plan = dayPlan(ctx, ctx.today);
  const goals = listGoals(ctx, { status: "active" }).map((g) => ({ id: g.id, title: g.title, why: g.why }));
  const open = (id: number) => todayRows.filter((t) => t.goalId === id && !t.completedAt).length;
  const suggested = goals.reduce<{ id: number; n: number } | null>((best, g) => (open(g.id) > (best?.n ?? 0) ? { id: g.id, n: open(g.id) } : best), null);
  return {
    plan: plan ? { outcome: plan.outcome, why: plan.outcomeWhy, goalId: plan.goalId } : null,
    goals,
    suggestedGoalId: suggested?.id ?? goals[0]?.id ?? null,
  };
}
