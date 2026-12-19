import Link from "next/link";
import { copy } from "@/copy";
import { Icon, LinkButton, PageTitle, Tag } from "@/components/ui";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { listHabits } from "@/server/services/habits";

export default function HabitsPage() {
  const ctx = makeCtx(getDb());
  const habits = listHabits(ctx, { includeArchived: true });
  return (
    <div className="flex flex-col gap-4">
      <PageTitle
        action={
          <LinkButton href="/habits/new" variant="primary">
            <Icon name="plus" size={18} />
            {copy.home.addHabit}
          </LinkButton>
        }
      >
        {copy.habits.title}
      </PageTitle>
      {habits.length === 0 && <p className="text-muted">{copy.home.noHabits}</p>}
      <ul>
        {habits.map((h) => (
          <li key={h.id} className="border-b border-line">
            <Link href={`/habits/${h.id}`} className="flex min-h-12 items-center justify-between gap-3 py-2">
              <span className="flex min-w-0 flex-col">
                <span className="clip-fade">{h.name}</span>
                <span className="text-small text-muted">
                  {[
                    copy.areas[h.area],
                    h.version.frequency === "daily" ? copy.habits.daily : copy.habits.perWeek(h.version.timesPerWeek ?? 1),
                    h.version.kind === "measured" ? `${h.version.target} ${h.version.unit}` : copy.habits.yesNo,
                  ].join(", ")}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-2 text-small text-muted">
                {h.status === "archived" && <Tag>{copy.habits.archive}</Tag>}
                {h.streak.today.paused && <Tag>{copy.habits.paused}</Tag>}
                {copy.habits.streak(h.streak.current, h.streak.best, h.streak.unit)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
