import Link from "next/link";
import { copy } from "@/copy";
import { formatDate } from "@/domain/dates";
import { Icon, PageTitle, Panel, Tag } from "@/components/ui";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { linkedPercentage } from "@/domain/alignment";
import { findNextMilestone, listGoals } from "@/server/services/goals";
import { allTasksForAlignment } from "@/server/services/tasks";
import { ShinyButton } from "@/components/ui/shiny-button";

export default function GoalsPage() {
  const ctx = makeCtx(getDb());
  const goals = listGoals(ctx);
  const alignment = linkedPercentage(allTasksForAlignment(ctx), ctx.today);
  const next = findNextMilestone(ctx);
  return (
    <div className="flex flex-col gap-4">
      <PageTitle
        action={
          <ShinyButton size="header" href="/goals/new" icon={<Icon name="plus" size={18} />}>
            {copy.goals.newGoal}
          </ShinyButton>
        }
      >
        {copy.goals.title}
      </PageTitle>
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-small">
        <span className={alignment ? "text-text" : "text-muted"}>{alignment ? copy.home.linked(alignment.percent) : copy.home.linkedNone}</span>
        <span aria-hidden="true" className="h-4 w-px shrink-0 bg-line" />
        <span className="text-muted">{next ? copy.home.nextMilestone(next.title, next.daysRemaining) : copy.home.noMilestone}</span>
      </p>
      {goals.length === 0 && <p className="text-muted">{copy.goals.noGoals}</p>}
      <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {goals.map((g) => {
          const pct = g.progress.total ? g.progress.achieved / g.progress.total : 0;
          return (
            <li key={g.id}>
              <Link href={`/goals/${g.id}`} className="block">
                <Panel inner="flex flex-col gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="heading text-heading font-bold">{g.title}</h2>
                    {g.status !== "active" && <Tag tone={g.status === "achieved" ? "accent" : "muted"}>{copy.goals[g.status]}</Tag>}
                  </div>
                  <p className="text-small text-muted">
                    {[copy.areas[g.area], g.targetDate ? copy.goals.due(formatDate(g.targetDate)) : copy.goals.noDate].join(", ")}
                  </p>
                  <div className="flex items-center gap-3">
                    <div className="h-1 flex-1 overflow-hidden rounded-pill bg-line" aria-hidden="true">
                      <div className={`h-1 rounded-pill ${pct === 1 ? "bg-accent" : "bg-text"}`} style={{ width: `${pct * 100}%` }} />
                    </div>
                    <span className="text-small text-muted">{copy.goals.progress(g.progress.achieved, g.progress.total)}</span>
                  </div>
                </Panel>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
