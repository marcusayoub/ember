import { copy } from "@/copy";
import { MUSCLE_GROUPS, type GroupTotals } from "@/domain/training";

const S = 260;
const C = S / 2;
const R = 96;

function point(i: number, r: number): [number, number] {
  const a = -Math.PI / 2 + (i * 2 * Math.PI) / MUSCLE_GROUPS.length;
  return [C + r * Math.cos(a), C + r * Math.sin(a)];
}

/** Working sets per muscle group. The previous window is a fainter solid outline. */
export function Radar({ current, previous }: { current: GroupTotals; previous: GroupTotals }) {
  const max = Math.max(1, ...Object.values(current), ...Object.values(previous));
  const poly = (t: GroupTotals) =>
    MUSCLE_GROUPS.map((g, i) => point(i, (t[g] / max) * R))
      .map(([x, y]) => `${x},${y}`)
      .join(" ");
  const empty = Object.values(current).every((v) => v === 0) && Object.values(previous).every((v) => v === 0);
  return (
    <figure className="space-y-2">
      <figcaption className="text-small text-muted">{copy.train.balanceCaption}</figcaption>
      {empty ? (
        <p className="text-small text-muted">{copy.train.noData}</p>
      ) : (
        <div className="flex flex-col items-center gap-2">
          <svg viewBox={`0 0 ${S} ${S}`} role="img" aria-label={copy.train.balanceCaption} className="block h-auto w-full max-w-[300px]">
            {[0.25, 0.5, 0.75, 1].map((f) => (
              <polygon
                key={f}
                points={MUSCLE_GROUPS.map((_, i) => point(i, f * R).join(",")).join(" ")}
                fill="none"
                stroke="var(--color-line)"
                strokeWidth={1}
              />
            ))}
            {MUSCLE_GROUPS.map((g, i) => {
              const [x, y] = point(i, R);
              const [lx, ly] = point(i, R + 18);
              return (
                <g key={g}>
                  <line x1={C} y1={C} x2={x} y2={y} stroke="var(--color-line)" strokeWidth={1} />
                  <text x={lx} y={ly + 4} textAnchor="middle" fontSize={11} fill="var(--color-muted)">
                    {copy.muscles[g]}
                  </text>
                </g>
              );
            })}
            <polygon points={poly(previous)} fill="none" stroke="var(--color-muted)" strokeOpacity={0.6} strokeWidth={1.5} />
            <polygon points={poly(current)} fill="var(--color-text)" fillOpacity={0.12} stroke="var(--color-text)" strokeWidth={2} strokeLinejoin="miter" />
          </svg>
          <div className="flex gap-4 text-small text-muted">
            <span className="flex items-center gap-2">
              <span aria-hidden="true" className="inline-block h-[2px] w-5 bg-text" />
              {copy.train.lastWindow}
            </span>
            <span className="flex items-center gap-2">
              <span aria-hidden="true" className="inline-block h-[2px] w-5 bg-muted opacity-60" />
              {copy.train.previousWindow}
            </span>
          </div>
        </div>
      )}
      <details>
        <summary className="label flex h-11 cursor-pointer items-center text-muted hover:text-text">{copy.train.tableToggle}</summary>
        <table className="w-full text-small">
          <thead>
            <tr className="text-left text-muted">
              <th className="py-1 font-medium">{copy.train.muscleGroup}</th>
              <th className="py-1 text-right font-medium">{copy.train.lastWindow}</th>
              <th className="py-1 text-right font-medium">{copy.train.previousWindow}</th>
            </tr>
          </thead>
          <tbody>
            {MUSCLE_GROUPS.map((g) => (
              <tr key={g} className="border-t border-line">
                <td className="py-1">{copy.muscles[g]}</td>
                <td className="py-1 text-right">{current[g]}</td>
                <td className="py-1 text-right">{previous[g]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
