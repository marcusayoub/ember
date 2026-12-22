import { copy, formatTime } from "@/copy";
import { UndoBatch } from "@/components/activity/UndoBatch";
import { PageTitle, Panel, Tag } from "@/components/ui";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { recentBatches } from "@/server/actions/service";

export const dynamic = "force-dynamic";

export default function ActivityPage() {
  const ctx = makeCtx(getDb());
  const batches = recentBatches(ctx.db, ctx.now).filter((b) => b.summary.length > 0);
  return (
    <div className="flex flex-col gap-4">
      <PageTitle back={{ href: "/more", label: copy.nav.more }}>{copy.activity.title}</PageTitle>
      <p className="whitespace-pre-line text-small text-muted">{copy.activity.intro}</p>
      {batches.length === 0 ? (
        <p className="text-body text-muted">{copy.activity.empty}</p>
      ) : (
        <ul className="space-y-3">
          {batches.map((b) => (
            <Panel as="li" key={b.id} inner="p-4">
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="label text-muted">
                    {copy.activity.at(formatTime(new Date(b.createdAt), ctx.settings.timezone))}, {b.source === "app" ? copy.activity.you : copy.activity.marco}
                  </p>
                  <ul className={b.undoneAt ? "text-muted line-through" : "text-text"}>
                    {b.summary.map((s, i) => (
                      <li key={i} className="whitespace-pre-line text-body">
                        {s}
                      </li>
                    ))}
                  </ul>
                  {b.transcript && <p className="break-words text-small text-muted">{b.transcript}</p>}
                </div>
                {b.undoneAt ? <Tag>{copy.activity.undone}</Tag> : <UndoBatch batchId={b.id} />}
              </div>
            </Panel>
          ))}
        </ul>
      )}
    </div>
  );
}
