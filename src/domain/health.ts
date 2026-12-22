import { addDays, type DateStr } from "./dates";

/** The stored values of one Whoop day. Any of them can be missing. */
export interface HealthDayRow {
  date: DateStr;
  sleepMinutes: number | null;
  sleepPerformance: number | null;
  hrvMs: number | null;
  restingHr: number | null;
  strain: number | null;
}

export type CompareMetric = "hrv" | "restingHr" | "strain";

export interface Comparison {
  /** Today's value minus the 30 day average, rounded for display. */
  diff: number;
  /** True when the difference is good news, false when bad, null when neither (strain). */
  better: boolean | null;
}

export interface HealthToday {
  /** The day shown: today, or yesterday when today has no sleep data yet. */
  date: DateStr;
  isToday: boolean;
  sleepPerformance: number | null;
  sleepMinutes: number | null;
  hrv: number | null;
  restingHr: number | null;
  strain: number | null;
  /** Sleep performance for the 7 days ending today. A day without data is null, never 0. */
  trend: Array<{ date: DateStr; value: number | null }>;
  /** Average of the 30 days before the day shown, not counting it. */
  averages: Record<CompareMetric, number | null>;
  compare: Record<CompareMetric, Comparison | null>;
}

const TREND_DAYS = 7;
const AVERAGE_DAYS = 30;

const hasSleep = (r: HealthDayRow | undefined) => Boolean(r && (r.sleepPerformance !== null || r.sleepMinutes !== null));

function mean(xs: Array<number | null>): number | null {
  const v = xs.filter((x): x is number => x !== null);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

/** Higher HRV is better and lower resting heart rate is better; strain is neither. */
const BETTER_WHEN: Record<CompareMetric, "higher" | "lower" | null> = { hrv: "higher", restingHr: "lower", strain: null };
/** Whole numbers for HRV and heart rate, one decimal for strain. */
const roundFor = (m: CompareMetric, v: number) => (m === "strain" ? Math.round(v * 10) / 10 : Math.round(v));

function comparison(metric: CompareMetric, value: number | null, average: number | null): Comparison | null {
  if (value === null || average === null) return null;
  const diff = roundFor(metric, value - average);
  const way = BETTER_WHEN[metric];
  const better = way === null || diff === 0 ? null : way === "higher" ? diff > 0 : diff < 0;
  return { diff, better };
}

/**
 * Today's Whoop view from stored rows, by the person's local today. When today has no sleep yet
 * (Whoop has not synced or scored it), the view falls back to yesterday and says so.
 */
export function healthToday(rows: HealthDayRow[], today: DateStr): HealthToday {
  const byDate = new Map(rows.map((r) => [r.date, r]));
  const isToday = hasSleep(byDate.get(today)) || !hasSleep(byDate.get(addDays(today, -1)));
  const date = isToday ? today : addDays(today, -1);
  const row = byDate.get(date);
  const before = Array.from({ length: AVERAGE_DAYS }, (_, i) => byDate.get(addDays(date, -(i + 1))));
  const averages: Record<CompareMetric, number | null> = {
    hrv: mean(before.map((r) => r?.hrvMs ?? null)),
    restingHr: mean(before.map((r) => r?.restingHr ?? null)),
    strain: mean(before.map((r) => r?.strain ?? null)),
  };
  const values = { hrv: row?.hrvMs ?? null, restingHr: row?.restingHr ?? null, strain: row?.strain ?? null };
  return {
    date,
    isToday,
    sleepPerformance: row?.sleepPerformance ?? null,
    sleepMinutes: row?.sleepMinutes ?? null,
    ...values,
    trend: Array.from({ length: TREND_DAYS }, (_, i) => {
      const d = addDays(today, i - (TREND_DAYS - 1));
      return { date: d, value: byDate.get(d)?.sleepPerformance ?? null };
    }),
    averages,
    compare: {
      hrv: comparison("hrv", values.hrv, averages.hrv),
      restingHr: comparison("restingHr", values.restingHr, averages.restingHr),
      strain: comparison("strain", values.strain, averages.strain),
    },
  };
}
