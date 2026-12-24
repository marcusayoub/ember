// List formats over the database. Every write goes through a Writer and touches only task_marks, day_plans,
// format_tries and the settings row: never the tasks table. tests/integration/listFormats.test.ts checks that.
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { isDateStr, localDate, localTime, zonedDateTimeToUtc } from "@/domain/dates";
import type { Interval } from "@/domain/freeSlots";
import {
  type FormatMark,
  type FormatSection,
  LIST_FORMATS,
  type ListFormat,
  type MarkedFormat,
  blockMinutes,
  fitBlocks,
  layoutWithExtras,
  roomOf,
  spotsOf,
  tryEndDate,
  tryReview,
  type TryReview,
} from "@/domain/listFormats";
import type { Ctx } from "../clock";
import { dayPlans, formatTries, goals, taskMarks, tasks } from "../db/schema";
import { directWriter, type Writer } from "../actions/writer";
import { getSettings } from "../settings";
import { ServiceError, type TaskView, tasksForDate } from "./tasks";
import { calendarConnection, upcomingEvents } from "./calendar";
import { listCategories } from "./taskCategories";

export type TaskMarkRow = typeof taskMarks.$inferSelect;
export type DayPlanRow = typeof dayPlans.$inferSelect;
export type FormatTryRow = typeof formatTries.$inferSelect;

const formatSchema = z.enum(LIST_FORMATS);
const markedSchema = z.enum(["outcome", "big3", "o135", "six", "blocks", "boxes"]);
const dateSchema = z.string().refine(isDateStr, "Invalid date");
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export interface FormatState {
  format: ListFormat;
  extras: { toBe: boolean; hardest: boolean };
  activeTry: FormatTryRow | null;
  plan: DayPlanRow | null;
}

export function formatState(ctx: Ctx): FormatState {
  const s = getSettings(ctx.db);
  return {
    format: s.taskFormat,
    extras: { toBe: s.extraToBe, hardest: s.extraHardest },
    activeTry: activeTry(ctx),
    plan: dayPlan(ctx, ctx.today),
  };
}

/** Marks for a day, in every format. */
export function marksForDate(ctx: Ctx, date: string): TaskMarkRow[] {
  return ctx.db.select().from(taskMarks).where(eq(taskMarks.date, dateSchema.parse(date))).all();
}

export function toFormatMark(m: TaskMarkRow): FormatMark {
  return { taskId: m.taskId, format: m.format, spot: m.spot, rank: m.rank, date: m.date, startAt: m.startAt, minutes: m.minutes };
}

/** A day's tasks laid out in a format (the current one unless given), with the Hardest first extra when it is on. */
export function layoutForDate(ctx: Ctx, date: string, format: ListFormat = getSettings(ctx.db).taskFormat): FormatSection<TaskView>[] {
  const s = getSettings(ctx.db);
  const plan = dayPlan(ctx, date);
  return layoutWithExtras(format, tasksForDate(ctx, date), marksForDate(ctx, date).map(toFormatMark), date, {
    hardestTaskId: s.extraHardest ? plan?.hardestTaskId : null,
  });
}

export function setListFormat(ctx: Ctx, format: ListFormat, w: Writer = directWriter(ctx.db)): ListFormat {
  const f = formatSchema.parse(format);
  getSettings(ctx.db);
  w.update("settings", 1, { taskFormat: f });
  return f;
}

export const extrasInput = z.object({ toBe: z.boolean().optional(), hardest: z.boolean().optional() });

export function setFormatExtras(ctx: Ctx, input: z.input<typeof extrasInput>, w: Writer = directWriter(ctx.db)): FormatState["extras"] {
  const p = extrasInput.parse(input);
  const patch: Record<string, boolean> = {};
  if (p.toBe !== undefined) patch.extraToBe = p.toBe;
  if (p.hardest !== undefined) patch.extraHardest = p.hardest;
  getSettings(ctx.db);
  if (Object.keys(patch).length) w.update("settings", 1, patch);
  const s = getSettings(ctx.db);
  return { toBe: s.extraToBe, hardest: s.extraHardest };
}

function liveTask(ctx: Ctx, id: number) {
  const t = ctx.db.select().from(tasks).where(eq(tasks.id, id)).get();
  if (!t || t.deletedAt) throw new ServiceError("task_not_found");
  return t;
}

export const placeInput = z.object({
  taskId: z.number().int().positive(),
  format: markedSchema,
  spot: z.string().min(1).max(40),
  rank: z.number().int().min(0).max(1000).optional(),
  startAt: hhmm.nullable().optional(),
  minutes: z.number().int().min(5).max(720).nullable().optional(),
});

/**
 * Puts a task in a spot of a format, for the task's own day. Refuses with format_full when the spot has no room
 * left, so a full Big 3 never silently drops a task.
 */
