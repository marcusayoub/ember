import { describe, expect, it } from "vitest";
import { mapWhoopDays, type WhoopCycle, type WhoopRecovery, type WhoopSleep } from "@/domain/whoop";

const sleep = (over: Partial<WhoopSleep>): WhoopSleep => ({
  id: "s1",
  start: "2026-12-17T23:00:00.000Z",
  end: "2026-12-18T06:30:00.000Z",
  timezone_offset: "+00:00",
  nap: false,
  score_state: "SCORED",
  score: {
    stage_summary: { total_light_sleep_time_milli: 3 * 3600_000, total_slow_wave_sleep_time_milli: 1.5 * 3600_000, total_rem_sleep_time_milli: 2 * 3600_000 },
    sleep_performance_percentage: 88,
  },
  ...over,
});

describe("mapWhoopDays", () => {
  it("puts sleep, HRV and resting heart rate on the local date the main sleep ended", () => {
    const rec: WhoopRecovery = { cycle_id: 1, sleep_id: "s1", score_state: "SCORED", score: { hrv_rmssd_milli: 61.4, resting_heart_rate: 52 } };
    const days = mapWhoopDays({ sleeps: [sleep({})], recoveries: [rec], cycles: [] });
    expect(days).toEqual([
      expect.objectContaining({ date: "2026-12-18", sleepMinutes: 390, sleepPerformance: 88, hrvMs: 61.4, restingHr: 52, scoreState: "scored" }),
    ]);
  });

  it("uses the sleep's own offset to find the local date", () => {
    // Ends 01:30 UTC on the 18th, which is 20:30 on the 17th at UTC minus 5.
    const s = sleep({ start: "2026-12-17T18:00:00.000Z", end: "2026-12-18T01:30:00.000Z", timezone_offset: "-05:00" });
    expect(mapWhoopDays({ sleeps: [s], recoveries: [], cycles: [] })[0]?.date).toBe("2026-12-17");
  });

  it("excludes naps from the main sleep value", () => {
    const nap = sleep({ id: "n1", start: "2026-12-18T13:00:00.000Z", end: "2026-12-18T13:40:00.000Z", nap: true });
    const days = mapWhoopDays({ sleeps: [sleep({}), nap], recoveries: [], cycles: [] });
    expect(days).toHaveLength(1);
    expect(days[0]?.sleepMinutes).toBe(390);
  });

  it("puts strain on the local date the cycle started", () => {
    const c: WhoopCycle = { id: 9, start: "2026-12-18T06:30:00.000Z", end: null, timezone_offset: "+00:00", score_state: "SCORED", score: { strain: 12.34 } };
    expect(mapWhoopDays({ sleeps: [], recoveries: [], cycles: [c] })).toEqual([expect.objectContaining({ date: "2026-12-18", strain: 12.34, scoreState: "scored" })]);
  });

  it("keeps unscored records out of the values and marks the day not scored", () => {
    const s = sleep({ score_state: "PENDING_SCORE", score: undefined });
    const days = mapWhoopDays({ sleeps: [s], recoveries: [], cycles: [] });
    expect(days[0]).toMatchObject({ date: "2026-12-18", sleepMinutes: null, scoreState: "pending" });
  });
});
