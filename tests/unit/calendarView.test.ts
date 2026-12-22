import { describe, expect, it } from "vitest";
import { copy } from "@/copy";
import { displayTitle, eventDay, eventsOn, layoutDay, timelineStart, untilParts, upNext, zoneCity, type ViewEvent } from "@/domain/calendarView";
import { zonedDateTimeToUtc } from "@/domain/dates";
import { findBannedCharacters } from "@/domain/textClean";

const TZ = "Asia/Dubai";
const at = (day: string, hhmm: string, tz = TZ) => zonedDateTimeToUtc(day, hhmm, tz).getTime();
const ev = (key: string, day: string, s: string, e: string, extra: Partial<ViewEvent> = {}): ViewEvent => ({
  key,
  title: key,
  start: at(day, s),
  end: at(day, e),
  allDay: false,
  location: null,
  timeZone: null,
  ...extra,
});

describe("displayTitle", () => {
  it("shows an all capitals title in sentence case and leaves every other title alone", () => {
    expect(displayTitle("TEAM STANDUP")).toBe("Team standup");
    expect(displayTitle("1:1 WITH SAM")).toBe("1:1 With sam");
    expect(displayTitle("Call with NYC office")).toBe("Call with NYC office");
    expect(displayTitle("lunch")).toBe("lunch");
    expect(displayTitle("A")).toBe("A");
    expect(displayTitle("")).toBe("");
  });
});

describe("layoutDay", () => {
  it("puts overlapping events side by side and gives a lone event the full width", () => {
    const blocks = layoutDay([ev("a", "2026-12-21", "13:00", "14:30"), ev("b", "2026-12-21", "13:30", "14:15"), ev("c", "2026-12-21", "18:00", "19:00")], "2026-12-21", TZ);
    const by = Object.fromEntries(blocks.map((b) => [b.event.key, b]));
    expect([by.a!.col, by.a!.cols]).toEqual([0, 2]);
    expect([by.b!.col, by.b!.cols]).toEqual([1, 2]);
    expect([by.c!.col, by.c!.cols]).toEqual([0, 1]);
    expect(by.a!.top).toBe(13 * 60);
    expect(by.a!.bottom).toBe(14.5 * 60);
  });

  it("reuses a column once it is free, inside a chain of overlaps", () => {
    const blocks = layoutDay([ev("a", "2026-12-21", "09:00", "10:00"), ev("b", "2026-12-21", "09:30", "11:00"), ev("c", "2026-12-21", "10:00", "10:30")], "2026-12-21", TZ);
    const by = Object.fromEntries(blocks.map((b) => [b.event.key, b]));
    expect(by.c!.col).toBe(0);
    expect(blocks.every((b) => b.cols === 2)).toBe(true);
  });

  it("clips an event that started yesterday to the start of today and skips all day events", () => {
    const blocks = layoutDay([ev("late", "2026-12-20", "23:00", "23:59", { end: at("2026-12-21", "01:00") }), ev("day", "2026-12-21", "00:00", "00:00", { allDay: true })], "2026-12-21", TZ);
    expect(blocks.map((b) => [b.event.key, b.top, b.bottom])).toEqual([["late", 0, 60]]);
  });
});

describe("timelineStart", () => {
  it("folds events that end by 6 and starts at 6", () => {
    const blocks = layoutDay([ev("run", "2026-12-21", "05:00", "05:45"), ev("work", "2026-12-21", "09:00", "10:00")], "2026-12-21", TZ);
    const t = timelineStart(blocks, false);
    expect(t.startMinute).toBe(360);
    expect(t.earlier.map((b) => b.event.key)).toEqual(["run"]);
    expect(timelineStart(blocks, true)).toEqual({ startMinute: 0, earlier: [] });
  });

  it("starts earlier rather than cut an event that runs past 6", () => {
    const blocks = layoutDay([ev("swim", "2026-12-21", "05:30", "06:30")], "2026-12-21", TZ);
    expect(timelineStart(blocks, false)).toEqual({ startMinute: 300, earlier: [] });
  });
});