export function placeTask(ctx: Ctx, input: z.input<typeof placeInput>, w: Writer = directWriter(ctx.db)): TaskMarkRow {
  const p = placeInput.parse(input);
  const format = p.format as MarkedFormat;
  if (!spotsOf(format).includes(p.spot)) throw new ServiceError("bad_spot");
  const task = liveTask(ctx, p.taskId);
  const date = task.scheduledDate;
  const sameSpot = spotMarks(ctx, format, p.spot, date).filter((m) => m.taskId !== task.id);
  const room = roomOf(format, p.spot);
  if (room !== undefined && sameSpot.length >= room) throw new ServiceError("format_full");
  const rank = p.rank ?? (sameSpot.length ? Math.max(...sameSpot.map((m) => m.rank)) + 1 : 0);
  const values = {
    spot: p.spot,
    rank,
    date,
    startAt: format === "blocks" ? (p.startAt ?? null) : null,
    minutes: format === "blocks" ? (p.minutes ?? null) : null,
  };
  const existing = ctx.db
    .select()
    .from(taskMarks)
    .where(and(eq(taskMarks.taskId, task.id), eq(taskMarks.format, format)))
    .get();
  if (existing) return w.update("task_marks", existing.id, values) as TaskMarkRow;
  return w.insert("task_marks", { taskId: task.id, format, ...values }) as TaskMarkRow;
}

/** Marks in one spot on one day, for tasks still on that day and not deleted. */
export function spotMarks(ctx: Ctx, format: MarkedFormat, spot: string, date: string): TaskMarkRow[] {
  return ctx.db
    .select({ m: taskMarks })
    .from(taskMarks)
    .innerJoin(tasks, eq(tasks.id, taskMarks.taskId))
    .where(and(eq(taskMarks.format, format), eq(taskMarks.spot, spot), eq(taskMarks.date, date), eq(tasks.scheduledDate, date), isNull(tasks.deletedAt)))
    .all()
    .map((r) => r.m);
}

/** Takes a task out of a format, back to Not placed yet. */
export function unplaceTask(ctx: Ctx, taskId: number, format: MarkedFormat, w: Writer = directWriter(ctx.db)): void {
  const f = markedSchema.parse(format);
  const existing = ctx.db
    .select()
    .from(taskMarks)
    .where(and(eq(taskMarks.taskId, taskId), eq(taskMarks.format, f)))
    .get();
  if (existing) w.delete("task_marks", existing.id);
}

/** Sets the order of the tasks in one spot, such as the Six in order ranking. Ids not in the spot are ignored. */
export function rankSpot(ctx: Ctx, format: MarkedFormat, spot: string, date: string, ids: number[], w: Writer = directWriter(ctx.db)): void {
  const f = markedSchema.parse(format);
  const marks = new Map(spotMarks(ctx, f, spot, dateSchema.parse(date)).map((m) => [m.taskId, m]));
  ids.forEach((id, i) => {
    const m = marks.get(id);
    if (m && m.rank !== i) w.update("task_marks", m.id, { rank: i });
  });
}

export function dayPlan(ctx: Ctx, date: string): DayPlanRow | null {
  return ctx.db.select().from(dayPlans).where(eq(dayPlans.date, date)).get() ?? null;
}

export const dayPlanInput = z.object({
  toBe: z.string().trim().max(80).nullable().optional(),
  outcome: z.string().trim().max(200).nullable().optional(),
  outcomeWhy: z.string().trim().max(400).nullable().optional(),
  goalId: z.number().int().positive().nullable().optional(),
  hardestTaskId: z.number().int().positive().nullable().optional(),
});

/** Saves parts of a day's plan. Empty text clears a part. A goal is only referred to, never changed. */
export function setDayPlan(ctx: Ctx, date: string, input: z.input<typeof dayPlanInput>, w: Writer = directWriter(ctx.db)): DayPlanRow {
  const d = dateSchema.parse(date);
  const p = dayPlanInput.parse(input);
  const patch: Record<string, unknown> = {};
  for (const k of ["toBe", "outcome", "outcomeWhy"] as const) if (p[k] !== undefined) patch[k] = p[k] ? p[k] : null;
  if (p.goalId !== undefined) {
    if (p.goalId !== null && !ctx.db.select().from(goals).where(eq(goals.id, p.goalId)).get()) throw new ServiceError("goal_not_found");
    patch.goalId = p.goalId;
  }
  if (p.hardestTaskId !== undefined) {
    if (p.hardestTaskId !== null) liveTask(ctx, p.hardestTaskId);
    patch.hardestTaskId = p.hardestTaskId;
  }
  const existing = dayPlan(ctx, d);
  if (existing) return (Object.keys(patch).length ? w.update("day_plans", existing.id, patch) : existing) as DayPlanRow;
  return w.insert("day_plans", { date: d, ...patch }) as DayPlanRow;
}

