import { copy } from "@/copy";
import { formatDate, formatShortDate } from "@/domain/dates";
import type { StrengthPoint } from "@/domain/training";
import { displayWeight, type WeightUnit } from "@/domain/units";

const W = 640;
const H = 220;
const PAD = { l: 44, r: 12, t: 12, b: 28 };

/** One line for one lift. Points are small squares, never round markers. */
export function StrengthLine({ points, kind, unit }: { points: StrengthPoint[]; kind: "e1rm" | "reps"; unit: WeightUnit }) {
  const fmt = (v: number) => (kind === "reps" ? String(Math.round(v)) : displayWeight(v, unit));
  const caption = kind === "reps" ? copy.train.strengthReps : copy.train.strengthE1rm(unit);
  if (points.length === 0) return <p className="text-small text-muted">{copy.train.noData}</p>;
  const values = points.map((p) => p.value);
  let lo = Math.min(...values);
  let hi = Math.max(...values);
  if (hi === lo) {
    lo -= 1;
    hi += 1;
  }
  const t0 = new Date(points[0]!.date).getTime();
  const t1 = new Date(points[points.length - 1]!.date).getTime();
  const x = (d: string) => PAD.l + (t1 === t0 ? (W - PAD.l - PAD.r) / 2 : ((new Date(d).getTime() - t0) / (t1 - t0)) * (W - PAD.l - PAD.r));
  const y = (v: number) => PAD.t + (1 - (v - lo) / (hi - lo)) * (H - PAD.t - PAD.b);
  const ticks = [lo, (lo + hi) / 2, hi];
  return (
    <figure className="space-y-2">
      <figcaption className="text-small text-muted">{caption}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={caption} className="block h-auto w-full">
        {ticks.map((t, i) => (
          <g key={i}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} stroke="var(--color-line)" strokeWidth={1} />
            <text x={PAD.l - 6} y={y(t) + 4} textAnchor="end" fontSize={11} fill="var(--color-muted)">
              {fmt(t)}
            </text>
          </g>
        ))}
        <text x={PAD.l} y={H - 8} fontSize={11} fill="var(--color-muted)">
          {formatShortDate(points[0]!.date)}
        </text>
        <text x={W - PAD.r} y={H - 8} fontSize={11} textAnchor="end" fill="var(--color-muted)">
          {formatShortDate(points[points.length - 1]!.date)}
        </text>
        <polyline fill="none" stroke="var(--color-text)" strokeWidth={2} strokeLinejoin="miter" points={points.map((p) => `${x(p.date)},${y(p.value)}`).join(" ")} />
        {points.map((p) => (
          <rect key={p.workoutId} x={x(p.date) - 3} y={y(p.value) - 3} width={6} height={6} fill="var(--color-text)">
            <title>{`${formatDate(p.date)}, ${fmt(p.value)}`}</title>
          </rect>
        ))}
      </svg>
      <details>
        <summary className="label flex h-11 cursor-pointer items-center text-muted hover:text-text">{copy.train.tableToggle}</summary>
        <table className="w-full text-small">
          <thead>
            <tr className="text-left text-muted">
              <th className="py-1 font-medium">{copy.train.session}</th>
              <th className="py-1 text-right font-medium">{kind === "reps" ? copy.train.reps : copy.train.weight(unit)}</th>
            </tr>
          </thead>
          <tbody>
            {[...points].reverse().map((p) => (
              <tr key={p.workoutId} className="border-t border-line">
                <td className="py-1">{formatDate(p.date)}</td>
                <td className="py-1 text-right">{fmt(p.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
