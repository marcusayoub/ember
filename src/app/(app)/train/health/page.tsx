import { copy, formatMinutes, formatTime, trimNumber } from "@/copy";
import { ConnectionTag } from "@/components/calendar/ConnectionTag";
import { HealthToday } from "@/components/health/HealthToday";
import { SyncButton } from "@/components/train/SyncButton";
import { Notice, PageTitle, SectionHeading } from "@/components/ui";
import { formatDate } from "@/domain/dates";
import type { HabitLink, HealthMetric } from "@/domain/habitLinks";
import { getWhoop } from "@/integrations/registry";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { whoopStartHref } from "@/server/env";
import { healthConnection, healthView } from "@/server/services/health";
import { TrainTabs } from "../TrainTabs";
import { ShinyButton } from "@/components/ui/shiny-button";

export const dynamic = "force-dynamic";

const fmt: Record<HealthMetric, (v: number) => string> = {
  sleep: (v) => formatMinutes(v),
  hrv: (v) => copy.health.ms(trimNumber(v)),
  restingHr: (v) => copy.health.bpm(trimNumber(v)),
  strain: (v) => trimNumber(v),
};

const label: Record<HealthMetric, string> = { sleep: copy.health.sleep, hrv: copy.health.hrv, restingHr: copy.health.restingHr, strain: copy.health.strain };

function linkText(l: HabitLink): string {
  const f = fmt[l.metric];
  const make = l.metric === "strain" ? copy.health.linkSameDay : copy.health.link;
  return make(label[l.metric], f(l.doneAverage), l.habitName, f(l.notDoneAverage), l.doneDays, l.notDoneDays);
}

export default async function HealthPage() {
  const ctx = makeCtx(getDb());
  const tz = ctx.settings.timezone;
  const conn = healthConnection(ctx);
  const view = healthView(ctx);
  return (
    <div className="flex flex-col gap-4">
      <PageTitle action={<ConnectionTag state={conn.state} demo={getWhoop()?.kind === "fake"} />}>{copy.train.title}</PageTitle>
      <TrainTabs active="health" />
      {conn.state === "off" && <Notice>{copy.health.notConfigured}</Notice>}
      {(conn.state === "disconnected" || conn.state === "reauth") && (
        <div className="space-y-2">
          {conn.state === "reauth" && <Notice tone="alert">{copy.health.reauthNeeded}</Notice>}
          <ShinyButton href={whoopStartHref()}>
            {copy.health.connect}
          </ShinyButton>
        </div>
      )}
      {(conn.state === "connected" || conn.state === "failing") && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-small text-muted">{conn.lastSuccessAt ? copy.app.lastUpdated(`${formatDate(conn.lastSuccessAt.slice(0, 10))} ${formatTime(new Date(conn.lastSuccessAt), tz)}`) : copy.health.neverSynced}</p>
          <SyncButton />
        </div>
      )}
      {conn.state === "failing" && <Notice tone="alert">{copy.health.syncFailedKept}</Notice>}

      {!view.hasData ? (
        <p className="text-body text-muted">{copy.health.noData}</p>
      ) : (
        <>
          <HealthToday view={view.today} />

          <section aria-labelledby="patterns-heading" className="space-y-3">
            <SectionHeading id="patterns-heading">{copy.health.patterns}</SectionHeading>
            <p className="whitespace-pre-line text-small text-muted">{copy.health.patternsIntro}</p>
            {view.links.length === 0 ? (
              <p className="whitespace-pre-line text-body text-muted">{copy.health.noPatterns}</p>
            ) : (
              <ul className="space-y-2">
                {view.links.slice(0, 8).map((l) => (
                  <li key={`${l.habitId}:${l.metric}`} className="whitespace-pre-line border-b border-line pb-2 text-body text-text">
                    {linkText(l)}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
