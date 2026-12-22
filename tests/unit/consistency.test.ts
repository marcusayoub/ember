import { describe, expect, it } from "vitest";
import { habitConsistency, type ConsistencyHabitInput } from "@/domain/consistency";
import { localDate } from "@/domain/dates";
import type { HabitVersionInput } from "@/domain/streaks";

const daily: HabitVersionInput = { effectiveFrom: "2026-11-01", kind: "yes_no", target: null, unit: null, frequency: "daily", timesPerWeek: null };
const measured = (effectiveFrom: string, target: number): HabitVersionInput => ({ effectiveFrom, kind: "measured", target, unit: "pages", frequency: "daily", timesPerWeek: null });
const habit = (id: number, over: Partial<ConsistencyHabitInput> = {}): ConsistencyHabitInput => ({ id, name: `Habit ${id}`, versions: [daily], pauses: [], logs: [], ...over });
const log = (date: string, amount = 1) => ({ date, amount });

// 20 Dec 2026 is a Sunday; with range 7 the days are 14 to 20 Dec.
const today = "2026-12-20";
const run = (habits: ConsistencyHabitInput[], range: 7 | 30 | 90 = 7) => habitConsistency(habits, { today, range, weekStart: 1 });
const day = (r: ReturnType<typeof run>, date: string) => r.days.find((d) => d.date === date)!;
/** A log on each of the 7 days of the range. */
const eachLog = () => ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"].map((d) => log(d));

