import Link from "next/link";
import { copy } from "@/copy";
import { formatDate, formatShortDate } from "@/domain/dates";
import type { HeatCell } from "@/domain/training";
import { ScrollEnd } from "./ScrollEnd";

const CELL = 12;
const GAP = 2;

/** Four shades by working sets, plus none. Squares only, no rounded markers. */
function shade(n: number, max: number): string {
  if (n === 0) return "var(--color-surface)";
  const t = max <= 0 ? 1 : n / max;
  if (t <= 0.25) return "color-mix(in srgb, var(--color-neon) 25%, var(--color-surface))";
  if (t <= 0.5) return "color-mix(in srgb, var(--color-neon) 45%, var(--color-surface))";
  if (t <= 0.75) return "color-mix(in srgb, var(--color-neon) 70%, var(--color-surface))";
  return "var(--color-neon)";
}

export function Heatmap({ weeks, max }: { weeks: HeatCell[][]; max: number }) {
  const width = weeks.length * (CELL + GAP);
  const height = 7 * (CELL + GAP);
  const weekly = weeks.map((col) => ({ start: col[0]?.date ?? "", sets: col.reduce((a, c) => a + c.sets, 0) })).filter((w) => w.sets > 0);
  return (
    <figure className="space-y-2">
      <figcaption className="text-small text-muted">{copy.train.heatmapCaption}</figcaption>
      <ScrollEnd className="overflow-x-auto pb-2">
        <svg width={width} height={height} role="group" aria-label={copy.train.heatmapCaption} className="block">
          {weeks.map((col, x) =>
            col.map((c, y) =>
              c.future ? null : (
                <Link key={c.date} href={`/train/day/${c.date}`} aria-label={`${formatDate(c.date)}, ${copy.train.workingSets(c.sets)}`}>
                  <rect x={x * (CELL + GAP)} y={y * (CELL + GAP)} width={CELL} height={CELL} fill={shade(c.sets, max)} stroke="var(--color-line)" strokeWidth={c.sets ? 0 : 1}>
                    <title>{`${formatDate(c.date)}, ${copy.train.workingSets(c.sets)}`}</title>
                  </rect>
                </Link>
              ),
            ),
          )}
        </svg>
      </ScrollEnd>
      <details>
        <summary className="label flex h-11 cursor-pointer items-center text-muted hover:text-text">{copy.train.tableToggle}</summary>
        {weekly.length === 0 ? (
          <p className="text-small text-muted">{copy.train.noData}</p>
        ) : (
          <table className="w-full text-small">
            <thead>
              <tr className="text-left text-muted">
                <th className="py-1 font-medium">{copy.train.weekOf}</th>
                <th className="py-1 text-right font-medium">{copy.train.workingSetsHeading}</th>
              </tr>
            </thead>
            <tbody>
              {weekly.map((w) => (
                <tr key={w.start} className="border-t border-line">
                  <td className="py-1">{formatShortDate(w.start)}</td>
                  <td className="py-1 text-right">{w.sets}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </details>
    </figure>
  );
}
