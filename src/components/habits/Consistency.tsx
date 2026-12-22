"use client";

import { type ReactNode, useState } from "react";
import { copy } from "@/copy";
import { MetricLine } from "@/components/charts/MetricLine";
import { Panel, SectionHeading } from "@/components/ui";
import { type CellState, type Consistency, CONSISTENCY_RANGES, type ConsistencyRange, type ConsistencyRow } from "@/domain/consistency";
import { diffDays, formatShortDate } from "@/domain/dates";
import { bySection } from "./HabitList";

const cx = (...c: Array<string | false | null | undefined>) => c.filter(Boolean).join(" ");
const t = copy.habits.consistency;

/** Fewer days than this and the line says too little; the chart waits. */
const CHART_MIN_DAYS = 7;
const CHART_HEIGHT = 108;

/** Done is turquoise, missed a dark fill, paused an outline only, and a day that was not due is left blank. */
const cellClass: Record<CellState, string> = {
  done: "bg-accent",
  missed: "bg-line",
  paused: "border border-muted",
  not_due: "",
};

const pctText = (v: number | null) => (v === null ? t.none : t.pct(v));

function Tile({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-1 rounded-card border border-line bg-surface p-3">
      <h3 className="label break-words text-muted">{title}</h3>
      {children}
    </section>
  );
}

function HabitTile({ title, row, fallback }: { title: string; row: ConsistencyRow | null; fallback: string }) {
  return (
    <Tile title={title}>
      {row ? (
        <>
          <p className="break-words text-small font-semibold">{row.name}</p>
          <p className="text-small tabular-nums text-muted">{pctText(row.pct)}</p>
        </>
      ) : (
        <p className="text-small text-muted">{fallback}</p>
      )}
    </Tile>
  );
}

/** One habit: its name and share, then a strip of one small rectangle per day, oldest on the left. */
function HabitStrip({ row, days }: { row: ConsistencyRow; days: number }) {
  const count = (s: CellState) => row.cells.filter((c) => c === s).length;
  return (
    <li className="flex flex-col gap-1.5 py-2">
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 break-words text-small">{row.name}</span>
        <span className="shrink-0 text-small tabular-nums text-muted">{pctText(row.pct)}</span>
      </div>
      <div role="img" aria-label={t.row(row.name, pctText(row.pct), count("done"), count("missed"), count("paused"), days)} className={cx("flex h-4", days > 30 ? "gap-px" : "gap-[2px]")}>
        {row.cells.map((state, i) => (
          <span key={i} className={cx("min-w-0 flex-1 rounded-cell", cellClass[state])} />
        ))}
      </div>
    </li>
  );
}

/**
 * Read only view over the habit logs: three tiles, a daily share line with its 7 day average, and each habit's
 * days as a strip under its group. Every range comes with the page, so switching is instant; the address keeps
 * the choice for a reload.
 */
