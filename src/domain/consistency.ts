import { addDays, type DateStr, eachDay } from "./dates";
import { habitDayReader, weeklyWindows, type HabitVersionInput, type LogInput, type PauseInput } from "./streaks";

export const CONSISTENCY_RANGES = [7, 30, 90] as const;
export type ConsistencyRange = (typeof CONSISTENCY_RANGES)[number];
export const DEFAULT_CONSISTENCY_RANGE: ConsistencyRange = 30;
const ROLLING_DAYS = 7;

/** Paused is a paused day of a habit that was in effect; not due is a weekly habit's day without a log, or before it began. */
export type CellState = "done" | "missed" | "paused" | "not_due";

export interface ConsistencyHabitInput {
  id: number;
  name: string;
  /** The habit's group, for showing rows under their group; null is No group. */
  groupId?: number | null;
  versions: HabitVersionInput[];
  pauses: PauseInput[];
  logs: LogInput[];
}

export interface ConsistencyDay {
  date: DateStr;
  done: number;
  due: number;
  /** Done over due as a percentage, or null when nothing was due. */
  pct: number | null;
  /** Mean of the daily percentages over the 7 days ending here, skipping days with nothing due. */
  rolling: number | null;
}

export interface ConsistencyRow {
  id: number;
  name: string;
  groupId: number | null;
  /** One state per day of the range, oldest first. */
  cells: CellState[];
  /** Daily days done plus weekly weeks met. */
  done: number;
  /** Daily days due plus weekly weeks counted. */
  due: number;
  /** done over due, or null when nothing was due. */
  pct: number | null;
}

export interface Consistency {
  /** The first day the user tracked anything, when given; no day before it is shown or counted. */
  start: DateStr | null;
  days: ConsistencyDay[];
  rows: ConsistencyRow[];
  today: { done: number; due: number };
  /** Mean of the daily percentages in the range. */
  average: number | null;
  /**
   * The same mean over the same number of days just before the range, or null when any of those days is before
   * the start, so a comparison is always between two whole periods.
   */
  previousAverage: number | null;
  /** The habit with the highest share in the range, and the one with the lowest; both null when nothing was due or every scored habit is level. */
  strongest: ConsistencyRow | null;
  weakest: ConsistencyRow | null;
  /** Some habit had a weekly version in effect during the range. */
  hasWeekly: boolean;
}

const mean = (xs: number[]): number | null => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const pctOf = (done: number, due: number): number | null => (due > 0 ? (done / due) * 100 : null);

/**
 * Daily habit consistency over a range ending today. Due and done come from habitDayReader, the same
 * definition the streaks use. Weekly habits stay out of the daily line, because 3 of 7 days is a full week:
 * in the grid they show done on logged days and not due otherwise, and their row counts weeks met.
 * Dates are local date strings, as stored in habit_logs. With a start date, the range is cut to begin
 * there and the rolling line never reaches back before it.
 */
