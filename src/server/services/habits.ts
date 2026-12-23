import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { addDays, diffDays, eachDay, isDateStr } from "@/domain/dates";
import { type ConsistencyRange, habitConsistency } from "@/domain/consistency";
import { emberGainForOneMore, emberHeat, emberHeatsByDay, emberOnFire } from "@/domain/ember";
import { computeStreak, habitDayStatuses, type HabitVersionInput, type StreakResult } from "@/domain/streaks";
import type { Ctx } from "../clock";
import { habitGroups, habitLogs, habitPauses, habits, habitVersions } from "../db/schema";
import { directWriter, type Writer } from "../actions/writer";
import { ServiceError } from "./tasks";
import { trackingStart } from "./tracking";

export type HabitRow = typeof habits.$inferSelect;
export type HabitVersionRow = typeof habitVersions.$inferSelect;

export const EDIT_WINDOW_DAYS = 7;

export interface HabitView extends HabitRow {
  /** The habit's group, or null for No group. */
  group: { id: number; name: string } | null;
  version: HabitVersionRow;
  versions: HabitVersionRow[];
  pauses: Array<typeof habitPauses.$inferSelect>;
  streak: StreakResult;
  logs: Array<{ date: string; amount: number }>;
}

function toVersionInput(v: HabitVersionRow): HabitVersionInput {
  return { effectiveFrom: v.effectiveFrom, kind: v.kind, target: v.target, unit: v.unit, frequency: v.frequency, timesPerWeek: v.timesPerWeek };
}

/**
 * Loads habits with versions, pauses and logs, and computes streaks. Nothing about streaks is stored.
 * Order is the page's: by group in the user's order, No group last, then by position within it.
 */
export function listHabits(ctx: Ctx, opts: { includeArchived?: boolean; ids?: number[] } = {}): HabitView[] {
  const groups = ctx.db.select().from(habitGroups).orderBy(asc(habitGroups.position), asc(habitGroups.id)).all();
  const rank = new Map(groups.map((g, i) => [g.id, i]));
  const groupRank = (id: number | null) => (id === null ? groups.length : (rank.get(id) ?? groups.length));
  let rows = ctx.db.select().from(habits).orderBy(asc(habits.position), asc(habits.id)).all();
  rows.sort((a, b) => groupRank(a.groupId) - groupRank(b.groupId));
  if (!opts.includeArchived) rows = rows.filter((h) => h.status === "active");
  if (opts.ids) rows = rows.filter((h) => opts.ids?.includes(h.id));
  if (rows.length === 0) return [];
  const ids = rows.map((h) => h.id);
  const versions = ctx.db.select().from(habitVersions).where(inArray(habitVersions.habitId, ids)).orderBy(asc(habitVersions.effectiveFrom)).all();
  const pauses = ctx.db.select().from(habitPauses).where(inArray(habitPauses.habitId, ids)).all();
  const logs = ctx.db
    .select({ habitId: habitLogs.habitId, date: habitLogs.date, amount: habitLogs.amount })
    .from(habitLogs)
    .where(inArray(habitLogs.habitId, ids))
    .all();

  const out: HabitView[] = [];
  for (const h of rows) {
    const vs = versions.filter((v) => v.habitId === h.id);
    const current = [...vs].reverse().find((v) => v.effectiveFrom <= ctx.today) ?? vs[0];
    if (!current) continue;
    const ps = pauses.filter((p) => p.habitId === h.id);
    const ls = logs.filter((l) => l.habitId === h.id).map((l) => ({ date: l.date, amount: l.amount }));
    const streak = computeStreak({ versions: vs.map(toVersionInput), pauses: ps, logs: ls, today: ctx.today, weekStart: ctx.settings.weekStart });
    const g = groups.find((x) => x.id === h.groupId);
    out.push({ ...h, group: g ? { id: g.id, name: g.name } : null, version: current, versions: vs, pauses: ps, streak, logs: ls });
  }
  return out;
}

