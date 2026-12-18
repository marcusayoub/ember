import { describe, expect, it } from "vitest";
import { computeStreak, habitDayStatuses, type HabitVersionInput } from "@/domain/streaks";

const daily: HabitVersionInput = {
  effectiveFrom: "2026-11-30",
  kind: "yes_no",
  target: null,
  unit: null,
  frequency: "daily",
  timesPerWeek: null,
};

const log = (date: string, amount = 1) => ({ date, amount });

// 14 Dec 2026 is a Monday
describe("spec acceptance examples", () => {
  it("daily habit done Mon, Tue, Wed and it is Thu, not yet done: current 3, best 3", () => {
    const r = computeStreak({
      versions: [{ ...daily, effectiveFrom: "2026-12-14" }],
      pauses: [],
      logs: [log("2026-12-14"), log("2026-12-15"), log("2026-12-16")],
      today: "2026-12-17",
      weekStart: 1,
    });
    expect(r.current).toBe(3);
    expect(r.best).toBe(3);
    expect(r.unit).toBe("days");
  });

  it("same habit, Thu missed, it is Fri and not yet done: current 0, best 3", () => {
    const r = computeStreak({
      versions: [{ ...daily, effectiveFrom: "2026-12-14" }],
      pauses: [],
      logs: [log("2026-12-14"), log("2026-12-15"), log("2026-12-16")],
      today: "2026-12-18",
      weekStart: 1,
    });
    expect(r.current).toBe(0);
    expect(r.best).toBe(3);
  });

  it("4 times a week habit with 4, 5, 3 completions in three finished weeks: current 0, best 2", () => {
    const weekly: HabitVersionInput = { ...daily, frequency: "weekly", timesPerWeek: 4, effectiveFrom: "2026-11-23" };
    const logs = [
      // week of 23 Nov: 4
      "2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26",
      // week of 30 Nov: 5
      "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04",
      // week of 7 Dec: 3
      "2026-12-07", "2026-12-08", "2026-12-09",
    ].map((d) => log(d));
    const r = computeStreak({ versions: [weekly], pauses: [], logs, today: "2026-12-15", weekStart: 1 });
    expect(r.unit).toBe("weeks");
    expect(r.current).toBe(0);
    expect(r.best).toBe(2);
  });

  it("target 20 pages with logs of 12 and 8 on one day is complete", () => {
    const measured: HabitVersionInput = { ...daily, kind: "measured", target: 20, unit: "pages", effectiveFrom: "2026-12-18" };
    const r = computeStreak({ versions: [measured], pauses: [], logs: [log("2026-12-18", 12), log("2026-12-18", 8)], today: "2026-12-18", weekStart: 1 });
    expect(r.today.complete).toBe(true);
    expect(r.today.amount).toBe(20);
    expect(r.current).toBe(1);
  });

  it("target 20 pages with one log of 12 is not complete and shows 12 of 20", () => {
    const measured: HabitVersionInput = { ...daily, kind: "measured", target: 20, unit: "pages", effectiveFrom: "2026-12-18" };
    const r = computeStreak({ versions: [measured], pauses: [], logs: [log("2026-12-18", 12)], today: "2026-12-18", weekStart: 1 });
    expect(r.today.complete).toBe(false);
    expect(r.today.amount).toBe(12);
    expect(r.today.target).toBe(20);
    expect(r.current).toBe(0);
  });
});

