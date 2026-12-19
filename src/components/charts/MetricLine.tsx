import { formatShortDate } from "@/domain/dates";

const W = 320;
const H = 90;
const PAD = { l: 4, r: 4, t: 8, b: 18 };

/** A small 30 day line. Gaps where a day has no scored value. Square ends, no round markers. */
export function MetricLine({ points, label, format }: { points: Array<{ date: string; value: number | null }>; label: string; format: (v: number) => string }) {
  const vals = points.map((p) => p.value).filter((v): v is number => v !== null);
  if (vals.length < 2) return null;
  let lo = Math.min(...vals);
  let hi = Math.max(...vals);
  if (hi === lo) {
    lo -= 1;
    hi += 1;
  }
  const x = (i: number) => PAD.l + (i / Math.max(1, points.length - 1)) * (W - PAD.l - PAD.r);
  const y = (v: number) => PAD.t + (1 - (v - lo) / (hi - lo)) * (H - PAD.t - PAD.b);
  const segments: string[][] = [];
  let cur: string[] = [];
  points.forEach((p, i) => {
    if (p.value === null) {
      if (cur.length) segments.push(cur);
      cur = [];
    } else cur.push(`${x(i)},${y(p.value)}`);
  });
  if (cur.length) segments.push(cur);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${label}, ${format(Math.min(...vals))} to ${format(Math.max(...vals))}`} className="block h-auto w-full">
      <line x1={PAD.l} x2={W - PAD.r} y1={H - PAD.b} y2={H - PAD.b} stroke="var(--color-line)" />
      {segments.map((s, i) =>
        s.length === 1 ? (
          <rect key={i} x={Number(s[0]!.split(",")[0]) - 2} y={Number(s[0]!.split(",")[1]) - 2} width={4} height={4} fill="var(--color-text)" />
        ) : (
          <polyline key={i} points={s.join(" ")} fill="none" stroke="var(--color-text)" strokeWidth={1.5} strokeLinecap="square" strokeLinejoin="miter" />
        ),
      )}
      <text x={PAD.l} y={H - 4} fontSize={10} fill="var(--color-muted)">
        {formatShortDate(points[0]!.date)}
      </text>
      <text x={W - PAD.r} y={H - 4} fontSize={10} textAnchor="end" fill="var(--color-muted)">
        {formatShortDate(points[points.length - 1]!.date)}
      </text>
    </svg>
  );
}