describe("upNext", () => {
  const events = [ev("standup", "2026-12-21", "09:30", "09:45"), ev("lecture", "2026-12-21", "13:00", "14:30"), ev("tomorrow", "2026-12-22", "08:00", "09:00"), ev("later", "2026-12-23", "08:00", "09:00")];

  it("picks the next event today that has not started", () => {
    expect(upNext(events, at("2026-12-21", "10:39"), TZ)).toEqual({ event: events[1], when: "today" });
    // For one minute after the start it still counts as starting now.
    expect(upNext(events, at("2026-12-21", "13:00") + 30_000, TZ)?.event.key).toBe("lecture");
  });

  it("shows the first event tomorrow when nothing is left today, and nothing beyond tomorrow", () => {
    expect(upNext(events, at("2026-12-21", "15:00"), TZ)).toEqual({ event: events[2], when: "tomorrow" });
    expect(upNext(events, at("2026-12-23", "10:00"), TZ)).toBeNull();
  });

  it("writes the time left as hours and minutes, rounded up", () => {
    const p = untilParts(at("2026-12-21", "13:00") - at("2026-12-21", "10:39"));
    expect(copy.calendar.inTime(p.h, p.m)).toBe("in 2h 21m");
    expect(copy.calendar.inTime(untilParts(30_000).h, untilParts(30_000).m)).toBe("in 1m");
    expect(copy.calendar.inTime(2, 0)).toBe("in 2h");
  });
});

describe("time zones", () => {
  it("puts an evening Los Angeles meeting on the next morning in Dubai", () => {
    const e: ViewEvent = { key: "la", title: "Planning", start: at("2026-12-21", "19:00", "America/Los_Angeles"), end: at("2026-12-21", "20:00", "America/Los_Angeles"), allDay: false, location: null, timeZone: "America/Los_Angeles" };
    expect(eventDay(e, "America/Los_Angeles")).toBe("2026-12-21");
    expect(eventDay(e, TZ)).toBe("2026-12-22");
    expect(eventsOn([e], "2026-12-22", TZ)).toHaveLength(1);
  });

  it("keeps an all day event on its own date in every zone", () => {
    const e: ViewEvent = { key: "hol", title: "Holiday", start: Date.parse("2026-12-25T00:00:00Z"), end: Date.parse("2026-12-26T00:00:00Z"), allDay: true, location: null, timeZone: null };
    expect(eventDay(e, "America/Los_Angeles")).toBe("2026-12-25");
    expect(eventDay(e, TZ)).toBe("2026-12-25");
  });

  it("names zones by their city, with no dashes or dots in the copy", () => {
    expect(zoneCity("America/Los_Angeles")).toBe("Los Angeles");
    expect(zoneCity("UTC")).toBe("UTC");
    for (const t of [copy.calendar.phoneDiffers("Dubai", "Los Angeles"), copy.calendar.usePhone("Dubai"), copy.calendar.earlier(2), copy.calendar.dayRow(3, "23 Dec")]) expect(findBannedCharacters(t)).toEqual([]);
    expect(copy.calendar.dayRow(3, "23 Dec")).toBe("Wed 23 Dec");
  });
});

describe("timelineStart before 6", () => {
  it("starts at the current hour when it is earlier than 6, so nothing still to come is folded", () => {
    const blocks = layoutDay([ev("old", "2026-12-21", "00:00", "00:30"), ev("run", "2026-12-21", "05:00", "05:45")], "2026-12-21", TZ);
    const t = timelineStart(blocks, false, 60);
    expect(t.startMinute).toBe(60);
    expect(t.earlier.map((b) => b.event.key)).toEqual(["old"]);
    expect(timelineStart(blocks, false, 30)).toEqual({ startMinute: 0, earlier: [] });
  });
});