export function ConsistencySection({ byRange, range: initial, groups }: { byRange: Record<ConsistencyRange, Consistency>; range: ConsistencyRange; groups: Array<{ id: number; name: string }> }) {
  const [range, setRange] = useState(initial);
  // Only days since the start are shown, so a longer range is offered only when it would show more days.
  const longest = byRange[CONSISTENCY_RANGES[CONSISTENCY_RANGES.length - 1]!];
  const lastDay = longest.days[longest.days.length - 1]?.date;
  const span = longest.start && lastDay ? diffDays(longest.start, lastDay) + 1 : Number.POSITIVE_INFINITY;
  const ranges = CONSISTENCY_RANGES.filter((r, i) => i === 0 || CONSISTENCY_RANGES[i - 1]! < span);
  const current = ranges.includes(range) ? range : ranges[ranges.length - 1]!;
  const data = byRange[current];
  const shown = data.days.length;
  const anyDue = data.days.some((d) => d.due > 0);
  const today = data.days[shown - 1]?.date;
  const sections = bySection(groups, data.rows);
  // With nothing due there is nothing to rank; with every habit level, no habit stands out.
  const noRank = data.rows.some((r) => r.pct !== null) ? t.allEven : t.none;
  const change = data.average !== null && data.previousAverage !== null ? t.change(data.average - data.previousAverage, shown) : t.noCompare;

  return (
    <section id="consistency" aria-labelledby="consistency-heading" className="flex scroll-mt-4 flex-col gap-3">
      <SectionHeading
        id="consistency-heading"
        action={
          ranges.length > 1 && (
            <div className="flex overflow-hidden rounded-pill border border-line" role="group" aria-label={t.rangeGroup}>
              {ranges.map((r) => (
                <button
                  key={r}
                  type="button"
                  aria-pressed={r === current}
                  aria-label={t.range(r)}
                  onClick={() => {
                    setRange(r);
                    window.history.replaceState(window.history.state, "", `/habits?range=${r}`);
                  }}
                  className={cx("label motion-fast flex h-11 min-w-11 items-center justify-center rounded-pill px-3 tabular-nums transition-colors", r === current ? "bg-text text-bg" : "text-muted hover:text-text")}
                >
                  {t.rangeShort(r)}
                </button>
              ))}
            </div>
          )
        }
      >
        {t.title}
      </SectionHeading>

      <div className="grid grid-cols-3 gap-2">
        <Tile title={t.average(shown)}>
          <p className="heading text-heading font-extrabold tabular-nums">{pctText(data.average)}</p>
          <p className="text-small text-muted">{change}</p>
        </Tile>
        <HabitTile title={t.strongest} row={data.strongest} fallback={noRank} />
        <HabitTile title={t.weakest} row={data.weakest} fallback={noRank} />
      </div>

      <Panel inner="flex flex-col gap-3">
        {!anyDue ? (
          <p className="text-small text-muted">{t.empty}</p>
        ) : shown < CHART_MIN_DAYS ? (
          <p className="text-small text-muted">{t.chartSoon(shown)}</p>
        ) : (
          <>
            <MetricLine
              points={data.days.map((d) => ({ date: d.date, value: d.pct }))}
              label={t.chart}
              format={t.pct}
              domain={[0, 100]}
              height={CHART_HEIGHT}
              color="var(--color-muted)"
              width={1}
              overlay={{ points: data.days.map((d) => ({ date: d.date, value: d.rolling })), color: "var(--color-accent)", width: 3 }}
              reference={{ value: 50, label: t.reference }}
              highlight={today ? { date: today, color: "var(--color-text)" } : undefined}
            />
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-small text-muted" aria-hidden="true">
              <span className="flex items-center gap-2">
                <span className="block h-px w-5 bg-muted" />
                {t.daily}
              </span>
              <span className="flex items-center gap-2">
                <span className="block h-[3px] w-5 rounded-pill bg-accent" />
                {t.rolling}
              </span>
            </div>
          </>
        )}
      </Panel>

      {data.rows.length > 0 && (
        <Panel inner="flex flex-col gap-2">
          <div className="flex justify-between gap-3 text-label text-muted" aria-hidden="true">
            <span>{formatShortDate(data.days[0]!.date)}</span>
            <span>{formatShortDate(data.days[shown - 1]!.date)}</span>
          </div>
          <div role="group" aria-label={t.grid} className="flex flex-col gap-3">
            {sections.map((s) => (
              <div key={s.id ?? "none"}>
                <h3 className="label text-muted">{s.name}</h3>
                <ul className="divide-y divide-line">
                  {s.items.map((row) => (
                    <HabitStrip key={row.id} row={row} days={shown} />
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-small text-muted" aria-hidden="true">
            {(["done", "missed", "paused"] as const).map((s) => (
              <span key={s} className="flex items-center gap-2">
                <span className={cx("block h-4 w-3 shrink-0 rounded-cell", cellClass[s])} />
                {t[s]}
              </span>
            ))}
          </div>
          {data.hasWeekly && <p className="text-small text-muted">{t.weeklyNote}</p>}
        </Panel>
      )}
    </section>
  );
}
