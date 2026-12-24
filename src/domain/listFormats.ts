// List formats: different ways of laying out the same tasks on the Tasks page. Pure functions, no database.
//
// The one promise: every task given to layoutFormat comes back exactly once, in some section. A task without a mark
// for today, with a mark for a spot that doesn't exist, or past a section's room goes in "unplaced", which every
// format shows. Nothing here changes a task.

import { localTime } from "./dates";
import { firstSlot, type Interval, type SlotQuery } from "./freeSlots";

export const LIST_FORMATS = ["simple", "outcome", "big3", "o135", "six", "blocks", "boxes"] as const;
export type ListFormat = (typeof LIST_FORMATS)[number];
/** Formats that save marks. The simple list is the Tasks page as it always was and keeps no marks. */
export type MarkedFormat = Exclude<ListFormat, "simple">;

export const FORMAT_EXTRAS = ["toBe", "hardest"] as const;
export type FormatExtra = (typeof FORMAT_EXTRAS)[number];

export const UNPLACED = "unplaced";

interface SpotSpec {
  key: string;
  /** How many tasks fit; undefined means no limit. */
  room?: number;
}

/** The sections of each format, top to bottom, before "unplaced", which every format ends with. */
export const FORMAT_SPOTS: Record<ListFormat, readonly SpotSpec[]> = {
  simple: [],
  outcome: [{ key: "action" }],
  big3: [{ key: "big3", room: 3 }, { key: "quick" }],
  o135: [
    { key: "big", room: 1 },
    { key: "medium", room: 3 },
    { key: "small", room: 5 },
  ],
  six: [{ key: "six", room: 6 }],
  blocks: [{ key: "block" }],
  boxes: [{ key: "do_now" }, { key: "schedule" }, { key: "quick" }, { key: "drop" }],
};

export function isListFormat(v: unknown): v is ListFormat {
  return typeof v === "string" && (LIST_FORMATS as readonly string[]).includes(v);
}

export function spotsOf(format: ListFormat): string[] {
  return FORMAT_SPOTS[format].map((s) => s.key);
}

export function roomOf(format: ListFormat, spot: string): number | undefined {
  return FORMAT_SPOTS[format].find((s) => s.key === spot)?.room;
}

export interface FormatMark {
  taskId: number;
  format: string;
  spot: string;
  rank: number;
  date: string;
  startAt?: string | null;
  minutes?: number | null;
}

export interface FormatSection<T> {
  key: string;
  room?: number;
  tasks: T[];
}

/** Minutes since midnight for "HH:MM", or Infinity for a block with no time yet, so it sorts last. */
function minutesOf(hhmm: string | null | undefined): number {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm ?? "");
  return m ? Number(m[1]) * 60 + Number(m[2]) : Number.POSITIVE_INFINITY;
}

/**
 * Lays out today's tasks in a format. Tasks keep their given order inside a section unless the format ranks them
 * (by rank, then for Day blocks by start time). Marks for another format or another day are ignored.
 */
export function layoutFormat<T extends { id: number }>(format: ListFormat, tasks: readonly T[], marks: readonly FormatMark[], date: string): FormatSection<T>[] {
  if (format === "simple") return [{ key: UNPLACED, tasks: [...tasks] }];
  const specs = FORMAT_SPOTS[format];
  const valid = new Set(specs.map((s) => s.key));
  const markOf = new Map<number, FormatMark>();
  for (const m of marks) if (m.format === format && m.date === date && valid.has(m.spot) && !markOf.has(m.taskId)) markOf.set(m.taskId, m);

  const order = new Map(tasks.map((t, i) => [t.id, i]));
  const placed = new Map<string, T[]>(specs.map((s) => [s.key, []]));
  for (const t of tasks) {
    const m = markOf.get(t.id);
    if (m) placed.get(m.spot)!.push(t);
  }
  const unplaced: T[] = [];
  const sections: FormatSection<T>[] = specs.map((s) => {
    const list = placed.get(s.key)!;
    list.sort((a, b) => {
      const ma = markOf.get(a.id)!;
      const mb = markOf.get(b.id)!;
      if (format === "blocks") {
        const x = minutesOf(ma.startAt);
        const y = minutesOf(mb.startAt);
        if (x !== y) return x === Number.POSITIVE_INFINITY ? 1 : y === Number.POSITIVE_INFINITY ? -1 : x - y;
      }
      return ma.rank - mb.rank || order.get(a.id)! - order.get(b.id)!;
    });
    // Past the room, tasks wait in unplaced rather than vanish.
    const keep = s.room === undefined ? list : list.slice(0, s.room);
    if (s.room !== undefined) unplaced.push(...list.slice(s.room));
    return { key: s.key, room: s.room, tasks: keep };
  });
  for (const t of tasks) if (!markOf.has(t.id)) unplaced.push(t);
  unplaced.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
  sections.push({ key: UNPLACED, tasks: unplaced });
  return sections;
}

/**
 * The layout with the Hardest first extra: the chosen task, when it is one of today's, moves out of the format into
 * a "hardest" section at the top. It still appears exactly once.
 */