describe("streak rules", () => {
  it("today in progress never breaks the streak, but completing today extends it", () => {
    const base = { versions: [daily], pauses: [], weekStart: 1, today: "2026-12-03" };
    const logs = [log("2026-11-30"), log("2026-12-01"), log("2026-12-02")];
    expect(computeStreak({ ...base, logs }).current).toBe(3);
    expect(computeStreak({ ...base, logs: [...logs, log("2026-12-03")] }).current).toBe(4);
  });

  it("partial amounts on a measured habit do not count", () => {
    const measured: HabitVersionInput = { ...daily, kind: "measured", target: 20, unit: "pages" };
    const r = computeStreak({
      versions: [measured],
      pauses: [],
      logs: [log("2026-11-30", 20), log("2026-12-01", 19), log("2026-12-02", 25)],
      today: "2026-12-03",
      weekStart: 1,
    });
    expect(r.current).toBe(1);
    expect(r.best).toBe(1);
  });

  it("counts at most one completion per day for a weekly habit", () => {
    const weekly: HabitVersionInput = { ...daily, frequency: "weekly", timesPerWeek: 3 };
    const logs = [log("2026-11-30"), log("2026-11-30"), log("2026-11-30"), log("2026-12-01")];
    const r = computeStreak({ versions: [weekly], pauses: [], logs, today: "2026-12-08", weekStart: 1 });
    expect(r.best).toBe(0);
    expect(r.week?.completions).toBe(0);
  });

  it("a completed current week counts straight away", () => {
    const weekly: HabitVersionInput = { ...daily, frequency: "weekly", timesPerWeek: 2 };
    const logs = [log("2026-11-30"), log("2026-12-02"), log("2026-12-07"), log("2026-12-08")];
    const r = computeStreak({ versions: [weekly], pauses: [], logs, today: "2026-12-09", weekStart: 1 });
    expect(r.current).toBe(2);
    expect(r.week).toEqual({ completions: 2, required: 2 });
  });

  it("respects a Sunday week start", () => {
    const weekly: HabitVersionInput = { ...daily, frequency: "weekly", timesPerWeek: 2, effectiveFrom: "2026-11-29" };
    // Sun 29 Nov and Sat 5 Dec are one week when weeks start on Sunday, two weeks when they start on Monday
    const logs = [log("2026-11-29"), log("2026-12-05")];
    expect(computeStreak({ versions: [weekly], pauses: [], logs, today: "2026-12-08", weekStart: 7 }).best).toBe(1);
    expect(computeStreak({ versions: [weekly], pauses: [], logs, today: "2026-12-08", weekStart: 1 }).best).toBe(0);
  });

  it("paused days neither extend nor break a daily streak", () => {
    const r = computeStreak({
      versions: [daily],
      pauses: [{ startDate: "2026-12-02", endDate: "2026-12-04" }],
      logs: [log("2026-11-30"), log("2026-12-01"), log("2026-12-05")],
      today: "2026-12-06",
      weekStart: 1,
    });
    expect(r.current).toBe(3);
    expect(r.best).toBe(3);
  });

  it("an open ended pause covers today and marks it not due", () => {
    const r = computeStreak({
      versions: [daily],
      pauses: [{ startDate: "2026-12-05", endDate: null }],
      logs: [log("2026-12-03"), log("2026-12-04")],
      today: "2026-12-08",
      weekStart: 1,
    });
    expect(r.current).toBe(2);
    expect(r.today.paused).toBe(true);
    expect(r.today.due).toBe(false);
  });

  it("a fully paused week is neutral for a weekly habit, a partly paused week needs fewer", () => {
    const weekly: HabitVersionInput = { ...daily, frequency: "weekly", timesPerWeek: 4 };
    const logs = [
      "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03",
      // week of 7 Dec fully paused
      // week of 14 Dec: paused Tue to Sun, so only Mon is available, one completion needed
      "2026-12-14",
    ].map((d) => log(d));
    const r = computeStreak({
      versions: [weekly],
      pauses: [{ startDate: "2026-12-07", endDate: "2026-12-13" }, { startDate: "2026-12-15", endDate: "2026-12-20" }],
      logs,
      today: "2026-12-22",
      weekStart: 1,
    });
    expect(r.current).toBe(2);
    expect(r.best).toBe(2);
  });

  it("a version change judges earlier days by the old version and restarts the current streak", () => {
    const v1: HabitVersionInput = { ...daily, kind: "measured", target: 10, unit: "pages" };
    const v2: HabitVersionInput = { ...v1, target: 20, effectiveFrom: "2026-12-04" };
    const logs = [
      log("2026-11-30", 10), log("2026-12-01", 12), log("2026-12-02", 15), log("2026-12-03", 10),
      log("2026-12-04", 20), log("2026-12-05", 21),
    ];
    const r = computeStreak({ versions: [v1, v2], pauses: [], logs, today: "2026-12-06", weekStart: 1 });
    expect(r.current).toBe(2);
    expect(r.best).toBe(4);
    expect(r.bestDays).toBe(4);
  });

  it("keeps best days and best weeks separately across a frequency change", () => {
    const v1 = daily;
    const v2: HabitVersionInput = { ...daily, frequency: "weekly", timesPerWeek: 1, effectiveFrom: "2026-12-07" };
    const logs = ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-08", "2026-12-15"].map((d) => log(d));
    const r = computeStreak({ versions: [v1, v2], pauses: [], logs, today: "2026-12-16", weekStart: 1 });
    expect(r.unit).toBe("weeks");
    expect(r.bestDays).toBe(5);
    expect(r.bestWeeks).toBe(2);
    expect(r.current).toBe(2);
    expect(r.best).toBe(2);
  });

  it("ignores logs after today and before the habit existed", () => {
    const r = computeStreak({
      versions: [daily],
      pauses: [],
      logs: [log("2026-11-20"), log("2026-11-30"), log("2026-12-09")],
      today: "2026-12-01",
      weekStart: 1,
    });
    expect(r.current).toBe(1);
    expect(r.best).toBe(1);
  });

  it("reports nothing for a habit whose first version starts in the future", () => {
    const r = computeStreak({ versions: [{ ...daily, effectiveFrom: "2026-12-20" }], pauses: [], logs: [], today: "2026-12-18", weekStart: 1 });
    expect(r.current).toBe(0);
    expect(r.today.due).toBe(false);
  });
});

describe("day statuses for habit links", () => {
  it("lists finished, unpaused days as done or not done", () => {
    const statuses = habitDayStatuses({
      versions: [{ ...daily, effectiveFrom: "2026-12-01" }],
      pauses: [{ startDate: "2026-12-03", endDate: "2026-12-03" }],
      logs: [log("2026-12-01"), log("2026-12-04")],
      today: "2026-12-05",
    });
    expect(statuses).toEqual([
      { date: "2026-12-01", done: true },
      { date: "2026-12-02", done: false },
      { date: "2026-12-04", done: true },
    ]);
  });
});
