import { describe, expect, it } from "vitest";
import { consistency, estimatedOneRepMax, filterRange, radarTotals, strengthSeries } from "@/domain/training";
import { displayWeight, kgToLb, lbToKg, toKg } from "@/domain/units";

describe("one rep max", () => {
  it("uses weight x (1 + reps / 30)", () => {
    expect(estimatedOneRepMax(100, 5)).toBeCloseTo(116.667, 3);
    expect(estimatedOneRepMax(100, 12)).toBeCloseTo(140, 6);
  });

  it("treats a single rep as the weight itself", () => {
    expect(estimatedOneRepMax(140, 1)).toBe(140);
  });
});

describe("strength line", () => {
  const set = (over: Partial<Parameters<typeof strengthSeries>[0][number]>) => ({
    workoutId: 1,
    date: "2026-12-01",
    reps: 5,
    weightKg: 100,
    isWarmup: false,
    ...over,
  });

  it("takes the best estimate per session from working sets of 1 to 12 reps", () => {
    const series = strengthSeries(
      [
        set({ reps: 5, weightKg: 100 }),
        set({ reps: 3, weightKg: 110 }), // 121
        set({ reps: 1, weightKg: 150, isWarmup: true }), // warm up ignored
        set({ reps: 15, weightKg: 100 }), // too many reps
        set({ workoutId: 2, date: "2026-12-04", reps: 1, weightKg: 125 }),
      ],
      false,
    );
    expect(series.kind).toBe("e1rm");
    expect(series.points).toEqual([
      { date: "2026-12-01", workoutId: 1, value: 121 },
      { date: "2026-12-04", workoutId: 2, value: 125 },
    ]);
  });

  it("plots best reps for a bodyweight lift with no added weight", () => {
    const series = strengthSeries(
      [set({ reps: 8, weightKg: 0 }), set({ reps: 12, weightKg: 0 }), set({ workoutId: 2, date: "2026-12-03", reps: 15, weightKg: 0 })],
      true,
    );
    expect(series.kind).toBe("reps");
    expect(series.points.map((p) => p.value)).toEqual([12, 15]);
  });

  it("plots estimated max from weighted sets once a bodyweight lift has added weight", () => {
    const series = strengthSeries([set({ reps: 10, weightKg: 0 }), set({ workoutId: 2, date: "2026-12-03", reps: 5, weightKg: 20 })], true);
    expect(series.kind).toBe("e1rm");
    expect(series.points).toHaveLength(1);
  });

  it("filters ranges of 3 months, 1 year and all time", () => {
    const points = [
      { date: "2025-06-01", workoutId: 1, value: 1 },
      { date: "2026-03-01", workoutId: 2, value: 2 },
      { date: "2026-11-01", workoutId: 3, value: 3 },
    ];
    expect(filterRange(points, "3m", "2026-12-18").map((p) => p.value)).toEqual([3]);
    expect(filterRange(points, "1y", "2026-12-18").map((p) => p.value)).toEqual([2, 3]);
    expect(filterRange(points, "all", "2026-12-18").map((p) => p.value)).toEqual([1, 2, 3]);
  });
});

describe("balance radar", () => {
  it("totals working sets per muscle group for the last 28 days and the 28 before", () => {
    const r = radarTotals(
      [
        { date: "2026-12-18", muscleGroup: "Chest", isWarmup: false },
        { date: "2026-11-21", muscleGroup: "Chest", isWarmup: false }, // day 28 of current window
        { date: "2026-11-20", muscleGroup: "Chest", isWarmup: false }, // previous window
        { date: "2026-12-10", muscleGroup: "Legs", isWarmup: true }, // warm up
        { date: "2026-10-24", muscleGroup: "Back", isWarmup: false }, // previous window, first day
        { date: "2026-10-23", muscleGroup: "Back", isWarmup: false }, // outside both
      ],
      "2026-12-18",
    );
    expect(r.current).toEqual({ Chest: 2, Back: 0, Shoulders: 0, Arms: 0, Legs: 0, Core: 0 });
    expect(r.previous).toEqual({ Chest: 1, Back: 1, Shoulders: 0, Arms: 0, Legs: 0, Core: 0 });
  });
});