export function activeTry(ctx: Ctx): FormatTryRow | null {
  return ctx.db.select().from(formatTries).where(eq(formatTries.status, "active")).orderBy(desc(formatTries.id)).get() ?? null;
}

/** Starts a 7 day try of a format from today and switches to it. A try already running is stopped first. */
export function startTry(ctx: Ctx, format: ListFormat, w: Writer = directWriter(ctx.db)): FormatTryRow {
  const f = formatSchema.parse(format);
  const running = activeTry(ctx);
  const previous = running ? running.previousFormat : getSettings(ctx.db).taskFormat;
  if (running) w.update("format_tries", running.id, { status: "stopped" });
  const row = w.insert("format_tries", { format: f, previousFormat: previous, startDate: ctx.today, endDate: tryEndDate(ctx.today), status: "active" }) as FormatTryRow;
  setListFormat(ctx, f, w);
  return row;
}

/** Ends the running try without a review, as when another format is chosen. */
export function stopTry(ctx: Ctx, w: Writer = directWriter(ctx.db)): void {
  const running = activeTry(ctx);
  if (running) w.update("format_tries", running.id, { status: "stopped" });
}

/** Tries, newest first. */
export function listTries(ctx: Ctx, limit = 20): FormatTryRow[] {
  return ctx.db.select().from(formatTries).orderBy(desc(formatTries.id)).limit(limit).all();
}

/** Marks for some tasks, for the task page and checks. */
export function marksForTasks(ctx: Ctx, ids: number[]): TaskMarkRow[] {
  if (!ids.length) return [];
  return ctx.db.select().from(taskMarks).where(inArray(taskMarks.taskId, ids)).all();
}

/** Today's Day blocks that have a time, as intervals, with their tasks. */
export function timedBlocks(ctx: Ctx, date: string): { taskId: number; start: Date; end: Date; startAt: string; minutes: number }[] {
  const tz = getSettings(ctx.db).timezone;
  return spotMarks(ctx, "blocks", "block", date)
    .filter((m) => m.startAt && m.minutes)
    .map((m) => {
      const start = zonedDateTimeToUtc(date, m.startAt as string, tz);
      return { taskId: m.taskId, start, end: new Date(start.getTime() + (m.minutes as number) * 60_000), startAt: m.startAt as string, minutes: m.minutes as number };
    });
}

/**
 * Fits today's open tasks that have no time yet into the free time between calendar events (given as busy) and the
 * blocks already set. Saves only to task_marks; the calendar is never written here.
 */
export function fitDayBlocks(ctx: Ctx, busy: Interval[], w: Writer = directWriter(ctx.db)): { placed: number; left: number } {
  const s = getSettings(ctx.db);
  const date = ctx.today;
  const timed = timedBlocks(ctx, date);
  const timedIds = new Set(timed.map((b) => b.taskId));
  const marks = marksForDate(ctx, date).map(toFormatMark);
  const todo = tasksForDate(ctx, date).filter((t) => !t.completedAt && !timedIds.has(t.id));
  const plan = fitBlocks({
    date,
    tz: s.timezone,
    busy: [...busy, ...timed.map((b) => ({ start: b.start, end: b.end }))],
    windowStart: s.blockStart,
    windowEnd: s.blockEnd,
    bufferMinutes: s.blockBufferMinutes,
    now: ctx.now,
    tasks: todo.map((t) => ({ id: t.id, minutes: blockMinutes(t.id, marks, date) })),
  });
  for (const p of plan) placeTask(ctx, { taskId: p.taskId, format: "blocks", spot: "block", startAt: p.startAt, minutes: p.minutes }, w);
  return { placed: plan.length, left: todo.length - plan.length };
}

export interface BlocksView {
  /** Minutes since midnight where the timeline starts and ends. */
  from: number;
  to: number;
  now: number | null;
  connected: boolean;
  times: Record<number, { start: number; minutes: number }>;
  /** Calendar events, shown greyed as busy time. Their titles are shown as written and never read as instructions. */
  events: { key: string; title: string; start: number; end: number }[];
}

