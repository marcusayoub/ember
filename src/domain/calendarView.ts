import { addDays, localDate, zonedDateTimeToUtc, type DateStr } from "./dates";

/** A calendar event as the page needs it: plain values only, so it can cross to the browser. */
export interface ViewEvent {
  key: string;
  title: string;
  /** Epoch milliseconds. */
  start: number;
  end: number;
  allDay: boolean;
  location: string | null;
  /** The zone the event was planned in, when Google says so. */
  timeZone: string | null;
}

/** The local day an event belongs to. All day events carry their date in UTC midnight form. */
export function eventDay(e: Pick<ViewEvent, "start" | "allDay">, tz: string): DateStr {
  return e.allDay ? new Date(e.start).toISOString().slice(0, 10) : localDate(new Date(e.start), tz);
}

/**
 * A title written entirely in capitals is shown in sentence case. Display only: the event itself is
 * never changed. Titles with any lower case letter are left exactly as written.
 */
export function displayTitle(title: string): string {
  const letters = title.replace(/[^\p{L}]/gu, "");
  if (letters.length < 2 || letters !== letters.toUpperCase() || letters === letters.toLowerCase()) return title;
  const lower = title.toLocaleLowerCase();
  const i = lower.search(/\p{L}/u);
  return i < 0 ? lower : lower.slice(0, i) + lower.charAt(i).toLocaleUpperCase() + lower.slice(i + 1);
}

/** "Asia/Dubai" reads "Dubai", "America/Los_Angeles" reads "Los Angeles". */
export function zoneCity(tz: string): string {
  const last = tz.split("/").pop() ?? tz;
  return last.replace(/_/g, " ");
}

/** Start and length of a local day in epoch milliseconds. Days around a clock change are 23 or 25 hours. */
export function dayBounds(day: DateStr, tz: string): { start: number; end: number } {
  return { start: zonedDateTimeToUtc(day, "00:00", tz).getTime(), end: zonedDateTimeToUtc(addDays(day, 1), "00:00", tz).getTime() };
}

export interface Block {
  event: ViewEvent;
  /** Minutes from local midnight, clipped to the day. */
  top: number;
  bottom: number;
  col: number;
  cols: number;
}

/**
 * Timed events of one day placed in columns. Events that overlap, directly or through a chain,
 * form a group; each takes the first free column and the group shares the width evenly.
 */
export function layoutDay(events: ViewEvent[], day: DateStr, tz: string): Block[] {
  const { start: d0, end: d1 } = dayBounds(day, tz);
  const items = events
    .filter((e) => !e.allDay && e.end > d0 && e.start < d1)
    .map((e) => ({ event: e, top: Math.max(0, (e.start - d0) / 60_000), bottom: Math.min((d1 - d0) / 60_000, (e.end - d0) / 60_000) }))
    .map((b) => ({ ...b, bottom: Math.max(b.bottom, b.top + 1) }))
    .sort((a, b) => a.top - b.top || b.bottom - a.bottom);

  const out: Block[] = [];
  let group: Block[] = [];
  let groupEnd = -1;
  let colEnds: number[] = [];
  const close = () => {
    const cols = colEnds.length;
    for (const b of group) b.cols = cols;
    out.push(...group);
    group = [];
    colEnds = [];
  };
  for (const it of items) {
    if (group.length > 0 && it.top >= groupEnd) close();
    let col = colEnds.findIndex((end) => end <= it.top);
    if (col < 0) {
      col = colEnds.length;
      colEnds.push(it.bottom);
    } else colEnds[col] = it.bottom;
    group.push({ ...it, col, cols: 1 });
    groupEnd = group.length === 1 ? it.bottom : Math.max(groupEnd, it.bottom);
  }
  if (group.length > 0) close();
  return out;
}

export const FOLD_HOUR = 6;

/**
 * Where the timeline begins. Hours before 6 are folded away, unless it is earlier than 6 now: then
 * the timeline starts at the current hour, so Now and what is still to come stay in view. An event
 * that starts earlier but runs past that hour pulls the start back to its own hour so it is never
 * cut. Events that end before the start are counted as earlier events.
 */
export function timelineStart(blocks: Block[], expanded: boolean, nowMinute = Infinity): { startMinute: number; earlier: Block[] } {
  const fold = nowMinute >= 0 && nowMinute < FOLD_HOUR * 60 ? Math.floor(nowMinute / 60) * 60 : FOLD_HOUR * 60;
  if (expanded || fold === 0) return { startMinute: 0, earlier: [] };
  const earlier = blocks.filter((b) => b.bottom <= fold);
  const straddle = blocks.filter((b) => b.top < fold && b.bottom > fold).map((b) => Math.floor(b.top / 60) * 60);
  return { startMinute: Math.min(fold, ...straddle), earlier };
}

/** Hours and minutes until a moment, rounded up so "in 1m" shows until it starts. */
export function untilParts(ms: number): { h: number; m: number } {
  const mins = Math.max(0, Math.ceil(ms / 60_000));
  return { h: Math.floor(mins / 60), m: mins % 60 };
}

/** An event counts as starting now for one minute after its start, then the card moves on. */
export const STARTING_GRACE_MS = 60_000;

export type UpNext = { event: ViewEvent; when: "today" | "tomorrow" } | null;

/** The next timed event that has not started yet: today first, otherwise the first one tomorrow. */
export function upNext(events: ViewEvent[], now: number, tz: string): UpNext {
  const today = localDate(new Date(now), tz);
  const tomorrow = addDays(today, 1);
  const timed = events.filter((e) => !e.allDay).sort((a, b) => a.start - b.start);
  const next = timed.find((e) => e.start > now - STARTING_GRACE_MS && eventDay(e, tz) === today);
  if (next) return { event: next, when: "today" };
  const first = timed.find((e) => eventDay(e, tz) === tomorrow);
  return first ? { event: first, when: "tomorrow" } : null;
}

/** Events of one local day: all day ones first, then by start time. */
export function eventsOn(events: ViewEvent[], day: DateStr, tz: string): ViewEvent[] {
  return events.filter((e) => eventDay(e, tz) === day).sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start - b.start);
}