describe("habit consistency", () => {
  it("uses the habits due that day as the denominator", () => {
    const r = run([habit(1, { logs: [log("2026-12-18")] }), habit(2), habit(3, { versions: [{ ...daily, effectiveFrom: "2026-12-18" }] })]);
    expect(day(r, "2026-12-17")).toMatchObject({ done: 0, due: 2 });
    expect(day(r, "2026-12-18")).toMatchObject({ done: 1, due: 3 });
    expect(day(r, "2026-12-18").pct).toBeCloseTo(100 / 3);
    expect(r.rows[2]!.cells.slice(0, 4)).toEqual(["not_due", "not_due", "not_due", "not_due"]);
  });

  it("leaves paused days out of both the top and the bottom", () => {
    const r = run([habit(1, { pauses: [{ startDate: "2026-12-16", endDate: "2026-12-17" }] }), habit(2, { logs: [log("2026-12-16"), log("2026-12-17")] })]);
    expect(day(r, "2026-12-16")).toMatchObject({ done: 1, due: 1, pct: 100 });
    expect(day(r, "2026-12-15")).toMatchObject({ done: 0, due: 2, pct: 0 });
    // Paused days show as paused, not as a miss and not as blank.
    expect(r.rows[0]!.cells).toEqual(["missed", "missed", "paused", "paused", "missed", "missed", "missed"]);
    expect(r.rows[0]!.pct).toBe(0);
    expect(r.rows[1]!.pct).toBeCloseTo((2 / 7) * 100);
  });

  it("uses the version in effect on each date when the target changes partway", () => {
    const h = habit(1, { versions: [measured("2026-11-01", 10), measured("2026-12-17", 20)], logs: [log("2026-12-15", 15), log("2026-12-18", 15), log("2026-12-19", 25)] });
    const r = run([h]);
    expect(r.rows[0]!.cells).toEqual(["missed", "done", "missed", "missed", "missed", "done", "missed"]);
  });

  it("counts a measured habit under target as not done", () => {
    const r = run([habit(1, { versions: [measured("2026-11-01", 10)], logs: [log("2026-12-19", 4), log("2026-12-19", 5)] })]);
    expect(day(r, "2026-12-19")).toMatchObject({ done: 0, due: 1, pct: 0 });
    expect(r.rows[0]!.cells[5]).toBe("missed");
  });

  it("scores a due day with no logs as 0, and a day with nothing due as a gap", () => {
    const r = run([habit(1, { versions: [{ ...daily, effectiveFrom: "2026-12-16" }] })]);
    expect(day(r, "2026-12-15").pct).toBeNull();
    expect(day(r, "2026-12-16").pct).toBe(0);
    expect(r.today).toEqual({ done: 0, due: 1 });
    expect(r.average).toBe(0);
  });

  it("counts a log made just after midnight local time on the new local day, not the UTC day", () => {
    const now = new Date("2026-12-19T13:05:00Z"); // 00:05 on 20 Dec in Sydney, still 19 Dec in UTC
    const tz = "Australia/Sydney";
    expect(localDate(now, tz)).toBe("2026-12-20");
    expect(now.toISOString().slice(0, 10)).toBe("2026-12-19");
    const r = habitConsistency([habit(1, { logs: [log(localDate(now, tz))] })], { today: localDate(now, tz), range: 7, weekStart: 1 });
    expect(r.today).toEqual({ done: 1, due: 1 });
    expect(day(r, "2026-12-19")).toMatchObject({ done: 0, due: 1 });
    expect(r.rows[0]!.cells[6]).toBe("done");
  });

  it("averages the last 7 days for the rolling line, reaching back before the range", () => {
    const r = run([habit(1, { logs: [log("2026-12-08"), log("2026-12-14")] })]);
    // Window for 14 Dec is 8 to 14 Dec: 2 of 7 days done.
    expect(day(r, "2026-12-14").rolling).toBeCloseTo((2 / 7) * 100);
    expect(day(r, "2026-12-20").rolling).toBeCloseTo((1 / 7) * 100);
    expect(r.days).toHaveLength(7);
  });

  it("keeps weekly habits out of the daily line and counts their weeks met", () => {
    const weekly: HabitVersionInput = { ...daily, effectiveFrom: "2026-12-07", frequency: "weekly", timesPerWeek: 2 };
    // Week of 7 Dec met twice. Week of 14 Dec has one so far and ends today, so it is still in progress.
    const r = run([habit(1, { versions: [weekly], logs: [log("2026-12-08"), log("2026-12-10"), log("2026-12-15")] }), habit(2)], 30);
    expect(day(r, "2026-12-15")).toMatchObject({ done: 0, due: 1 });
    expect(r.rows[0]!.cells.filter((c) => c === "missed")).toHaveLength(0);
    expect(r.rows[0]!.cells.filter((c) => c === "done")).toHaveLength(3);
    // The week in progress is not a miss yet, so only the met week counts.
    expect(r.rows[0]!.pct).toBe(100);
  });

  it("starts on the day the user started, never earlier, and the rolling line stays inside it", () => {
    const h = habit(1, { logs: [log("2026-12-08"), log("2026-12-19"), log("2026-12-20")] });
    const r = habitConsistency([h], { today, range: 30, weekStart: 1, start: "2026-12-18" });
    expect(r.start).toBe("2026-12-18");
    expect(r.days.map((d) => d.date)).toEqual(["2026-12-18", "2026-12-19", "2026-12-20"]);
    expect(r.rows[0]!.cells).toEqual(["missed", "done", "done"]);
    expect(r.days[0]!.rolling).toBe(0);
    expect(r.days[2]!.rolling).toBeCloseTo(200 / 3);
    expect(r.rows[0]!.pct).toBeCloseTo(200 / 3);
  });

  it("shows only today on the first day, whatever the range", () => {
    const r = habitConsistency([habit(1)], { today, range: 90, weekStart: 1, start: today });
    expect(r.days.map((d) => d.date)).toEqual([today]);
    expect(r.today).toEqual({ done: 0, due: 1 });
  });

  it("compares the average with the same number of days just before", () => {
    // Range 7 is 14 to 20 Dec; the days before are 7 to 13 Dec. Done 2 of 7 before, 4 of 7 now.
    const logs = ["2026-12-08", "2026-12-10", "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17"].map((d) => log(d));
    const r = run([habit(1, { logs })]);
    expect(r.average).toBeCloseTo((4 / 7) * 100);
    expect(r.previousAverage).toBeCloseTo((2 / 7) * 100);
    // Days before with nothing due are skipped, as in the average.
    const later = run([habit(1, { versions: [{ ...daily, effectiveFrom: "2026-12-12" }], logs: [log("2026-12-12")] })]);
    expect(later.previousAverage).toBeCloseTo(50);
  });

  it("has no comparison when the days before reach back past the start", () => {
    const h = habit(1, { logs: [log("2026-12-15")] });
    expect(habitConsistency([h], { today, range: 7, weekStart: 1, start: "2026-12-08" }).previousAverage).toBeNull();
    expect(habitConsistency([h], { today, range: 7, weekStart: 1, start: "2026-12-07" }).previousAverage).toBe(0);
    // Cut by the start, the range is 5 days and so is the period before it, which falls before the start.
    const short = habitConsistency([h], { today, range: 30, weekStart: 1, start: "2026-12-16" });
    expect(short.days).toHaveLength(5);
    expect(short.previousAverage).toBeNull();
  });

  it("names the strongest and weakest habit, breaking ties by more done and more missed, and neither when all are level", () => {
    const r = run([
      habit(1, { logs: [log("2026-12-14"), log("2026-12-15")] }),
      habit(2, { logs: ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"].map((d) => log(d)) }),
      habit(3),
      habit(4, { versions: [{ ...daily, effectiveFrom: "2026-12-30" }] }),
    ]);
    expect(r.strongest?.id).toBe(2);
    expect(r.weakest?.id).toBe(3);
    expect(r.rows[3]!.pct).toBeNull();

    // Both at 100%: the one done on more days is strongest.
    const tie = run([habit(1, { versions: [{ ...daily, effectiveFrom: "2026-12-19" }], logs: [log("2026-12-19"), log("2026-12-20")] }), habit(2, { logs: eachLog() })]);
    expect(tie.strongest).toBeNull();
    expect(tie.weakest).toBeNull();
    // One a little ahead of the other: more done wins the tie for strongest.
    const ahead = run([habit(1, { versions: [{ ...daily, effectiveFrom: "2026-12-19" }], logs: [log("2026-12-19"), log("2026-12-20")] }), habit(2, { logs: eachLog() }), habit(3)]);
    expect(ahead.strongest?.id).toBe(2);

    // Both at 0%: the one missed on more days needs most work.
    const low = run([habit(1, { versions: [{ ...daily, effectiveFrom: "2026-12-19" }] }), habit(2), habit(3, { logs: eachLog() })]);
    expect(low.strongest?.id).toBe(3);
    expect(low.weakest?.id).toBe(2);
    expect(run([]).strongest).toBeNull();
  });

  it("keeps each habit's group on its row", () => {
    const r = run([habit(1, { groupId: 4 }), habit(2)]);
    expect(r.rows.map((x) => x.groupId)).toEqual([4, null]);
  });

  it("ignores logs dated after today", () => {
    const r = run([habit(1, { logs: [log("2026-12-21")] })]);
    expect(r.today).toEqual({ done: 0, due: 1 });
  });
});