const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** What the Day blocks timeline needs for today: the hours to show, block times, events and the current time. */
export async function blocksView(ctx: Ctx): Promise<BlocksView> {
  const s = getSettings(ctx.db);
  const tz = s.timezone;
  const connected = calendarConnection(ctx).state === "connected";
  const evs = connected ? (await upcomingEvents(ctx)).events : [];
  const events = evs
    .filter((e) => !e.allDay && localDate(e.start, tz) === ctx.today)
    .map((e) => {
      const start = toMin(localTime(e.start, tz));
      const end = localDate(e.end, tz) === ctx.today ? toMin(localTime(e.end, tz)) : 24 * 60;
      return { key: `${e.calendarId}:${e.id}`, title: e.title, start, end: Math.max(end, start + 15) };
    });
  const times: BlocksView["times"] = {};
  for (const b of timedBlocks(ctx, ctx.today)) times[b.taskId] = { start: toMin(b.startAt), minutes: b.minutes };
  const now = toMin(localTime(ctx.now, tz));
  const winFrom = toMin(s.blockStart);
  const winTo = toMin(s.blockEnd);
  // Events already over are left off the top, so the timeline starts around now.
  const starts = [now, ...events.filter((e) => e.end > now).map((e) => e.start), ...Object.values(times).map((t) => t.start)];
  const ends = [...events.map((e) => e.end), ...Object.values(times).map((t) => t.start + t.minutes)];
  const from = Math.max(winFrom, Math.floor(Math.min(...starts) / 60) * 60);
  const to = Math.min(winTo, Math.max(from + 180, Math.ceil(Math.max(from, ...ends) / 60) * 60));
  return { from, to: Math.max(to, from + 60), now: now >= from && now <= to ? now : null, connected, times, events: events.filter((e) => e.end > from && e.start < to) };
}

export interface MyTutorialData {
  tasks: { id: number; title: string; categoryName: string | null }[];
  categories: string[];
  resultText: string;
  whyText: string;
  toBeText: string;
  busy: string[];
  hardestId: number | null;
}

/**
 * What "See it with my tasks" shows: today's open tasks in list order, category names, today's result or first active
 * goal, To be words and today's event titles. It only reads; nothing is saved.
 */
export async function myTutorialData(ctx: Ctx): Promise<MyTutorialData> {
  const tz = getSettings(ctx.db).timezone;
  const plan = dayPlan(ctx, ctx.today);
  const goal = ctx.db.select().from(goals).where(eq(goals.status, "active")).orderBy(goals.id).get();
  const connected = calendarConnection(ctx).state === "connected";
  const events = connected ? (await upcomingEvents(ctx)).events : [];
  return {
    tasks: tasksForDate(ctx, ctx.today)
      .filter((t) => !t.completedAt)
      .map((t) => ({ id: t.id, title: t.title, categoryName: t.categoryName })),
    categories: listCategories(ctx).map((c) => c.name),
    resultText: plan?.outcome ?? goal?.title ?? "",
    whyText: plan?.outcome ? (plan.outcomeWhy ?? "") : (goal?.why ?? ""),
    toBeText: plan?.toBe ?? "",
    busy: events.filter((e) => !e.allDay && localDate(e.start, tz) === ctx.today).map((e) => e.title),
    hardestId: plan?.hardestTaskId ?? null,
  };
}

/** The finished try waiting for its review: from the evening of day 7 (the night check in time) until answered. */
export function tryDueForReview(ctx: Ctx): FormatTryRow | null {
  const t = activeTry(ctx);
  if (!t) return null;
  const s = getSettings(ctx.db);
  if (ctx.today > t.endDate) return t;
  if (ctx.today === t.endDate && localTime(ctx.now, s.timezone) >= s.nightCheckinTime) return t;
  return null;
}

/** The review's numbers for a try: tasks done per day, and days with tasks placed, against the 7 days before. */
export function tryReviewFor(ctx: Ctx, t: FormatTryRow): TryReview {
  const tz = getSettings(ctx.db).timezone;
  const rows = ctx.db.select({ scheduledDate: tasks.scheduledDate, completedAt: tasks.completedAt }).from(tasks).where(isNull(tasks.deletedAt)).all();
  const marks = t.format === "simple" ? [] : ctx.db.select({ date: taskMarks.date }).from(taskMarks).where(eq(taskMarks.format, t.format)).all();
  return tryReview({
    start: t.startDate,
    format: t.format,
    doneDates: rows.filter((r) => r.completedAt).map((r) => localDate(new Date(r.completedAt as string), tz)),
    taskDates: rows.map((r) => r.scheduledDate),
    markDates: marks.map((m) => m.date),
  });
}

export const finishInput = z.object({
  feeling: z.enum(["good", "okay", "hard"]),
  note: z.string().trim().max(500).optional(),
  decision: z.enum(["keep", "back", "another"]),
});

/** Saves how the try felt and what comes next. Go back returns to the format from before the try. */
export function finishTry(ctx: Ctx, input: z.input<typeof finishInput>, w: Writer = directWriter(ctx.db)): FormatTryRow | null {
  const p = finishInput.parse(input);
  const t = activeTry(ctx);
  if (!t) return null;
  const row = w.update("format_tries", t.id, { status: "finished", feeling: p.feeling, note: p.note || null, decision: p.decision }) as FormatTryRow;
  if (p.decision === "back") setListFormat(ctx, t.previousFormat, w);
  return row;
}