describe("week view", () => {
  // The user's split, saved on Sunday 20 Dec 2026. Weeks start on Monday.
  const split = [
    { name: "Back + Biceps", days: [1], from: "2026-12-20" },
    { name: "Kettlebells", days: [2, 4], from: "2026-12-20" },
    { name: "Chest + Triceps", days: [3], from: "2026-12-20" },
    { name: "Legs", days: [5], from: "2026-12-20" },
  ];

  it("starts on the day the split was saved, not a year back", () => {
    const c = consistency({ trainedDays: [], planned: split, today: "2026-12-20", weekStart: 1 });
    expect(c.start).toBe("2026-12-20");
    expect(c.thisWeek.start).toBe("2026-12-14");
    expect(c.thisWeek.days.map((d) => d.state)).toEqual(["before", "before", "before", "before", "before", "before", "rest"]);
    expect(c.thisWeek.days[6]?.today).toBe(true);
    expect(c.thisWeek.planned).toBe(0);
    expect(c.past).toEqual([]);
    expect(c.plannedSoFar).toBe(0);
  });

  it("shows each day's plan and state through the week, and counts today only once trained", () => {
    // Wednesday 23 Dec: Monday done, Tuesday missed, Wednesday not done yet.
    const c = consistency({ trainedDays: ["2026-12-21", "2027-01-02"], planned: split, today: "2026-12-23", weekStart: 1 });
    expect(c.thisWeek.days.map((d) => d.state)).toEqual(["done", "missed", "due", "planned", "planned", "rest", "rest"]);
    expect(c.thisWeek.days.map((d) => d.plan)).toEqual([["Back + Biceps"], ["Kettlebells"], ["Chest + Triceps"], ["Kettlebells"], ["Legs"], [], []]);
    expect(c.thisWeek).toMatchObject({ planned: 5, trained: 1, done: 1 });
    expect(c).toMatchObject({ plannedDone: 1, plannedSoFar: 2, fullWeeks: 0, trainedDays: 1 });
    // The week the split was saved in had nothing planned or trained, so history starts with this week.
    expect(c.past).toEqual([]);
  });

  it("lets a workout on a rest day make up a missed day in the same week", () => {
    // Wednesday missed, Saturday trained instead, and an extra Sunday does not push past the plan.
    const trainedDays = ["2026-12-21", "2026-12-22", "2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27"];
    const c = consistency({ trainedDays, planned: split, today: "2026-12-27", weekStart: 1 });
    expect(c.thisWeek.days[2]?.state).toBe("missed");
    expect(c.thisWeek.days[5]?.state).toBe("done");
    expect(c.thisWeek).toMatchObject({ planned: 5, trained: 6, done: 5 });
    expect(c).toMatchObject({ plannedDone: 5, plannedSoFar: 5, fullWeeks: 1 });
    // A week later the history starts with that week, not the empty one before it.
    const next = consistency({ trainedDays, planned: split, today: "2027-01-03", weekStart: 1 });
    expect(next.past.map((w) => w.start)).toEqual(["2026-12-21"]);
  });

  it("counts full weeks in a row back from the latest, and an unfinished week never breaks the run", () => {
    // Legs every Friday: 4 Dec trained, 11 Dec missed, 18 and 25 Dec trained, 1 Jan still to come.
    const plan = [{ name: "Legs", days: [5], from: "2026-11-30" }];
    const c = consistency({ trainedDays: ["2026-12-04", "2026-12-18", "2026-12-25"], planned: plan, today: "2026-12-29", weekStart: 1 });
    expect(c.past.map((w) => w.start)).toEqual(["2026-12-21", "2026-12-14", "2026-12-07", "2026-11-30"]);
    expect(c.past[2]?.days[4]).toMatchObject({ date: "2026-12-11", state: "missed" });
    expect(c.thisWeek.days[4]).toMatchObject({ date: "2027-01-01", state: "planned" });
    expect(c).toMatchObject({ fullWeeks: 2, plannedDone: 3, plannedSoFar: 4, trainedDays: 3 });
  });

  it("starts on the day the user started using the app when given, leaving older workouts out", () => {
    const c = consistency({ trainedDays: ["2026-12-01", "2026-12-21"], planned: split, today: "2026-12-23", weekStart: 1, start: "2026-12-20" });
    expect(c.start).toBe("2026-12-20");
    expect(c.trainedDays).toBe(1);
    expect(c.past).toEqual([]);
  });

  it("never turns days before a saved workout existed into misses", () => {
    const c = consistency({ trainedDays: ["2026-12-14"], planned: [{ name: "Legs", days: [5], from: "2026-12-21" }], today: "2026-12-23", weekStart: 1 });
    expect(c.start).toBe("2026-12-14");
    expect(c.past[0]?.days[4]).toMatchObject({ date: "2026-12-18", plan: [], state: "rest" });
    expect(c.past[0]).toMatchObject({ planned: 0, trained: 1, done: 1 });
  });

  it("follows the week start setting and keeps at most a year of past weeks", () => {
    const c = consistency({ trainedDays: ["2024-01-03"], planned: [], today: "2026-12-20", weekStart: 7 });
    expect(c.thisWeek.start).toBe("2026-12-20");
    expect(c.thisWeek.days[0]?.today).toBe(true);
    expect(c.past).toHaveLength(52);
    expect(c.past[0]?.start).toBe("2026-12-13");
    expect(c.trainedDays).toBe(1);
  });
});

describe("units", () => {
  it("stores kilograms and converts for display", () => {
    expect(lbToKg(185)).toBeCloseTo(83.9146, 3);
    expect(kgToLb(100)).toBeCloseTo(220.462, 2);
    expect(displayWeight(toKg(185, "lb"), "lb")).toBe("185");
    expect(displayWeight(82.5, "kg")).toBe("82.5");
    expect(displayWeight(80, "kg")).toBe("80");
  });
});