export function getHabit(ctx: Ctx, id: number): HabitView | null {
  return listHabits(ctx, { includeArchived: true, ids: [id] })[0] ?? null;
}

export function dayStatusesFor(h: HabitView, today: string) {
  return habitDayStatuses({ versions: h.versions.map(toVersionInput), pauses: h.pauses, logs: h.logs, today });
}

/** Daily consistency for the active habits, in their list order. Archived habits are left out: they have no archive date. */
export function consistencyFor(ctx: Ctx, range: ConsistencyRange, all: HabitView[] = listHabits(ctx)) {
  const active = all.filter((h) => h.status === "active");
  return habitConsistency(
    active.map((h) => ({ id: h.id, name: h.name, groupId: h.groupId, versions: h.versions.map(toVersionInput), pauses: h.pauses, logs: h.logs })),
    { today: ctx.today, range, weekStart: ctx.settings.weekStart, start: trackingStart(ctx) },
  );
}

/** Ember's heat, 0 to 100, from the last 7 days of daily habit completion (see emberHeat). */
export function emberHeatFor(ctx: Ctx, all?: HabitView[]): number {
  return emberHeat(consistencyFor(ctx, 7, all).days, ctx.today);
}

/** What every Ember on screen needs: the heat, today's habits done and due, and whether Ember is on fire. */
export interface EmberStatus {
  heat: number;
  /** Today's habits, counted as the Habits page counts them (daily and weekly). */
  due: number;
  done: number;
  onFire: boolean;
}

/** Today's due habits and the ones not done yet, as the Habits page counts them. */
function dueToday(all: HabitView[]) {
  const due = all.filter((h) => h.status === "active" && h.streak.today.due);
  return { due, left: due.filter((h) => !h.streak.today.complete) };
}

export function emberStatusFor(ctx: Ctx): EmberStatus {
  const all = listHabits(ctx);
  const heat = emberHeatFor(ctx, all);
  const { due, left } = dueToday(all);
  return { heat, due: due.length, done: due.length - left.length, onFire: emberOnFire({ heat, due: due.length, left: left.length }) };
}

/** Everything the Ember page shows. */
export interface EmberView {
  heat: number;
  onFire: boolean;
  /** Today's habits still to do, counted as the Habits page counts them (daily and weekly). */
  dueToday: number;
  leftToday: number;
  /** The last 7 days, oldest first, ending today; heat is null before tracking started. */
  week: Array<{ date: string; heat: number | null }>;
  /** Daily habits due today and not done: the ones that warm Ember. Weekly habits do not count toward its heat. */
  warming: Array<{ id: number; name: string }>;
  /** Heat each of those would add. */
  gain: number;
}

export function emberViewFor(ctx: Ctx): EmberView {
  const all = listHabits(ctx);
  // 30 days covers the 6 days of history behind each of the last 7 days.
  const c = consistencyFor(ctx, 30, all);
  const { due: dueNow, left } = dueToday(all);
  const heat = emberHeat(c.days, ctx.today);
  return {
    heat,
    onFire: emberOnFire({ heat, due: dueNow.length, left: left.length }),
    dueToday: dueNow.length,
    leftToday: left.length,
    week: emberHeatsByDay(c.days, eachDay(addDays(ctx.today, -6), ctx.today), c.start),
    warming: left.filter((h) => h.version.frequency === "daily").map((h) => ({ id: h.id, name: h.name })),
    gain: emberGainForOneMore(c.days, ctx.today, c.today),
  };
}

const scheduleSchema = z
  .object({
    kind: z.enum(["yes_no", "measured"]),
    target: z.number().positive().max(100000).nullable().optional(),
    unit: z.string().trim().max(30).nullable().optional(),
    frequency: z.enum(["daily", "weekly"]),
    timesPerWeek: z.number().int().min(1).max(6).nullable().optional(),
  })
  .refine((s) => s.kind === "yes_no" || (s.target && s.unit), { message: "Measured habits need a target and unit", path: ["target"] })
  .refine((s) => s.frequency === "daily" || s.timesPerWeek, { message: "Choose times a week", path: ["timesPerWeek"] });

