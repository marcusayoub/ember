import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { addDays, diffDays, isDateStr } from "@/domain/dates";
import { computeStreak, habitDayStatuses, type HabitVersionInput, type StreakResult } from "@/domain/streaks";
import type { Ctx } from "../clock";
import { habitLogs, habitPauses, habits, habitVersions, LIFE_AREAS } from "../db/schema";
import { directWriter, type Writer } from "../actions/writer";
import { ServiceError } from "./tasks";

export type HabitRow = typeof habits.$inferSelect;
export type HabitVersionRow = typeof habitVersions.$inferSelect;

export const EDIT_WINDOW_DAYS = 7;

export interface HabitView extends HabitRow {
  version: HabitVersionRow;
  versions: HabitVersionRow[];
  pauses: Array<typeof habitPauses.$inferSelect>;
  streak: StreakResult;
  logs: Array<{ date: string; amount: number }>;
}

function toVersionInput(v: HabitVersionRow): HabitVersionInput {
  return { effectiveFrom: v.effectiveFrom, kind: v.kind, target: v.target, unit: v.unit, frequency: v.frequency, timesPerWeek: v.timesPerWeek };
}

/** Loads habits with versions, pauses and logs, and computes streaks. Nothing about streaks is stored. */
export function listHabits(ctx: Ctx, opts: { includeArchived?: boolean; ids?: number[] } = {}): HabitView[] {
  let rows = ctx.db.select().from(habits).orderBy(asc(habits.position), asc(habits.id)).all();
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
    out.push({ ...h, version: current, versions: vs, pauses: ps, streak, logs: ls });
  }
  return out;
}

export function getHabit(ctx: Ctx, id: number): HabitView | null {
  return listHabits(ctx, { includeArchived: true, ids: [id] })[0] ?? null;
}

export function dayStatusesFor(h: HabitView, today: string) {
  return habitDayStatuses({ versions: h.versions.map(toVersionInput), pauses: h.pauses, logs: h.logs, today });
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

export const createHabitInput = z.object({
  name: z.string().trim().min(1).max(80),
  area: z.enum(LIFE_AREAS),
  schedule: scheduleSchema,
});

function normaliseSchedule(s: z.infer<typeof scheduleSchema>) {
  return {
    kind: s.kind,
    target: s.kind === "measured" ? (s.target ?? null) : null,
    unit: s.kind === "measured" ? (s.unit ?? null) : null,
    frequency: s.frequency,
    timesPerWeek: s.frequency === "weekly" ? (s.timesPerWeek ?? null) : null,
  };
}

export function createHabit(ctx: Ctx, input: z.input<typeof createHabitInput>): HabitRow {
  const data = createHabitInput.parse(input);
  return ctx.db.transaction((tx) => {
    const last = tx.select({ p: habits.position }).from(habits).orderBy(desc(habits.position)).get();
    const h = tx.insert(habits).values({ name: data.name, area: data.area, position: (last?.p ?? -1) + 1 }).returning().get();
    tx.insert(habitVersions).values({ habitId: h.id, effectiveFrom: ctx.today, ...normaliseSchedule(data.schedule) }).run();
    return h;
  });
}

export const updateHabitInput = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  area: z.enum(LIFE_AREAS).optional(),
  schedule: scheduleSchema.optional(),
});

/**
 * Changing the schedule or target creates a new version from today. Earlier days keep the old rules.
 * A second change on the same day replaces that day's version.
 */
export function updateHabit(ctx: Ctx, id: number, input: z.input<typeof updateHabitInput>): void {
  const data = updateHabitInput.parse(input);
  const h = getHabit(ctx, id);
  if (!h) throw new ServiceError("habit_not_found");
  ctx.db.transaction((tx) => {
    if (data.name || data.area) {
      tx.update(habits)
        .set({ ...(data.name ? { name: data.name } : {}), ...(data.area ? { area: data.area } : {}) })
        .where(eq(habits.id, id))
        .run();
    }
    if (data.schedule) {
      const next = normaliseSchedule(data.schedule);
      const cur = h.version;
      const same = cur.kind === next.kind && cur.target === next.target && cur.unit === next.unit && cur.frequency === next.frequency && cur.timesPerWeek === next.timesPerWeek;
      if (same) return;
      const existing = tx.select().from(habitVersions).where(and(eq(habitVersions.habitId, id), eq(habitVersions.effectiveFrom, ctx.today))).get();
      if (existing) tx.update(habitVersions).set(next).where(eq(habitVersions.id, existing.id)).run();
      else tx.insert(habitVersions).values({ habitId: id, effectiveFrom: ctx.today, ...next }).run();
    }
  });
}

export function pauseHabit(ctx: Ctx, id: number): void {
  const h = getHabit(ctx, id);
  if (!h) throw new ServiceError("habit_not_found");
  if (h.pauses.some((p) => p.endDate === null)) return;
  ctx.db.insert(habitPauses).values({ habitId: id, startDate: ctx.today, endDate: null }).run();
}

/** Resuming makes today due again. A pause that started today is removed entirely. */
export function resumeHabit(ctx: Ctx, id: number): void {
  const open = ctx.db.select().from(habitPauses).where(eq(habitPauses.habitId, id)).all().find((p) => p.endDate === null);
  if (!open) return;
  const end = addDays(ctx.today, -1);
  if (end < open.startDate) ctx.db.delete(habitPauses).where(eq(habitPauses.id, open.id)).run();
  else ctx.db.update(habitPauses).set({ endDate: end }).where(eq(habitPauses.id, open.id)).run();
}

export function setHabitStatus(ctx: Ctx, id: number, status: "active" | "archived"): void {
  ctx.db.update(habits).set({ status }).where(eq(habits.id, id)).run();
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

/** Clears a day's logs for a habit. Used by the tap toggle and past day editing, never by the agent. */
export function clearHabitDay(ctx: Ctx, habitId: number, date: string): void {
  assertEditable(ctx, date);
  ctx.db
    .delete(habitLogs)
    .where(and(eq(habitLogs.habitId, habitId), eq(habitLogs.date, date)))
    .run();
}

/** Sets a measured day to an exact total, for past day editing. */
export function setHabitDayAmount(ctx: Ctx, habitId: number, date: string, amount: number): void {
  assertEditable(ctx, date);
  ctx.db.transaction((tx) => {
    tx.delete(habitLogs)
      .where(and(eq(habitLogs.habitId, habitId), eq(habitLogs.date, date)))
      .run();
    if (amount > 0) tx.insert(habitLogs).values({ habitId, date, amount, source: "manual" }).run();
  });
}

export function reorderHabits(ctx: Ctx, orderedIds: number[]): void {
  ctx.db.transaction((tx) => {
    orderedIds.forEach((id, i) => tx.update(habits).set({ position: i }).where(eq(habits.id, id)).run());
  });
}