export function layoutWithExtras<T extends { id: number }>(
  format: ListFormat,
  tasks: readonly T[],
  marks: readonly FormatMark[],
  date: string,
  extras: { hardestTaskId?: number | null } = {},
): FormatSection<T>[] {
  const hardest = extras.hardestTaskId == null ? undefined : tasks.find((t) => t.id === extras.hardestTaskId);
  if (!hardest) return layoutFormat(format, tasks, marks, date);
  const rest = layoutFormat(
    format,
    tasks.filter((t) => t !== hardest),
    marks,
    date,
  );
  return [{ key: "hardest", room: 1, tasks: [hardest] }, ...rest];
}

/** Every task id in a layout, in order, for checks that nothing was lost or doubled. */
export function layoutIds<T extends { id: number }>(sections: readonly FormatSection<T>[]): number[] {
  return sections.flatMap((s) => s.tasks.map((t) => t.id));
}

/** The last day of a 7 day try that starts on `start` (YYYY-MM-DD), six days later. */
export function tryEndDate(start: string): string {
  const d = new Date(`${start}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 6);
  return d.toISOString().slice(0, 10);
}

/** Which day of a try `today` is, from 1 to 7, or null outside it. */
export function tryDay(start: string, today: string): number | null {
  const ms = Date.parse(`${today}T12:00:00Z`) - Date.parse(`${start}T12:00:00Z`);
  const n = Math.round(ms / 86_400_000) + 1;
  return n >= 1 && n <= 7 ? n : null;
}

// Day blocks: fitting tasks into free time.

export interface BlockPlan {
  taskId: number;
  /** HH:MM local time. */
  startAt: string;
  minutes: number;
}

/** How long a block gets: longer for a task marked big in another format today. */
export function blockMinutes(taskId: number, marks: FormatMark[], date: string): number {
  const own = marks.filter((m) => m.taskId === taskId && m.date === date);
  if (own.some((m) => (m.format === "big3" && m.spot === "big3") || (m.format === "o135" && m.spot === "big"))) return 60;
  if (own.some((m) => m.format === "o135" && m.spot === "medium")) return 45;
  return 30;
}

export const BREAK_AFTER_MINUTES = 90;
export const BREAK_MINUTES = 15;

/**
 * Places tasks, in order, into the free time of a day: the earliest gap long enough for each, with the usual buffer
 * around events and blocks. After about 90 minutes of work it keeps one 15 minute break free. A task that fits
 * nowhere is left out, never squeezed in.
 */
export function fitBlocks(q: Omit<SlotQuery, "busy"> & { busy: Interval[]; tasks: { id: number; minutes: number }[] }): BlockPlan[] {
  const busy = [...q.busy];
  const out: BlockPlan[] = [];
  let work = 0;
  let rested = false;
  for (const t of q.tasks) {
    const slot = firstSlot({ ...q, busy, durationMinutes: t.minutes });
    if (!slot) continue;
    out.push({ taskId: t.id, startAt: localTime(slot.start, q.tz), minutes: t.minutes });
    busy.push(slot);
    work += t.minutes;
    if (!rested && work >= BREAK_AFTER_MINUTES) {
      busy.push({ start: slot.end, end: new Date(slot.end.getTime() + BREAK_MINUTES * 60_000) });
      rested = true;
    }
  }
  return out;
}

// The 7 day try review: numbers worked out in code, never by the model.

export interface TryWindow {
  /** Tasks done on each of the 7 days, or null for a day with no tasks at all. */
  donePerDay: (number | null)[];
  /** Tasks done over the 7 days, or null when none of the days had any tasks. */
  done: number | null;
  /** Days with at least one task placed in the format, or null when the format keeps no places (the Simple list). */
  placedDays: number | null;
}

export interface TryReview {
  during: TryWindow;
  before: TryWindow;
}

function days7(start: string): string[] {
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(`${start}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + i);
    return d.toISOString().slice(0, 10);
  });
}

/**
 * The try's 7 days against the 7 days before it. doneDates are the local days tasks were ticked; taskDates the days
 * that had any task; markDates the days with a task placed in the try's format.
 */
export function tryReview(input: { start: string; format: ListFormat; doneDates: string[]; taskDates: string[]; markDates: string[] }): TryReview {
  const window = (from: string): TryWindow => {
    const ds = days7(from);
    const had = new Set(input.taskDates);
    const donePerDay = ds.map((d) => {
      const n = input.doneDates.filter((x) => x === d).length;
      return n > 0 || had.has(d) ? n : null;
    });
    const any = donePerDay.some((n) => n !== null);
    const marks = new Set(input.markDates);
    return {
      donePerDay,
      done: any ? donePerDay.reduce<number>((a, n) => a + (n ?? 0), 0) : null,
      placedDays: input.format === "simple" ? null : ds.filter((d) => marks.has(d)).length,
    };
  };
  const before = new Date(`${input.start}T12:00:00Z`);
  before.setUTCDate(before.getUTCDate() - 7);
  return { during: window(input.start), before: window(before.toISOString().slice(0, 10)) };
}
