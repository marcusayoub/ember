import { describe, expect, it } from "vitest";
import {
  addDays,
  dayOfWeek,
  diffDays,
  eachDay,
  formatDate,
  localDate,
  localTime,
  weekStartOf,
  zonedDateTimeToUtc,
} from "@/domain/dates";

describe("local dates", () => {
  it("uses the user's time zone, not UTC", () => {
    const now = new Date("2026-12-18T23:30:00Z");
    expect(localDate(now, "UTC")).toBe("2026-12-18");
    expect(localDate(now, "Asia/Tokyo")).toBe("2026-12-19");
    expect(localDate(now, "America/Los_Angeles")).toBe("2026-12-18");
  });

  it("handles the spring daylight saving change in London", () => {
    // Clocks go forward at 01:00 UTC on 29 Mar 2026
    expect(localDate(new Date("2026-03-28T23:30:00Z"), "Europe/London")).toBe("2026-03-28");
    expect(localDate(new Date("2026-03-29T23:30:00Z"), "Europe/London")).toBe("2026-03-30");
    expect(localTime(new Date("2026-03-29T23:30:00Z"), "Europe/London")).toBe("00:30");
  });

  it("converts a local wall time to UTC across daylight saving", () => {
    expect(zonedDateTimeToUtc("2026-03-28", "00:00", "Europe/London").toISOString()).toBe("2026-03-28T00:00:00.000Z");
    expect(zonedDateTimeToUtc("2026-03-30", "00:00", "Europe/London").toISOString()).toBe("2026-03-29T23:00:00.000Z");
    expect(zonedDateTimeToUtc("2026-11-02", "08:00", "America/New_York").toISOString()).toBe("2026-11-02T13:00:00.000Z");
    expect(zonedDateTimeToUtc("2026-10-30", "08:00", "America/New_York").toISOString()).toBe("2026-10-30T12:00:00.000Z");
  });

  it("does calendar arithmetic on date strings", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(diffDays("2026-12-14", "2026-12-17")).toBe(3);
    expect(diffDays("2026-03-28", "2026-03-30")).toBe(2);
    expect(eachDay("2026-12-30", "2027-01-02")).toEqual(["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
  });

  it("finds week starts for any configured first day", () => {
    // 18 Dec 2026 is a Friday
    expect(dayOfWeek("2026-12-18")).toBe(5);
    expect(weekStartOf("2026-12-18", 1)).toBe("2026-12-14");
    expect(weekStartOf("2026-12-14", 1)).toBe("2026-12-14");
    expect(weekStartOf("2026-12-18", 7)).toBe("2026-12-13");
    expect(weekStartOf("2026-12-13", 7)).toBe("2026-12-13");
    expect(weekStartOf("2026-12-18", 6)).toBe("2026-12-12");
  });

  it("formats dates without dashes", () => {
    expect(formatDate("2026-12-18")).toBe("18 Dec 2026");
    expect(formatDate("2027-01-05")).toBe("5 Jan 2027");
  });
});
