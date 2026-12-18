import { describe, expect, it } from "vitest";
import { addDays } from "@/domain/dates";
import { habitLinks } from "@/domain/habitLinks";
import { pickDailyItem } from "@/domain/resurfacing";
import { findFreeSlots, firstSlot } from "@/domain/freeSlots";

describe("habit links", () => {
  const start = "2026-10-01";
  const whoopDays = Array.from({ length: 40 }, (_, i) => {
    const date = addDays(start, i);
    return { date, sleepMinutes: 420 + (i % 3), hrvMs: 50 + (i % 5), restingHr: 55, strain: 10 + (i % 4) };
  });

  it("matches sleep to the night after and strain to the same day, with day counts", () => {
    // Done on even days. The night after an even day gets +40 minutes of sleep.
    const statuses = Array.from({ length: 30 }, (_, i) => ({ date: addDays(start, i), done: i % 2 === 0 }));
    const whoop = whoopDays.map((w, i) => ({ ...w, sleepMinutes: (i - 1) % 2 === 0 ? 460 : 420 }));
    const links = habitLinks([{ habitId: 1, habitName: "Reading", statuses }], whoop);
    const sleep = links.find((l) => l.metric === "sleep");
    expect(sleep).toBeDefined();
    expect(sleep?.doneAverage).toBe(460);
    expect(sleep?.notDoneAverage).toBe(420);
    expect(sleep?.difference).toBe(40);
    expect(sleep?.doneDays).toBe(15);
    expect(sleep?.notDoneDays).toBe(15);
    expect(links[0]?.metric).toBe("sleep");
  });

  it("needs at least 10 days in each group", () => {
    const statuses = Array.from({ length: 30 }, (_, i) => ({ date: addDays(start, i), done: i < 21 }));
    // 21 done, 9 not done
    expect(habitLinks([{ habitId: 1, habitName: "Reading", statuses }], whoopDays)).toEqual([]);
    const ten = Array.from({ length: 30 }, (_, i) => ({ date: addDays(start, i), done: i < 20 }));
    expect(habitLinks([{ habitId: 1, habitName: "Reading", statuses: ten }], whoopDays).length).toBeGreaterThan(0);
  });

  it("only counts days where the metric was scored", () => {
    const statuses = Array.from({ length: 30 }, (_, i) => ({ date: addDays(start, i), done: i % 2 === 0 }));
    const sparse = whoopDays.map((w, i) => ({ ...w, strain: i < 12 ? null : w.strain }));
    const strain = habitLinks([{ habitId: 1, habitName: "Reading", statuses }], sparse).find((l) => l.metric === "strain");
    // 9 scored days in each group, so no strain link is shown
    expect(strain).toBeUndefined();
  });

  it("sorts by the size of the difference relative to each metric's normal variation", () => {
    const statuses = Array.from({ length: 30 }, (_, i) => ({ date: addDays(start, i), done: i % 2 === 0 }));
    const whoop = whoopDays.map((w, i) => ({
      ...w,
      strain: i % 2 === 0 ? 14 : 8, // large, same day
      sleepMinutes: 420 + ((i - 1) % 2 === 0 ? 5 : 0) + (i % 7) * 3, // small, noisy
    }));
    const links = habitLinks([{ habitId: 1, habitName: "Reading", statuses }], whoop);
    expect(links[0]?.metric).toBe("strain");
  });
});

describe("daily resurfaced item", () => {
  const items = [
    { id: 1, lastResurfacedOn: null, resurfacingWeight: 1 },
    { id: 2, lastResurfacedOn: null, resurfacingWeight: 1 },
    { id: 3, lastResurfacedOn: "2026-12-01", resurfacingWeight: 1 },
    { id: 4, lastResurfacedOn: "2026-10-01", resurfacingWeight: 1 },
  ];

  it("is stable for a whole day", () => {
    const a = pickDailyItem(items, "2026-12-18");
    expect(pickDailyItem(items, "2026-12-18")).toBe(a);
  });

  it("keeps the item already shown today", () => {
    const shown = items.map((i) => (i.id === 4 ? { ...i, lastResurfacedOn: "2026-12-18" } : i));
    expect(pickDailyItem(shown, "2026-12-18")).toBe(4);
  });

  it("favours items never shown and skips items shown in the last 30 days", () => {
    for (const day of ["2026-12-18", "2026-12-19", "2026-12-20", "2026-12-21"]) {
      expect([1, 2]).toContain(pickDailyItem(items, day));
    }
    const allShown = items.map((i) => ({ ...i, lastResurfacedOn: i.lastResurfacedOn ?? "2026-12-10" }));
    expect(pickDailyItem(allShown, "2026-12-18")).toBe(4);
  });

  it("returns null when everything was shown recently", () => {
    expect(pickDailyItem([{ id: 1, lastResurfacedOn: "2026-12-17", resurfacingWeight: 1 }], "2026-12-18")).toBeNull();
  });
});

describe("free slots", () => {
  const tz = "Europe/London";
  const at = (iso: string) => new Date(iso);

  it("finds gaps between 08:00 and 22:00 with a 10 minute buffer around events", () => {
    const slots = findFreeSlots({
      date: "2026-12-18",
      tz,
      busy: [
        { start: at("2026-12-18T09:00:00Z"), end: at("2026-12-18T10:00:00Z") },
        { start: at("2026-12-18T12:00:00Z"), end: at("2026-12-18T21:00:00Z") },
      ],
      windowStart: "08:00",
      windowEnd: "22:00",
      bufferMinutes: 10,
    });
    expect(slots.map((s) => [s.start.toISOString(), s.end.toISOString()])).toEqual([
      ["2026-12-18T08:00:00.000Z", "2026-12-18T08:50:00.000Z"],
      ["2026-12-18T10:10:00.000Z", "2026-12-18T11:50:00.000Z"],
      ["2026-12-18T21:10:00.000Z", "2026-12-18T22:00:00.000Z"],
    ]);
  });

  it("skips time that has already passed and picks the first slot long enough", () => {
    const slot = firstSlot({
      date: "2026-12-18",
      tz,
      busy: [{ start: at("2026-12-18T11:00:00Z"), end: at("2026-12-18T12:00:00Z") }],
      windowStart: "08:00",
      windowEnd: "22:00",
      bufferMinutes: 10,
      durationMinutes: 60,
      now: at("2026-12-18T10:02:00Z"),
    });
    expect(slot?.start.toISOString()).toBe("2026-12-18T12:10:00.000Z");
    expect(slot?.end.toISOString()).toBe("2026-12-18T13:10:00.000Z");
  });

  it("uses local hours on a daylight saving day", () => {
    const slots = findFreeSlots({ date: "2026-03-29", tz, busy: [], windowStart: "08:00", windowEnd: "22:00", bufferMinutes: 10 });
    expect(slots[0]?.start.toISOString()).toBe("2026-03-29T07:00:00.000Z");
    expect(slots[0]?.end.toISOString()).toBe("2026-03-29T21:00:00.000Z");
  });
});
