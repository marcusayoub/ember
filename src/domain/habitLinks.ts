import { addDays, type DateStr } from "./dates";

export type HealthMetric = "sleep" | "hrv" | "restingHr" | "strain";

export const HEALTH_METRICS: HealthMetric[] = ["sleep", "hrv", "restingHr", "strain"];

export interface WhoopDayInput {
  date: DateStr;
  sleepMinutes: number | null;
  hrvMs: number | null;
  restingHr: number | null;
  strain: number | null;
}

export interface HabitStatusInput {
  habitId: number;
  habitName: string;
  statuses: Array<{ date: DateStr; done: boolean }>;
}

export interface HabitLink {
  habitId: number;
  habitName: string;
  metric: HealthMetric;
  doneAverage: number;
  notDoneAverage: number;
  difference: number;
  doneDays: number;
  notDoneDays: number;
  /** Difference divided by the metric's standard deviation across all days. */
  score: number;
}

export const MIN_DAYS_PER_GROUP = 10;

function metricValue(day: WhoopDayInput | undefined, metric: HealthMetric): number | null {
  if (!day) return null;
  switch (metric) {
    case "sleep":
      return day.sleepMinutes;
    case "hrv":
      return day.hrvMs;
    case "restingHr":
      return day.restingHr;
    case "strain":
      return day.strain;
  }
}

/** Strain is matched to the same day. Sleep, HRV and resting heart rate to the night after. */
export function matchedDate(habitDay: DateStr, metric: HealthMetric): DateStr {
  return metric === "strain" ? habitDay : addDays(habitDay, 1);
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

function stdev(xs: number[]): number {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length);
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Patterns, not proof: averages on days a habit was done against days it was not. */
export function habitLinks(habits: HabitStatusInput[], whoop: WhoopDayInput[], minPerGroup = MIN_DAYS_PER_GROUP): HabitLink[] {
  const byDate = new Map(whoop.map((w) => [w.date, w]));
  const spread = new Map<HealthMetric, number>();
  for (const m of HEALTH_METRICS) {
    spread.set(m, stdev(whoop.map((w) => metricValue(w, m)).filter((v): v is number => v !== null)));
  }

  const links: HabitLink[] = [];
  for (const h of habits) {
    for (const metric of HEALTH_METRICS) {
      const done: number[] = [];
      const notDone: number[] = [];
      for (const s of h.statuses) {
        const v = metricValue(byDate.get(matchedDate(s.date, metric)), metric);
        if (v === null) continue;
        (s.done ? done : notDone).push(v);
      }
      if (done.length < minPerGroup || notDone.length < minPerGroup) continue;
      const doneAverage = mean(done);
      const notDoneAverage = mean(notDone);
      const difference = doneAverage - notDoneAverage;
      const sd = spread.get(metric) ?? 0;
      links.push({
        habitId: h.habitId,
        habitName: h.habitName,
        metric,
        doneAverage: round1(doneAverage),
        notDoneAverage: round1(notDoneAverage),
        difference: round1(difference),
        doneDays: done.length,
        notDoneDays: notDone.length,
        score: sd > 0 ? Math.abs(difference) / sd : 0,
      });
    }
  }
  return links.sort((a, b) => b.score - a.score);
}
