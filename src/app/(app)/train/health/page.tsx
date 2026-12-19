import { copy, formatMinutes, formatTime, trimNumber } from "@/copy";
import { ConnectionTag } from "@/components/calendar/ConnectionTag";
import { MetricLine } from "@/components/charts/MetricLine";
import { SyncButton } from "@/components/train/SyncButton";
import { LinkButton, Notice, PageTitle, Panel, SectionHeading } from "@/components/ui";
import { formatDate } from "@/domain/dates";
import type { HabitLink, HealthMetric } from "@/domain/habitLinks";
import { getWhoop } from "@/integrations/registry";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { healthConnection, healthView } from "@/server/services/health";
import { TrainTabs } from "../TrainTabs";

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
  const metrics: Array<{ key: HealthMetric; avg: number | null; series: Array<{ date: string; value: number | null }> }> = [
    { key: "sleep", avg: view.averages.sleep, series: view.days.map((d) => ({ date: d.date, value: d.sleepMinutes })) },
    { key: "hrv", avg: view.averages.hrv, series: view.days.map((d) => ({ date: d.date, value: d.hrvMs })) },
    { key: "restingHr", avg: view.averages.restingHr, series: view.days.map((d) => ({ date: d.date, value: d.restingHr })) },
    { key: "strain", avg: view.averages.strain, series: view.days.map((d) => ({ date: d.date, value: d.strain })) },
  ];
  return (
    <div className="flex flex-col gap-4">
      <PageTitle action={<ConnectionTag state={conn.state} demo={getWhoop()?.kind === "fake"} />}>{copy.train.title}</PageTitle>
      <TrainTabs active="health" />
      {conn.state === "off" && <Notice>{copy.health.notConfigured}</Notice>}
      {(conn.state === "disconnected" || conn.state === "reauth") && (
        <div className="space-y-2">
          {conn.state === "reauth" && <Notice tone="alert">{copy.health.reauthNeeded}</Notice>}
          <LinkButton href="/api/oauth/whoop/start" variant="primary">
            {copy.health.connect}
          </LinkButton>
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
          <section aria-labelledby="metrics-heading">
            <SectionHeading id="metrics-heading">{copy.health.last30}</SectionHeading>
            <div className="grid gap-3 sm:grid-cols-2">
              {metrics.map((m) => (
                <Panel key={m.key} inner="p-4 space-y-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="label text-muted">{label[m.key]}</h3>
                    <span className="text-body text-text">{m.avg === null ? copy.app.none : `${copy.health.average} ${fmt[m.key](m.avg)}`}</span>
                  </div>
                  <MetricLine points={m.series} label={label[m.key]} format={fmt[m.key]} />
                </Panel>
              ))}
            </div>
            <details className="mt-2">
              <summary className="label flex h-11 cursor-pointer items-center text-muted hover:text-text">{copy.train.tableToggle}</summary>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[480px] text-small">
                  <thead>
                    <tr className="text-left text-muted">
                      <th className="py-1 font-medium">{copy.health.date}</th>
                      {metrics.map((m) => (
                        <th key={m.key} className="py-1 text-right font-medium">
                          {label[m.key]}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {[...view.days].reverse().map((d) => (
                      <tr key={d.date} className="border-t border-line">
                        <td className="py-1">{formatDate(d.date)}</td>
                        {d.scoreState !== "scored" && d.sleepMinutes === null && d.strain === null ? (
                          <td colSpan={4} className="py-1 text-right text-muted">
                            {copy.health.notScored}
                          </td>
                        ) : (
                          (["sleepMinutes", "hrvMs", "restingHr", "strain"] as const).map((k, i) => (
                            <td key={k} className="py-1 text-right">
                              {d[k] === null ? copy.app.none : fmt[metrics[i]!.key](d[k] as number)}
                            </td>
                          ))
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </section>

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
