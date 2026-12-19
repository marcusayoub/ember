import Link from "next/link";
import { copy } from "@/copy";
import { formatDate } from "@/domain/dates";
import { Icon, LinkButton, PageTitle, Panel, Tag } from "@/components/ui";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { listGoals } from "@/server/services/goals";

export default function GoalsPage() {
  const goals = listGoals(makeCtx(getDb()));
  return (
    <div className="flex flex-col gap-4">
      <PageTitle
        action={
          <LinkButton href="/goals/new" variant="primary">
            <Icon name="plus" size={18} />
            {copy.goals.newGoal}
          </LinkButton>
        }
      >
        {copy.goals.title}
      </PageTitle>
      {goals.length === 0 && <p className="text-muted">{copy.goals.noGoals}</p>}
      <ul className="grid gap-3 md:grid-cols-2">
        {goals.map((g) => {
          const pct = g.progress.total ? g.progress.achieved / g.progress.total : 0;
          return (
            <li key={g.id}>
              <Link href={`/goals/${g.id}`} className="block">
                <Panel inner="flex flex-col gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="heading text-heading font-bold">{g.title}</h2>
                    {g.status !== "active" && <Tag tone={g.status === "achieved" ? "neon" : "muted"}>{copy.goals[g.status]}</Tag>}
                  </div>
                  <p className="text-small text-muted">
                    {[copy.areas[g.area], g.targetDate ? copy.goals.due(formatDate(g.targetDate)) : copy.goals.noDate].join(", ")}
                  </p>
                  <div className="flex items-center gap-3">
                    <div className="h-1 flex-1 bg-line" aria-hidden="true">
                      <div className={`h-1 ${pct === 1 ? "bg-neon" : "bg-text"}`} style={{ width: `${pct * 100}%` }} />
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
