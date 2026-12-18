import { describe, expect, it } from "vitest";
import { estimatedOneRepMax, filterRange, heatmap, radarTotals, strengthSeries } from "@/domain/training";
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

describe("consistency heatmap", () => {
  it("covers 52 weeks ending with the current week and counts working sets per day", () => {
    const h = heatmap(
      [
        { date: "2026-12-18", isWarmup: false },
        { date: "2026-12-18", isWarmup: false },
        { date: "2026-12-18", isWarmup: true },
      ],
      "2026-12-18",
      1,
    );
    expect(h.weeks).toHaveLength(52);
    expect(h.weeks[51]?.[0]?.date).toBe("2026-12-14");
    expect(h.weeks[51]?.[4]).toEqual({ date: "2026-12-18", sets: 2, future: false });
    expect(h.weeks[51]?.[6]?.future).toBe(true);
    expect(h.max).toBe(2);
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