/** A note is optional; an empty one is stored as none. */
const noteSchema = z
  .string()
  .trim()
  .max(140)
  .nullable()
  .transform((v) => (v ? v : null));

export const createHabitInput = z.object({
  name: z.string().trim().min(1).max(80),
  /** Null or left out puts the habit under No group. */
  groupId: z.number().int().positive().nullable().optional(),
  note: noteSchema.optional(),
  schedule: scheduleSchema,
});

function assertGroup(ctx: Ctx, groupId: number | null | undefined) {
  if (groupId == null) return;
  if (!ctx.db.select({ id: habitGroups.id }).from(habitGroups).where(eq(habitGroups.id, groupId)).get()) throw new ServiceError("group_not_found");
}

function normaliseSchedule(s: z.infer<typeof scheduleSchema>) {
  return {
    kind: s.kind,
    target: s.kind === "measured" ? (s.target ?? null) : null,
    unit: s.kind === "measured" ? (s.unit ?? null) : null,
    frequency: s.frequency,
    timesPerWeek: s.frequency === "weekly" ? (s.timesPerWeek ?? null) : null,
  };
}

export function createHabit(ctx: Ctx, input: z.input<typeof createHabitInput>, w: Writer = directWriter(ctx.db)): HabitRow {
  const data = createHabitInput.parse(input);
  assertGroup(ctx, data.groupId);
  return ctx.db.transaction((tx) => {
    const last = tx.select({ p: habits.position }).from(habits).orderBy(desc(habits.position)).get();
    const h = w.insert("habits", { name: data.name, groupId: data.groupId ?? null, note: data.note ?? null, position: (last?.p ?? -1) + 1 }) as HabitRow;
    w.insert("habit_versions", { habitId: h.id, effectiveFrom: ctx.today, ...normaliseSchedule(data.schedule) });
    return h;
  });
}

export const updateHabitInput = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  groupId: z.number().int().positive().nullable().optional(),
  note: noteSchema.optional(),
  schedule: scheduleSchema.optional(),
});

/**
 * Changing the schedule or target creates a new version from today. Earlier days keep the old rules.
 * A second change on the same day replaces that day's version.
 */
export function updateHabit(ctx: Ctx, id: number, input: z.input<typeof updateHabitInput>, w: Writer = directWriter(ctx.db)): void {
  const data = updateHabitInput.parse(input);
  const h = getHabit(ctx, id);
  if (!h) throw new ServiceError("habit_not_found");
  assertGroup(ctx, data.groupId);
  ctx.db.transaction((tx) => {
    const patch: Partial<Pick<HabitRow, "name" | "groupId" | "note">> = {};
    if (data.name && data.name !== h.name) patch.name = data.name;
    if (data.groupId !== undefined && data.groupId !== h.groupId) patch.groupId = data.groupId;
    if (data.note !== undefined && data.note !== h.note) patch.note = data.note;
    if (Object.keys(patch).length) w.update("habits", id, patch);
    if (data.schedule) {
      const next = normaliseSchedule(data.schedule);
      const cur = h.version;
      const same = cur.kind === next.kind && cur.target === next.target && cur.unit === next.unit && cur.frequency === next.frequency && cur.timesPerWeek === next.timesPerWeek;
      if (same) return;
      const existing = tx.select().from(habitVersions).where(and(eq(habitVersions.habitId, id), eq(habitVersions.effectiveFrom, ctx.today))).get();
      if (existing) w.update("habit_versions", existing.id, next);
      else w.insert("habit_versions", { habitId: id, effectiveFrom: ctx.today, ...next });
    }
  });
}

