import { type DateStr, zonedDateTimeToUtc } from "./dates";

export interface Interval {
  start: Date;
  end: Date;
}

export interface SlotQuery {
  date: DateStr;
  tz: string;
  busy: Interval[];
  windowStart: string;
  windowEnd: string;
  bufferMinutes: number;
  now?: Date;
}

const MIN = 60_000;

function roundUpTo5(ms: number): number {
  const step = 5 * MIN;
  return Math.ceil(ms / step) * step;
}

/** Free intervals inside the day's window, with a buffer around every busy interval. */
export function findFreeSlots(q: SlotQuery): Interval[] {
  let from = zonedDateTimeToUtc(q.date, q.windowStart, q.tz).getTime();
  const to = zonedDateTimeToUtc(q.date, q.windowEnd, q.tz).getTime();
  if (q.now) from = Math.max(from, roundUpTo5(q.now.getTime()));
  if (from >= to) return [];

  const buffer = q.bufferMinutes * MIN;
  const blocks = q.busy
    .map((b) => ({ start: b.start.getTime() - buffer, end: b.end.getTime() + buffer }))
    .filter((b) => b.end > from && b.start < to)
    .sort((a, b) => a.start - b.start);

  const free: Interval[] = [];
  let cursor = from;
  for (const b of blocks) {
    if (b.start > cursor) free.push({ start: new Date(cursor), end: new Date(Math.min(b.start, to)) });
    cursor = Math.max(cursor, b.end);
    if (cursor >= to) break;
  }
  if (cursor < to) free.push({ start: new Date(cursor), end: new Date(to) });
  return free.filter((f) => f.end.getTime() > f.start.getTime());
}

/** The earliest slot of the given length, or null. */
export function firstSlot(q: SlotQuery & { durationMinutes: number }): Interval | null {
  const need = q.durationMinutes * MIN;
  for (const f of findFreeSlots(q)) {
    if (f.end.getTime() - f.start.getTime() >= need) {
      return { start: f.start, end: new Date(f.start.getTime() + need) };
    }
  }
  return null;
}

export function overlaps(a: Interval, b: Interval): boolean {
  return a.start.getTime() < b.end.getTime() && b.start.getTime() < a.end.getTime();
}
