import { cx } from "@/components/ui";
import { copy } from "@/copy";
import { formatShortDate } from "@/domain/dates";
import type { Consistency, ConsistencyDay, ConsistencyWeek, DayState } from "@/domain/training";

/** Filled when trained, outlined when planned, faint on a rest day, fainter before the start. Squares only. */
const BOX: Record<DayState, string> = {
  done: "border-accent bg-accent",
  missed: "border-muted",
  due: "border-muted",
  planned: "border-muted",
  rest: "border-surface bg-surface",
  before: "border-transparent bg-surface opacity-40",
};

/** Finished weeks shown straight away; older ones sit behind a toggle. */
const RECENT_WEEKS = 8;

function dayText(d: ConsistencyDay): string {
  return copy.train.dayLabel(copy.train.shortWeekday(d.weekday), formatShortDate(d.date), d.plan, copy.train.dayStates[d.state], d.today);
}

/** "2 of 5" on screen, the full sentence for screen readers. Nothing when the week has no plan and no training. */
export function WeekCount({ week }: { week: ConsistencyWeek }) {
  if (week.planned === 0 && week.trained === 0) return null;
  return (
    <span className="label text-muted">
      <span aria-hidden="true">{copy.train.weekCount(week)}</span>
      <span className="sr-only">{copy.train.weekCountLabel(week)}</span>
    </span>
  );
}

function WeekStrip({ week }: { week: ConsistencyWeek }) {
  return (
    <ol className="grid max-w-lg grid-cols-7 gap-1.5">
      {week.days.map((d) => (
        <li key={d.date} className="min-w-0">
          <span aria-hidden="true" className={cx("label block text-center", d.today ? "text-text" : "text-muted")}>
            {copy.train.shortWeekday(d.weekday)}
          </span>
          <span aria-hidden="true" className={cx("mt-1 block aspect-square w-full rounded-check border-2", BOX[d.state], d.today && "outline-2 outline-offset-2 outline-text")} />
          {d.plan.map((name) => (
            <span key={name} aria-hidden="true" className="wrap-fade mt-1.5 block text-label text-muted">
              {name}
            </span>
          ))}
          <span className="sr-only">{dayText(d)}</span>
        </li>
      ))}
    </ol>
  );
}

function WeekRows({ weeks }: { weeks: ConsistencyWeek[] }) {
  return (
    <ol className="max-w-lg space-y-1.5">
      {weeks.map((w) => (
        <li key={w.start} className="grid grid-cols-[4rem_minmax(0,1fr)_3.5rem] items-center gap-3">
          <span className="text-small text-muted">
            <span aria-hidden="true">{formatShortDate(w.start)}</span>
            <span className="sr-only">{copy.train.weekRow(formatShortDate(w.start))}</span>
          </span>
          <span aria-hidden="true" className="grid grid-cols-7 gap-1">
            {w.days.map((d) => (
              <span key={d.date} className={cx("block aspect-square rounded-check border-2", BOX[d.state])} />
            ))}
          </span>
          <span className="text-right text-small">
            <span aria-hidden="true">{copy.train.weekCount(w)}</span>
            <span className="sr-only">{copy.train.weekCountLabel(w)}</span>
          </span>
          <ul className="sr-only">
            {w.days.map((d) => (
              <li key={d.date}>{dayText(d)}</li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}

/** This week as seven boxes with the plan under each day, a line since the start, then each finished week as a row. Nothing to tap. */
export function WeekView({ data }: { data: Consistency }) {
  const recent = data.past.slice(0, RECENT_WEEKS);
  const older = data.past.slice(RECENT_WEEKS);
  return (
    <div className="mt-3 space-y-4">
      <WeekStrip week={data.thisWeek} />
      <p className="text-small text-muted">{copy.train.sinceStart(formatShortDate(data.start), data)}</p>
      {recent.length > 0 && (
        <div className="space-y-2">
          <h3 className="label text-muted">{copy.train.pastWeeks}</h3>
          <WeekRows weeks={recent} />
          {older.length > 0 && (
            <details>
              <summary className="label flex h-11 cursor-pointer items-center text-muted hover:text-text">{copy.train.olderWeeks}</summary>
              <WeekRows weeks={older} />
            </details>
          )}
        </div>
      )}
    </div>
  );
}
