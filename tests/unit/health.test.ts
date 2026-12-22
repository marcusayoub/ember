import { describe, expect, it } from "vitest";
import { addDays } from "@/domain/dates";
import { type HealthDayRow, healthToday } from "@/domain/health";

const TODAY = "2026-12-21";
const row = (date: string, v: Partial<HealthDayRow> = {}): HealthDayRow => ({ date, sleepMinutes: 450, sleepPerformance: 80, hrvMs: 70, restingHr: 50, strain: 10, ...v });
/** The 30 days before a date, all with the same values. */
const month = (before: string, v: Partial<HealthDayRow> = {}) => Array.from({ length: 30 }, (_, i) => row(addDays(before, -(i + 1)), v));

describe("health today", () => {
  it("shows today with the 7 days ending today, leaving missing days empty rather than 0", () => {
    const rows = [row(TODAY, { sleepPerformance: 91 }), row(addDays(TODAY, -2), { sleepPerformance: 60 }), row(addDays(TODAY, -6), { sleepPerformance: 75 })];
    const v = healthToday(rows, TODAY);
    expect(v.isToday).toBe(true);
    expect(v.sleepPerformance).toBe(91);
    expect(v.trend.map((p) => p.date)).toEqual(Array.from({ length: 7 }, (_, i) => addDays(TODAY, i - 6)));
    expect(v.trend.map((p) => p.value)).toEqual([75, null, null, null, 60, null, 91]);
  });

  it("falls back to yesterday when today has no sleep yet, and the trend still ends today", () => {
    const rows = [row(TODAY, { sleepMinutes: null, sleepPerformance: null, strain: 3 }), row(addDays(TODAY, -1), { sleepPerformance: 70 })];
    const v = healthToday(rows, TODAY);
    expect(v.isToday).toBe(false);
    expect(v.date).toBe(addDays(TODAY, -1));
    expect(v.sleepPerformance).toBe(70);
    expect(v.trend.at(-1)).toEqual({ date: TODAY, value: null });
  });

  it("stays on today, empty, when neither today nor yesterday has data", () => {
    const v = healthToday([row(addDays(TODAY, -3))], TODAY);
    expect(v.isToday).toBe(true);
    expect(v.sleepPerformance).toBeNull();
    expect(v.compare.hrv).toBeNull();
  });

  it("compares with the 30 days before the day shown, not counting it", () => {
    const rows = [row(TODAY, { hrvMs: 80, restingHr: 47, strain: 12.34 }), ...month(TODAY, { hrvMs: 70, restingHr: 50, strain: 10 }), row(addDays(TODAY, -31), { hrvMs: 500 })];
    const v = healthToday(rows, TODAY);
    expect(v.averages).toEqual({ hrv: 70, restingHr: 50, strain: 10 });
    expect(v.compare.hrv).toEqual({ diff: 10, better: true });
    // Lower resting heart rate is better.
    expect(v.compare.restingHr).toEqual({ diff: -3, better: true });
    // Strain is neither better nor worse, and keeps one decimal.
    expect(v.compare.strain).toEqual({ diff: 2.3, better: null });
  });

  it("calls a higher resting heart rate and a lower HRV worse", () => {
    const v = healthToday([row(TODAY, { hrvMs: 60, restingHr: 55 }), ...month(TODAY)], TODAY);
    expect(v.compare.hrv).toEqual({ diff: -10, better: false });
    expect(v.compare.restingHr).toEqual({ diff: 5, better: false });
  });

  it("has no comparison without an average", () => {
    const v = healthToday([row(TODAY)], TODAY);
    expect(v.averages.hrv).toBeNull();
    expect(v.compare.hrv).toBeNull();
  });
});
