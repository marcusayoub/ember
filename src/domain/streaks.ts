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

export function computeStreak(input: StreakInput): StreakResult {
  const { pauses, today, weekStart } = input;
  const totals = totalsByDate(input.logs, today);
  const segments = buildSegments(input.versions, weekStart);
  const currentVersion = versionOn(input.versions, today);
  const pausedToday = isPaused(pauses, today);

  const complete = (date: DateStr, v: HabitVersionInput) => (totals.get(date) ?? 0) >= targetOf(v) - 1e-9;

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
      const times = Math.max(1, Math.min(6, seg.version.timesPerWeek ?? 1));
      const rangeEnd = seg.end ?? null;
      for (let ws = seg.start; ws <= segEnd; ws = addDays(ws, 7)) {
        const we = addDays(ws, 6);
        const lastDay = rangeEnd !== null && rangeEnd < we ? rangeEnd : we;
        let available = 0;
        let completions = 0;
        for (let d = ws; d <= lastDay; d = addDays(d, 1)) {
          if (isPaused(pauses, d)) continue;
          available += 1;
          if (d <= today && complete(d, seg.version)) completions += 1;
        }
        const required = Math.min(times, available);
        const containsToday = ws <= today && today <= we;
        if (containsToday && isLast) week = { completions, required };
        if (required === 0) continue;
        if (completions >= required) {
          run += 1;
          bestWeeks = Math.max(bestWeeks, run);
        } else if (!containsToday) {
          run = 0;
        }
      }
    }

    if (isLast && seg.start <= today) current = run;
  });

  const unit = currentVersion?.frequency === "weekly" ? "weeks" : "days";
  const todayTarget = currentVersion ? targetOf(currentVersion) : 1;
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
      complete: currentVersion !== null && todayAmount >= todayTarget - 1e-9,
      due: currentVersion !== null && !pausedToday,
      paused: pausedToday,
    },
    week,
  };
}

/** Finished, unpaused days since the habit began, each marked done or not done. */
export function habitDayStatuses(input: Omit<StreakInput, "weekStart">): Array<{ date: DateStr; done: boolean }> {
  const sorted = sortVersions(input.versions);
  const first = sorted[0];
  if (!first) return [];
  const totals = totalsByDate(input.logs, input.today);
  const out: Array<{ date: DateStr; done: boolean }> = [];
  for (let d = first.effectiveFrom; d < input.today; d = addDays(d, 1)) {
    if (isPaused(input.pauses, d)) continue;
    const v = versionOn(sorted, d);
    if (!v) continue;
    out.push({ date: d, done: (totals.get(d) ?? 0) >= targetOf(v) - 1e-9 });
  }
  return out;
}
