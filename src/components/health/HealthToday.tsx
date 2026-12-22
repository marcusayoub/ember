import { copy, trimNumber } from "@/copy";
import { MetricLine } from "@/components/charts/MetricLine";
import { Ring } from "@/components/charts/Ring";
import { SectionHeading } from "@/components/ui";
import { dayOfWeek, formatDate, formatShortDate } from "@/domain/dates";
import type { CompareMetric, Comparison, HealthToday as View } from "@/domain/health";

const t = copy.health;

/** The line under a tile's value: how it compares with the 30 day average, by arrow, colour and words. */
const avgText: Record<CompareMetric, (v: number) => string> = {
  hrv: (v) => copy.health.ms(String(Math.round(v))),
  restingHr: (v) => copy.health.bpm(String(Math.round(v))),
  strain: (v) => trimNumber(v),
};

function VsAverage({ metric, c, average }: { metric: CompareMetric; c: Comparison | null; average: number | null }) {
  if (average === null) return <p className="text-small text-muted">{t.noAvg}</p>;
  // No value for the day yet: the average alone still says what normal looks like.
  if (c === null) return <p className="text-small text-muted">{t.avgOnly(avgText[metric](average))}</p>;
  if (c.diff === 0) return <p className="text-small text-muted">{t.sameAsAvg}</p>;
  const up = c.diff > 0;
  const diff = metric === "strain" ? trimNumber(Math.abs(c.diff)) : String(Math.abs(c.diff));
  const tone = c.better === true ? "text-[var(--health-1)] font-semibold" : c.better === false ? "text-text" : "text-muted";
  return (
    <p className={`text-small ${tone}`}>
      <span aria-hidden="true">{t.vsAvg(up, diff)}</span>
      <span className="sr-only">{t.vsAvgSpoken(diff, up, c.better)}</span>
    </p>
  );
}

function Tile({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-1 rounded-card border border-line bg-[var(--health-6)] p-3">
      <h3 className="label text-muted">{title}</h3>
      {children}
    </section>
  );
}

/** Today's Whoop numbers: sleep as a ring with time asleep, the 7 day sleep line, then HRV, resting heart rate and strain. */
export function HealthToday({ view }: { view: View }) {
  const perf = view.sleepPerformance;
  const trendValues = view.trend.flatMap((p) => (p.value === null ? [] : [p.value]));
  const strainText = view.strain === null ? null : trimNumber(view.strain);
  return (
    <section aria-labelledby="health-today-heading" className="health flex flex-col gap-3">
      <SectionHeading id="health-today-heading" action={<span className="text-small text-muted">{copy.habits.todayHeading(dayOfWeek(view.date), formatShortDate(view.date))}</span>}>
        {view.isToday ? t.today : t.yesterday}
      </SectionHeading>
      {!view.isToday && <p className="text-small text-muted">{t.notSyncedToday}</p>}

      <div className="flex items-center gap-5 rounded-card border border-line bg-[var(--health-6)] p-4">
        <Ring value={perf} max={100} size={120} thickness={12} label={t.ringLabel(t.sleepPerformance, perf === null ? t.noValue : t.pct(perf))}>
          <span className="font-display text-[2rem] font-bold leading-none">{perf === null ? t.noValue : t.pct(perf)}</span>
        </Ring>
        <div className="flex min-w-0 flex-col gap-1">
          <span className="label text-muted">{t.sleepPerformance}</span>
          <span className="label mt-3 text-muted">{t.sleepTime}</span>
          <span className="font-display text-display font-extrabold tracking-wide">{view.sleepMinutes === null ? t.noValue : t.hoursMinutes(view.sleepMinutes)}</span>
        </div>
      </div>

      <div className="flex flex-col gap-2 rounded-card border border-line bg-[var(--health-6)] p-4">
        <h3 className="label text-muted">{t.trendTitle}</h3>
        {trendValues.length === 0 ? (
          <p className="text-small text-muted">{t.trendNone}</p>
        ) : (
          <MetricLine
            points={view.trend}
            label={t.trendLabel(t.pct(Math.min(...trendValues)), t.pct(Math.max(...trendValues)))}
            format={t.pct}
            domain={[0, 100]}
            color="var(--health-2)"
            width={2}
            minValues={1}
            highlight={{ date: view.date, color: "var(--health-1)" }}
          />
        )}
        <details>
          <summary className="label flex h-11 cursor-pointer items-center text-muted hover:text-text">{t.showTable}</summary>
          <table className="w-full text-small">
            <thead>
              <tr className="text-left text-muted">
                <th className="py-1 font-medium">{t.date}</th>
                <th className="py-1 text-right font-medium">{t.sleepPerformance}</th>
              </tr>
            </thead>
            <tbody>
              {[...view.trend].reverse().map((d) => (
                <tr key={d.date} className="border-t border-line">
                  <td className="py-1">{formatDate(d.date)}</td>
                  <td className="py-1 text-right">{d.value === null ? t.noValue : t.pct(d.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <Tile title={t.hrv}>
          <span className="font-display text-heading font-bold tracking-wide">{view.hrv === null ? t.noValue : copy.health.ms(String(Math.round(view.hrv)))}</span>
          <VsAverage metric="hrv" c={view.compare.hrv} average={view.averages.hrv} />
        </Tile>
        <Tile title={t.restingHr}>
          <span className="font-display text-heading font-bold tracking-wide">{view.restingHr === null ? t.noValue : copy.health.bpm(String(Math.round(view.restingHr)))}</span>
          <VsAverage metric="restingHr" c={view.compare.restingHr} average={view.averages.restingHr} />
        </Tile>
        <Tile title={t.strain}>
          <Ring value={view.strain} max={21} size={64} thickness={7} label={t.ringLabel(t.strain, strainText === null ? t.noValue : `${t.strainOf(strainText)}${view.isToday ? ` ${t.soFar}` : ""}`)}>
            {strainText !== null && <span className="text-body font-bold">{strainText}</span>}
          </Ring>
          {strainText === null && <span className="text-small text-muted">{t.noValue}</span>}
          {view.isToday && view.strain !== null && <span className="text-small text-muted">{t.soFar}</span>}
          <VsAverage metric="strain" c={view.compare.strain} average={view.averages.strain} />
        </Tile>
      </div>
    </section>
  );
}