export function habitConsistency(
  habits: ConsistencyHabitInput[],
  opts: { today: DateStr; range: ConsistencyRange; weekStart: number; start?: DateStr },
): Consistency {
  const { today, range, weekStart } = opts;
  const start = opts.start && opts.start <= today ? opts.start : null;
  const later = (a: DateStr, b: DateStr | null) => (b && b > a ? b : a);
  const from = later(addDays(today, -(range - 1)), start);
  const shown = eachDay(from, today).length;
  // The period before, for the comparison: as long as the range, and wholly on or after the start.
  const prevFrom = addDays(from, -shown);
  const hasPrevious = !start || prevFrom >= start;
  // The rolling line needs 6 days before the range starts, and the comparison needs the whole period before.
  const dates = eachDay(later(addDays(from, -Math.max(ROLLING_DAYS - 1, hasPrevious ? shown : 0)), start), today);
  const doneBy = new Map<DateStr, number>(dates.map((d) => [d, 0]));
  const dueBy = new Map<DateStr, number>(dates.map((d) => [d, 0]));

  let hasWeekly = false;
  const rows: ConsistencyRow[] = habits.map((h) => {
    const read = habitDayReader({ versions: h.versions, pauses: h.pauses, logs: h.logs, today });
    const cells: CellState[] = [];
    let unitsDone = 0;
    let unitsDue = 0;
    for (const d of dates) {
      const day = read(d);
      if (d >= from && day.version?.frequency === "weekly") hasWeekly = true;
      let state: CellState = "not_due";
      if (day.paused && day.version) {
        state = "paused";
      } else if (day.due && day.version?.frequency === "weekly") {
        state = day.done ? "done" : "not_due";
      } else if (day.due) {
        state = day.done ? "done" : "missed";
        dueBy.set(d, (dueBy.get(d) ?? 0) + 1);
        if (day.done) doneBy.set(d, (doneBy.get(d) ?? 0) + 1);
        if (d >= from) {
          unitsDue += 1;
          if (day.done) unitsDone += 1;
        }
      }
      if (d >= from) cells.push(state);
    }
    // A week counts once it has ended, or early when it is already met. The week in progress is not a miss yet.
    const weeks = weeklyWindows({ versions: h.versions, pauses: h.pauses, logs: h.logs, today, weekStart }).filter(
      (w) => w.end >= from && w.required > 0 && (!w.containsToday || w.completions >= w.required),
    );
    for (const w of weeks) {
      unitsDue += 1;
      if (w.completions >= w.required) unitsDone += 1;
    }
    return { id: h.id, name: h.name, groupId: h.groupId ?? null, cells, done: unitsDone, due: unitsDue, pct: pctOf(unitsDone, unitsDue) };
  });

  const daily = dates.map((d) => {
    const done = doneBy.get(d) ?? 0;
    const due = dueBy.get(d) ?? 0;
    return { date: d, done, due, pct: pctOf(done, due) };
  });
  const days: ConsistencyDay[] = daily.flatMap((day, i) => {
    if (day.date < from) return [];
    const window = daily.slice(Math.max(0, i - ROLLING_DAYS + 1), i + 1).flatMap((x) => (x.pct === null ? [] : [x.pct]));
    return [{ ...day, rolling: mean(window) }];
  });
  const last = days[days.length - 1];
  const scoredPcts = (list: Array<{ pct: number | null }>) => list.flatMap((d) => (d.pct === null ? [] : [d.pct]));
  const { strongest, weakest } = extremes(rows);
  return {
    start,
    days,
    rows,
    today: { done: last?.done ?? 0, due: last?.due ?? 0 },
    average: mean(scoredPcts(days)),
    previousAverage: hasPrevious ? mean(scoredPcts(daily.filter((d) => d.date >= prevFrom && d.date < from))) : null,
    strongest,
    weakest,
    hasWeekly,
  };
}

/**
 * Highest and lowest share among the habits with something due. A tie on share goes to the habit with more done
 * for the strongest, and more missed for the weakest, then to the one higher in the list. When every scored habit
 * has the same share neither is named: calling one of them strongest would mean nothing.
 */
function extremes(rows: ConsistencyRow[]): { strongest: ConsistencyRow | null; weakest: ConsistencyRow | null } {
  const scored = rows.filter((r): r is ConsistencyRow & { pct: number } => r.pct !== null);
  if (scored.length === 0) return { strongest: null, weakest: null };
  const strongest = scored.reduce((best, r) => (r.pct > best.pct || (r.pct === best.pct && r.done > best.done) ? r : best));
  const weakest = scored.reduce((worst, r) => (r.pct < worst.pct || (r.pct === worst.pct && r.due - r.done > worst.due - worst.done) ? r : worst));
  return weakest.pct === strongest.pct ? { strongest: null, weakest: null } : { strongest, weakest };
}
