import { addDays, type DateStr, weekStartOf } from "./dates";

export interface HabitVersionInput {
  effectiveFrom: DateStr;
  kind: "yes_no" | "measured";
  target: number | null;
  unit: string | null;
  frequency: "daily" | "weekly";
  timesPerWeek: number | null;
}

export interface PauseInput {
  startDate: DateStr;
  endDate: DateStr | null;
}

export interface LogInput {
  date: DateStr;
  amount: number;
}

export interface StreakInput {
  versions: HabitVersionInput[];
  pauses: PauseInput[];
  logs: LogInput[];
  today: DateStr;
  /** ISO weekday the week starts on, Monday 1 to Sunday 7. */
  weekStart: number;
}

export interface StreakResult {
  unit: "days" | "weeks";
  current: number;
  /** Best streak in the current unit. Always shown beside current. */
  best: number;
  bestDays: number;
  bestWeeks: number;
  today: {
    amount: number;
    target: number;
    complete: boolean;
    due: boolean;
    paused: boolean;
  };
  week: { completions: number; required: number } | null;
}

export function targetOf(v: HabitVersionInput): number {
  return v.kind === "measured" ? Math.max(v.target ?? 1, Number.EPSILON) : 1;
}

/** The one definition of done: the day's logged total reaches the target of the version in effect. */
export function meetsTarget(total: number, v: HabitVersionInput): boolean {
  return total >= targetOf(v) - 1e-9;
}

function sortVersions(versions: HabitVersionInput[]): HabitVersionInput[] {
  return [...versions].sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? -1 : a.effectiveFrom > b.effectiveFrom ? 1 : 0));
}

export function versionOn(versions: HabitVersionInput[], date: DateStr): HabitVersionInput | null {
  let found: HabitVersionInput | null = null;
  for (const v of sortVersions(versions)) {
    if (v.effectiveFrom <= date) found = v;
  }
  return found;
}

export function isPaused(pauses: PauseInput[], date: DateStr): boolean {
  return pauses.some((p) => p.startDate <= date && (p.endDate === null || date <= p.endDate));
}

function totalsByDate(logs: LogInput[], today: DateStr): Map<DateStr, number> {
  const totals = new Map<DateStr, number>();
  for (const l of logs) {
    if (l.date > today) continue;
    totals.set(l.date, (totals.get(l.date) ?? 0) + l.amount);
  }
  return totals;
}

interface Segment {
  version: HabitVersionInput;
  start: DateStr;
  /** Inclusive end, or null for the open current segment. */
  end: DateStr | null;
}

function segmentStart(v: HabitVersionInput, weekStart: number): DateStr {
  return v.frequency === "weekly" ? weekStartOf(v.effectiveFrom, weekStart) : v.effectiveFrom;
}

function buildSegments(versions: HabitVersionInput[], weekStart: number): Segment[] {
  const sorted = sortVersions(versions);
  const segs: Segment[] = [];
  sorted.forEach((v, i) => {
    const next = sorted[i + 1];
    const start = segmentStart(v, weekStart);
    const end = next ? addDays(segmentStart(next, weekStart), -1) : null;
    if (end !== null && end < start) return;
    segs.push({ version: v, start, end });
  });
  return segs;
}

export interface WeekWindow {
  start: DateStr;
  end: DateStr;
  completions: number;
  /** Times required, capped by the unpaused days the week had. 0 means the week asked nothing. */
  required: number;
  containsToday: boolean;
}

/** The weeks of one weekly segment up to today, with completions counted only on unpaused days. */
function segmentWeeks(seg: Segment, pauses: PauseInput[], today: DateStr, totals: Map<DateStr, number>): WeekWindow[] {
  const out: WeekWindow[] = [];
  const segEnd = seg.end === null || seg.end > today ? today : seg.end;
  const times = Math.max(1, Math.min(6, seg.version.timesPerWeek ?? 1));
  for (let ws = seg.start; ws <= segEnd; ws = addDays(ws, 7)) {
    const we = addDays(ws, 6);
    const lastDay = seg.end !== null && seg.end < we ? seg.end : we;
    let available = 0;
    let completions = 0;
    for (let d = ws; d <= lastDay; d = addDays(d, 1)) {
      if (isPaused(pauses, d)) continue;
      available += 1;
      if (d <= today && meetsTarget(totals.get(d) ?? 0, seg.version)) completions += 1;
    }
    out.push({ start: ws, end: we, completions, required: Math.min(times, available), containsToday: ws <= today && today <= we });
  }
  return out;
}

