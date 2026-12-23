import { notFound } from "next/navigation";
import { copy } from "@/copy";
import { createCheckin, getCheckin, type CheckinKind } from "@/agent/checkins";
import { AvoidanceChoices, CompleteCheckin } from "@/components/checkin/CheckinControls";
import { BriefBlocks } from "@/components/checkin/BriefBlocks";
import { PageTitle, Panel, SectionHeading } from "@/components/ui";
import { addDays } from "@/domain/dates";
import { getLlm } from "@/integrations/registry";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { getTask } from "@/server/services/tasks";

export const dynamic = "force-dynamic";

export default async function CheckinPage({ params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  if (kind !== "morning" && kind !== "night") notFound();
  const ctx = makeCtx(getDb());
  // Always available in the app, even before its scheduled time or when push is off.
  let checkin = getCheckin(ctx, kind as CheckinKind, ctx.today);
  if (!checkin) {
    await createCheckin(ctx, kind as CheckinKind, getLlm());
    checkin = getCheckin(ctx, kind as CheckinKind, ctx.today);
  }
  if (!checkin) notFound();
  const label = kind === "morning" ? copy.checkin.morning : copy.checkin.night;
  const avoid = checkin.content.avoidanceTaskIds
    .map((tid) => getTask(ctx, tid))
    .filter((t): t is NonNullable<typeof t> => Boolean(t && !t.completedAt && !t.deletedAt && t.scheduledDate <= ctx.today));

  return (
    <div className="flex flex-col gap-4">
      <PageTitle back={{ href: "/habits", label: copy.nav.habits }} action={checkin.completedAt ? <span className="label text-accent">{copy.checkin.completed}</span> : undefined}>{copy.checkin.title(label)}</PageTitle>
      {checkin.content.blocks ? (
        <Panel inner="p-4">
          <BriefBlocks blocks={checkin.content.blocks} />
        </Panel>
      ) : (
        <Panel inner="p-4 space-y-2">
          {checkin.content.lines.map((l, i) => (
            <p key={i} className={i === 0 ? "heading text-heading text-text" : "text-body text-text"}>
              {l}
            </p>
          ))}
        </Panel>
      )}
      {checkin.content.source === "template" && !checkin.content.blocks && <p className="text-small text-muted">{copy.checkin.fromTemplate}</p>}
      {avoid.length > 0 && (
        <section aria-labelledby="avoid-heading" className="space-y-3">
          <SectionHeading id="avoid-heading">{copy.checkin.avoidanceTitle}</SectionHeading>
          {avoid.map((t) => (
            <Panel key={t.id} inner="p-4 space-y-3">
              <p className="whitespace-pre-line text-body text-text">{copy.checkin.avoidancePrompt(t.title, t.rolloverCount)}</p>
              <AvoidanceChoices taskId={t.id} defaultDate={addDays(ctx.today, 2)} />
            </Panel>
          ))}
        </section>
      )}
      {!checkin.completedAt && <CompleteCheckin id={checkin.id} />}
    </div>
  );
}
