import { copy } from "@/copy";
import { ConsistencySection } from "@/components/habits/Consistency";
import { HabitBoard } from "@/components/habits/HabitBoard";
import { habitItem } from "@/components/home/views";
import { DailyItem } from "@/components/library/DailyItem";
import { CONSISTENCY_RANGES, type ConsistencyRange, DEFAULT_CONSISTENCY_RANGE } from "@/domain/consistency";
import { dayOfWeek, formatShortDate } from "@/domain/dates";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { groupHabitCount, listGroups } from "@/server/services/habitGroups";
import { consistencyFor, listHabits } from "@/server/services/habits";
import { dailyItem } from "@/server/services/library";

export default async function HabitsPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const sp = await searchParams;
  const range = CONSISTENCY_RANGES.find((r) => String(r) === sp.range) ?? DEFAULT_CONSISTENCY_RANGE;
  const ctx = makeCtx(getDb());
  const habits = listHabits(ctx, { includeArchived: true });
  const groups = listGroups(ctx).map((g) => ({ id: g.id, name: g.name, count: groupHabitCount(ctx, g.id) }));
  const byRange = Object.fromEntries(CONSISTENCY_RANGES.map((r) => [r, consistencyFor(ctx, r, habits)])) as Record<ConsistencyRange, ReturnType<typeof consistencyFor>>;
  const daily = dailyItem(ctx);
  return (
    <div className="flex flex-col gap-6">
      <HabitBoard habits={habits.map(habitItem)} groups={groups} date={copy.habits.todayHeading(dayOfWeek(ctx.today), formatShortDate(ctx.today))} />
      {habits.some((h) => h.status === "active") && <ConsistencySection byRange={byRange} range={range} groups={groups} />}
      {daily && <DailyItem item={daily} />}
    </div>
  );
}
