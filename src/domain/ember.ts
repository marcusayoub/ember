import type { DateStr } from "./dates";

/** Ember's four looks, coolest first. */
export const EMBER_STATES = ["sleepy", "warm", "glowing", "blazing"] as const;
export type EmberState = (typeof EMBER_STATES)[number];

/** The highest heat each state covers: 0 to 30 sleepy, 31 to 65 warm, 66 to 90 glowing, 91 to 100 blazing. */
export const EMBER_BANDS: Record<EmberState, { from: number; to: number }> = {
  sleepy: { from: 0, to: 30 },
  warm: { from: 31, to: 65 },
  glowing: { from: 66, to: 90 },
  blazing: { from: 91, to: 100 },
};

/** A heat as a whole number from 0 to 100; anything else (NaN included) is brought into range. */
export function clampHeat(heat: number): number {
  if (!Number.isFinite(heat)) return 0;
  return Math.min(100, Math.max(0, Math.round(heat)));
}

export function emberState(heat: number): EmberState {
  const h = clampHeat(heat);
  if (h <= EMBER_BANDS.sleepy.to) return "sleepy";
  if (h <= EMBER_BANDS.warm.to) return "warm";
  if (h <= EMBER_BANDS.glowing.to) return "glowing";
  return "blazing";
}

/** How many days before today feed the heat, and how much they count against today. */
export const EMBER_HISTORY_DAYS = 6;
const HISTORY_WEIGHT = 0.6;
const TODAY_WEIGHT = 0.4;

/**
 * Ember's heat from daily habit completion: 60% the average of the previous 6 days, 40% today.
 * `days` are the daily figures from habitConsistency: `pct` is done over due as a percentage, or null when nothing
 * was due. Only days with something due count. With fewer earlier days the average covers the ones there are;
 * with none, today alone sets the heat; with nothing due today, the earlier average alone; with neither, 0.
 */
export function emberHeat(days: ReadonlyArray<{ date: DateStr; pct: number | null }>, today: DateStr): number {
  const before = days
    .filter((d) => d.date < today)
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .slice(-EMBER_HISTORY_DAYS)
    .map((d) => d.pct)
    .filter((p): p is number => p !== null);
  const now = days.find((d) => d.date === today)?.pct ?? null;
  const history = before.length ? before.reduce((a, b) => a + b, 0) / before.length : null;
  if (history !== null && now !== null) return clampHeat(HISTORY_WEIGHT * history + TODAY_WEIGHT * now);
  if (history !== null) return clampHeat(history);
  if (now !== null) return clampHeat(now);
  return 0;
}

/**
 * Ember's heat on each of `dates`, as it stood at the end of that day: each day is scored by emberHeat with only the
 * days up to it. A date before `start` (the first tracked day) is null, since there was nothing to score yet.
 */
export function emberHeatsByDay(
  days: ReadonlyArray<{ date: DateStr; pct: number | null }>,
  dates: ReadonlyArray<DateStr>,
  start: DateStr | null,
): Array<{ date: DateStr; heat: number | null }> {
  return dates.map((date) => ({ date, heat: start && date < start ? null : emberHeat(days.filter((d) => d.date <= date), date) }));
}

/**
 * How much heat one more of today's daily habits would add, from today's done and due counts. Every daily habit
 * counts the same, so it is one number for all of them; 0 when nothing more is due.
 */
export function emberGainForOneMore(
  days: ReadonlyArray<{ date: DateStr; pct: number | null }>,
  today: DateStr,
  todayCounts: { done: number; due: number },
): number {
  const { done, due } = todayCounts;
  if (due === 0 || done >= due) return 0;
  const after = days.filter((d) => d.date !== today).concat({ date: today, pct: ((done + 1) / due) * 100 });
  return Math.max(0, emberHeat(after, today) - emberHeat(days, today));
}

/**
 * Ember is on fire when every habit due today is done, or the heat reaches 100. It is worked out from today's logs,
 * never stored, so it lasts until the day ends or a habit is unchecked.
 */
export function emberOnFire({ heat, due, left }: { heat: number; due: number; left: number }): boolean {
  return clampHeat(heat) >= 100 || (due > 0 && left === 0);
}