export function pauseHabit(ctx: Ctx, id: number, w: Writer = directWriter(ctx.db)): boolean {
  const h = getHabit(ctx, id);
  if (!h) throw new ServiceError("habit_not_found");
  if (h.pauses.some((p) => p.endDate === null)) return false;
  w.insert("habit_pauses", { habitId: id, startDate: ctx.today, endDate: null });
  return true;
}

/** Resuming makes today due again. A pause that started today is removed entirely. */
export function resumeHabit(ctx: Ctx, id: number, w: Writer = directWriter(ctx.db)): boolean {
  const open = ctx.db.select().from(habitPauses).where(eq(habitPauses.habitId, id)).all().find((p) => p.endDate === null);
  if (!open) return false;
  const end = addDays(ctx.today, -1);
  if (end < open.startDate) w.delete("habit_pauses", open.id);
  else w.update("habit_pauses", open.id, { endDate: end });
  return true;
}

export function setHabitStatus(ctx: Ctx, id: number, status: "active" | "archived", w: Writer = directWriter(ctx.db)): void {
  if (!ctx.db.select({ id: habits.id }).from(habits).where(eq(habits.id, id)).get()) throw new ServiceError("habit_not_found");
  w.update("habits", id, { status });
}

export const logHabitInput = z.object({
  habitId: z.number().int().positive(),
  date: z.string().refine(isDateStr).optional(),
  amount: z.number().positive().max(100000).optional(),
});

export function assertEditable(ctx: Ctx, date: string): void {
  const age = diffDays(date, ctx.today);
  if (age < 0) throw new ServiceError("future_date");
  if (age >= EDIT_WINDOW_DAYS) throw new ServiceError("too_old");
}

/** Completes a yes/no habit or adds an amount to a measured one. */
export function logHabit(ctx: Ctx, input: z.input<typeof logHabitInput>, source: "tap" | "agent" | "manual", w: Writer = directWriter(ctx.db)) {
  const data = logHabitInput.parse(input);
  const h = getHabit(ctx, data.habitId);
  if (!h || h.status !== "active") throw new ServiceError("habit_not_found");
  const date = data.date ?? ctx.today;
  assertEditable(ctx, date);
  const version = [...h.versions].reverse().find((v) => v.effectiveFrom <= date);
  if (!version) throw new ServiceError("before_habit_start");
  if (version.kind === "measured" && data.amount === undefined) throw new ServiceError("amount_required");
  const amount = version.kind === "measured" ? (data.amount as number) : 1;
  if (version.kind === "yes_no") {
    const done = h.logs.filter((l) => l.date === date).reduce((a, l) => a + l.amount, 0) >= 1;
    if (done) return { log: null, habit: h, alreadyDone: true };
  }
  const log = w.insert("habit_logs", { habitId: h.id, date, amount, source });
  return { log, habit: h, alreadyDone: false };
}

/** Clears a day's logs for a habit. Returns how many logs were removed. */
export function clearHabitDay(ctx: Ctx, habitId: number, date: string, w: Writer = directWriter(ctx.db)): number {
  assertEditable(ctx, date);
  const logs = ctx.db
    .select({ id: habitLogs.id })
    .from(habitLogs)
    .where(and(eq(habitLogs.habitId, habitId), eq(habitLogs.date, date)))
    .all();
  for (const l of logs) w.delete("habit_logs", l.id);
  return logs.length;
}

/** Sets a measured day to an exact total, for past day editing. Each log goes through the writer, so Undo puts the day back. */
export function setHabitDayAmount(ctx: Ctx, habitId: number, date: string, amount: number, w: Writer = directWriter(ctx.db)): void {
  assertEditable(ctx, date);
  ctx.db.transaction(() => {
    const logs = ctx.db
      .select({ id: habitLogs.id })
      .from(habitLogs)
      .where(and(eq(habitLogs.habitId, habitId), eq(habitLogs.date, date)))
      .all();
    for (const l of logs) w.delete("habit_logs", l.id);
    if (amount > 0) w.insert("habit_logs", { habitId, date, amount, source: "manual" });
  });
}
