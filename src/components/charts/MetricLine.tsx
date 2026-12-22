import { formatShortDate } from "@/domain/dates";

const W = 320;
const DEFAULT_H = 90;
const FONT = 11;

export interface LineSeries {
  points: Array<{ date: string; value: number | null }>;
  /** CSS colour for the line. Default the text colour. */
  color?: string;
  width?: number;
}

function toSegments(points: LineSeries["points"], x: (i: number) => number, y: (v: number) => number): string[][] {
  const segments: string[][] = [];
  let cur: string[] = [];
  points.forEach((p, i) => {
    if (p.value === null) {
      if (cur.length) segments.push(cur);
      cur = [];
    } else cur.push(`${x(i)},${y(p.value)}`);
  });
  if (cur.length) segments.push(cur);
  return segments;
}

/**
 * A small line over days. Gaps where a day has no scored value. Square ends, no round markers.
 * domain fixes the scale (for example 0 to 100); overlay draws a second line on the same days, told apart by colour and weight.
 * highlight marks one day's value with a short vertical line in its own colour, never a round marker.
 * reference draws a quiet level line, labelled in a left margin so it never sits under the lines.
 */
export function MetricLine({
  points,
  label,
  format,
  domain,
  color = "var(--color-text)",
  width = 1.5,
  overlay,
  highlight,
  reference,
  height = DEFAULT_H,
  minValues = 2,
}: {
  points: LineSeries["points"];
  label: string;
  format: (v: number) => string;
  domain?: [number, number];
  color?: string;
  width?: number;
  overlay?: LineSeries;
  highlight?: { date: string; color: string };
  reference?: { value: number; label: string };
  /** Height in the drawing's units; the width is 320 and the chart scales to fit its box. */
  height?: number;
  /** Fewer days with a value than this draws nothing. One is enough when the scale is fixed. */
  minValues?: number;
}) {
  const vals = points.map((p) => p.value).filter((v): v is number => v !== null);
  if (vals.length < Math.max(1, minValues)) return null;
  const all = [...vals, ...(overlay?.points ?? []).flatMap((p) => (p.value === null ? [] : [p.value]))];
  let lo = domain ? domain[0] : Math.min(...all);
  let hi = domain ? domain[1] : Math.max(...all);
  if (hi === lo) {
    lo -= 1;
    hi += 1;
  }
  const H = height;
  const PAD = { l: reference ? 30 : 4, r: 4, t: 8, b: 20 };
  const x = (i: number) => PAD.l + (i / Math.max(1, points.length - 1)) * (W - PAD.l - PAD.r);
  const y = (v: number) => PAD.t + (1 - (v - lo) / (hi - lo)) * (H - PAD.t - PAD.b);
  const lines: Array<{ segments: string[][]; color: string; width: number }> = [{ segments: toSegments(points, x, y), color, width }];
  if (overlay) lines.push({ segments: toSegments(overlay.points, x, y), color: overlay.color ?? "var(--color-text)", width: overlay.width ?? 1.5 });
  const mark = highlight ? points.findIndex((p) => p.date === highlight.date) : -1;
  const hiValue = mark >= 0 ? points[mark]!.value : null;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${label}, ${format(Math.min(...vals))} to ${format(Math.max(...vals))}`} className="block h-auto w-full">
      <line x1={PAD.l} x2={W - PAD.r} y1={H - PAD.b} y2={H - PAD.b} stroke="var(--color-line)" />
      {reference && reference.value > lo && reference.value < hi && (
        <>
          <line x1={PAD.l} x2={W - PAD.r} y1={y(reference.value)} y2={y(reference.value)} stroke="var(--color-line)" strokeWidth={1} />
          <text x={0} y={y(reference.value) + FONT / 3} fontSize={FONT} fill="var(--color-muted)">
            {reference.label}
          </text>
        </>
      )}
      {lines.map((line, li) =>
        line.segments.map((s, i) =>
          s.length === 1 ? (
            <rect key={`${li}-${i}`} x={Number(s[0]!.split(",")[0]) - 2} y={Number(s[0]!.split(",")[1]) - 2} width={4} height={4} fill={line.color} />
          ) : (
            <polyline key={`${li}-${i}`} points={s.join(" ")} fill="none" stroke={line.color} strokeWidth={line.width} strokeLinecap="square" strokeLinejoin="miter" />
          ),
        ),
      )}
      {hiValue !== null && (
        <line x1={x(mark)} x2={x(mark)} y1={Math.max(1, y(hiValue) - 9)} y2={Math.min(H - PAD.b, y(hiValue) + 9)} stroke={highlight!.color} strokeWidth={3} strokeLinecap="square" />
      )}
      <text x={PAD.l} y={H - 4} fontSize={FONT} fill="var(--color-muted)">
        {formatShortDate(points[0]!.date)}
      </text>
      <text x={W - PAD.r} y={H - 4} fontSize={FONT} textAnchor="end" fill="var(--color-muted)">
        {formatShortDate(points[points.length - 1]!.date)}
      </text>
    </svg>
  );
}