/** Every week a weekly version was in effect, up to today. The same weeks the streak counts. */
export function weeklyWindows(input: StreakInput): WeekWindow[] {
  const totals = totalsByDate(input.logs, input.today);
  return buildSegments(input.versions, input.weekStart)
    .filter((seg) => seg.version.frequency === "weekly")
    .flatMap((seg) => segmentWeeks(seg, input.pauses, input.today, totals));
}

export interface HabitDay {
  version: HabitVersionInput | null;
  paused: boolean;
  /** A version is in effect and the day is not paused. */
  due: boolean;
  /** The day's total meets the target of the version in effect. */
  done: boolean;
}

/**
 * The one definition of what a habit asked of a date, shared by streak history, health links and consistency.
 * Logs after today are ignored.
 */
export function habitDayReader(input: Omit<StreakInput, "weekStart">): (date: DateStr) => HabitDay {
  const sorted = sortVersions(input.versions);
  const totals = totalsByDate(input.logs, input.today);
  return (date) => {
    const version = versionOn(sorted, date);
    const paused = isPaused(input.pauses, date);
    const due = version !== null && !paused;
    return { version, paused, due, done: due && meetsTarget(totals.get(date) ?? 0, version) };
  };
}

export function computeStreak(input: StreakInput): StreakResult {
  const { pauses, today, weekStart } = input;
  const totals = totalsByDate(input.logs, today);
  const segments = buildSegments(input.versions, weekStart);
  const currentVersion = versionOn(input.versions, today);
  const pausedToday = isPaused(pauses, today);

  const complete = (date: DateStr, v: HabitVersionInput) => meetsTarget(totals.get(date) ?? 0, v);

  let bestDays = 0;
  let bestWeeks = 0;
  let current = 0;
  let week: StreakResult["week"] = null;

  segments.forEach((seg, index) => {
    const isLast = index === segments.length - 1;
    const segEnd = seg.end === null || seg.end > today ? today : seg.end;
    let run = 0;

    if (seg.version.frequency === "daily") {
      for (let d = seg.start; d <= segEnd; d = addDays(d, 1)) {
        if (isPaused(pauses, d)) continue;
        if (complete(d, seg.version)) {
          run += 1;
          bestDays = Math.max(bestDays, run);
        } else if (d !== today) {
          run = 0;
        }
      }
    } else {
      for (const w of segmentWeeks(seg, pauses, today, totals)) {
        if (w.containsToday && isLast) week = { completions: w.completions, required: w.required };
        if (w.required === 0) continue;
        if (w.completions >= w.required) {
          run += 1;
          bestWeeks = Math.max(bestWeeks, run);
        } else if (!w.containsToday) {
          run = 0;
        }
      }
    }

    if (isLast && seg.start <= today) current = run;
  });

  const unit = currentVersion?.frequency === "weekly" ? "weeks" : "days";
  const todayAmount = totals.get(today) ?? 0;

  return {
    unit,
    current: currentVersion ? current : 0,
    best: unit === "weeks" ? bestWeeks : bestDays,
    bestDays,
    bestWeeks,
    today: {
      amount: todayAmount,
      target: currentVersion?.kind === "measured" ? (currentVersion.target ?? 0) : 1,
      complete: currentVersion !== null && meetsTarget(todayAmount, currentVersion),
      due: currentVersion !== null && !pausedToday,
      paused: pausedToday,
    },
    week,
  };
}

/** Finished, unpaused days since the habit began, each marked done or not done. */
export function habitDayStatuses(input: Omit<StreakInput, "weekStart">): Array<{ date: DateStr; done: boolean }> {
  const first = sortVersions(input.versions)[0];
  if (!first) return [];
  const read = habitDayReader(input);
  const out: Array<{ date: DateStr; done: boolean }> = [];
  for (let d = first.effectiveFrom; d < input.today; d = addDays(d, 1)) {
    const day = read(d);
    if (day.due) out.push({ date: d, done: day.done });
  }
  return out;
}
