/** Calendar day in the user's time zone, formatted YYYY-MM-DD. */
export type DateStr = string;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const partsCache = new Map<string, Intl.DateTimeFormat>();

function formatter(tz: string): Intl.DateTimeFormat {
  let f = partsCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-GB", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    partsCache.set(tz, f);
  }
  return f;
}

interface WallParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function wallParts(instant: Date, tz: string): WallParts {
  const out: Record<string, number> = {};
  for (const p of formatter(tz).formatToParts(instant)) {
    if (p.type !== "literal") out[p.type] = Number(p.value);
  }
  return {
    year: out.year ?? 0,
    month: out.month ?? 1,
    day: out.day ?? 1,
    hour: (out.hour ?? 0) % 24,
    minute: out.minute ?? 0,
    second: out.second ?? 0,
  };
}

const pad = (n: number) => String(n).padStart(2, "0");

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function localDate(now: Date, tz: string): DateStr {
  const p = wallParts(now, tz);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

export function localTime(now: Date, tz: string): string {
  const p = wallParts(now, tz);
  return `${pad(p.hour)}:${pad(p.minute)}`;
}

function parse(d: DateStr): [number, number, number] {
  const [y, m, day] = d.split("-").map(Number);
  return [y ?? 1970, m ?? 1, day ?? 1];
}

function toUtcMs(d: DateStr): number {
  const [y, m, day] = parse(d);
  return Date.UTC(y, m - 1, day);
}

function fromUtcMs(ms: number): DateStr {
  const dt = new Date(ms);
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

export function addDays(d: DateStr, n: number): DateStr {
  return fromUtcMs(toUtcMs(d) + n * 86_400_000);
}

/** Whole days from a to b (positive when b is later). */
export function diffDays(a: DateStr, b: DateStr): number {
  return Math.round((toUtcMs(b) - toUtcMs(a)) / 86_400_000);
}

export function eachDay(from: DateStr, to: DateStr): DateStr[] {
  const out: DateStr[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

/** ISO day of week: Monday 1 to Sunday 7. */
export function dayOfWeek(d: DateStr): number {
  const js = new Date(toUtcMs(d)).getUTCDay();
  return js === 0 ? 7 : js;
}

/** First day of the week containing d, where weekStart is an ISO day number. */
export function weekStartOf(d: DateStr, weekStart: number): DateStr {
  const back = (dayOfWeek(d) - weekStart + 7) % 7;
  return addDays(d, -back);
}

function offsetMs(instant: Date, tz: string): number {
  const p = wallParts(instant, tz);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/** The UTC instant at which the wall clock in tz reads the given date and HH:MM. */
export function zonedDateTimeToUtc(d: DateStr, hhmm: string, tz: string): Date {
  const [y, m, day] = parse(d);
  const [h, min] = hhmm.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, day, h ?? 0, min ?? 0);
  const first = guess - offsetMs(new Date(guess), tz);
  const second = guess - offsetMs(new Date(first), tz);
  return new Date(second);
}

export function formatDate(d: DateStr): string {
  const [y, m, day] = parse(d);
  return `${day} ${MONTHS[m - 1]} ${y}`;
}

export function formatShortDate(d: DateStr): string {
  const [, m, day] = parse(d);
  return `${day} ${MONTHS[m - 1]}`;
}

export function isDateStr(s: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && fromUtcMs(toUtcMs(s)) === s;
}
