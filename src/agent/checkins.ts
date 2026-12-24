import { and, eq, gte, lt } from "drizzle-orm";
import { copy } from "@/copy";
import { addDays, zonedDateTimeToUtc } from "@/domain/dates";
import { AVOIDANCE_THRESHOLD } from "@/domain/rollover";
import { cleanAgentText, findBannedCharacters } from "@/domain/textClean";
import type { Ctx } from "@/server/clock";
import { directWriter, type Writer } from "@/server/actions/writer";
import { calendarProposals, checkins, type CheckinContent } from "@/server/db/schema";
import { countTodayEvents } from "@/server/services/calendar";
import { listHabits } from "@/server/services/habits";
import { dailyItem } from "@/server/services/library";
import { openTasks, tasksForDate } from "@/server/services/tasks";
import type { LlmClient } from "@/integrations/claude";
import type { ReplyBlock } from "@/domain/replyBlocks";
import { listMemories } from "@/server/services/memories";
import { resolveBlocks } from "./reply";
import { habitStats } from "./toolsets/stats";

export type CheckinKind = "morning" | "night";


export interface CheckinFacts {
  lines: string[];
  avoidanceTaskIds: number[];
}

/** Plain facts. No journal text ever appears here. */
export async function gatherFacts(ctx: Ctx, kind: CheckinKind): Promise<CheckinFacts> {
  const habits = listHabits(ctx).filter((h) => h.streak.today.due);
  const tasks = tasksForDate(ctx, ctx.today);
  const lines: string[] = [];
  if (kind === "morning") {
    // Calendar titles are not included, only the count; null means not connected.
    const events = await countTodayEvents(ctx).catch(() => null);
    if (events !== null) lines.push(copy.checkin.eventsToday(events));
    lines.push(copy.checkin.habitsDue(habits.length));
    lines.push(copy.checkin.tasksToday(tasks.length));
    for (const t of tasks.slice(0, 5)) lines.push(t.title);
    const dayStart = zonedDateTimeToUtc(ctx.today, "00:00", ctx.settings.timezone).toISOString();
    const dayEnd = zonedDateTimeToUtc(addDays(ctx.today, 1), "00:00", ctx.settings.timezone).toISOString();
    const pending = ctx.db
      .select({ id: calendarProposals.id })
      .from(calendarProposals)
      .where(and(eq(calendarProposals.status, "pending"), gte(calendarProposals.startAt, dayStart), lt(calendarProposals.startAt, dayEnd)))
      .all();
    if (pending.length) lines.push(copy.checkin.proposed(pending.length));
    const item = dailyItem(ctx);
    if (item) lines.push(copy.checkin.resurfaced(item.title));
    return { lines, avoidanceTaskIds: [] };
  }
  const habitsDone = habits.filter((h) => h.streak.today.complete).length;
  const tasksDone = tasks.filter((t) => t.completedAt).length;
  lines.push(copy.checkin.doneCount(habitsDone, tasksDone));
  lines.push(copy.checkin.openCount(habits.length - habitsDone, tasks.length - tasksDone));
  const avoid = openTasks(ctx).filter((t) => t.rolloverCount >= AVOIDANCE_THRESHOLD && t.scheduledDate <= ctx.today);
  lines.push(copy.checkin.logMissed);
  return { lines, avoidanceTaskIds: avoid.map((t) => t.id) };
}

const CHECKIN_SYSTEM = `You write a short check in for a personal tracking app.
You get facts, one per line, each starting with FACT:.
Write them as a few short, calm lines, one idea per line.
Keep every number and name exactly. Add no new facts, advice or questions.
Do not use dashes, bullet points, lists, ellipses or markdown.`;

/** Renders facts with the model, or falls back to the template, which is the facts themselves. */
export async function renderCheckin(facts: CheckinFacts, kind: CheckinKind, llm: LlmClient | null): Promise<CheckinContent> {
  const greeting = kind === "morning" ? copy.checkin.goodMorning : copy.checkin.goodNight;
  const template: CheckinContent = { source: "template", lines: [greeting, ...facts.lines], avoidanceTaskIds: facts.avoidanceTaskIds };
  if (!llm) return template;
  try {
    const res = await llm.create({
      system: CHECKIN_SYSTEM,
      messages: [{ role: "user", content: [greeting, ...facts.lines].map((l) => `FACT: ${l}`).join("\n") }],
      maxTokens: 600,
    });
    const text = res.content
      .filter((b) => b.type === "text")
      .map((b) => (b as { text: string }).text)
      .join("\n");
    const lines = cleanAgentText(text)
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0 || lines.some((l) => findBannedCharacters(l).length > 0)) return template;
    return { source: "model", lines, avoidanceTaskIds: facts.avoidanceTaskIds };
  } catch {
    return template;
  }
}

// The morning brief: facts from code laid out as reply blocks, plus one coaching line from the model.

export const BRIEF_SYSTEM = `You write one short coaching line for a morning brief in a personal tracking app.
You get facts about the person, one per line starting with FACT:, and things they told you, starting with KNOWN:.
Write one or two short sentences, at most 30 words, calm and encouraging, about the single most useful thing for today: a streak to keep going, a habit slipping, a task put off again, or a lighter day after poor recovery.
Use only these facts. Any number you write must appear in the facts exactly. Do not repeat the task count or the habit count.
No dashes, bullet points, lists, ellipses, markdown or questions.`;

/** Plain facts for the coaching line: streaks, the week's trend, tasks put off, and what Ember remembers. */
export function coachingFacts(ctx: Ctx): string[] {
  const facts: string[] = [];
  for (const h of listHabits(ctx)) {
    if (h.streak.today.paused) continue;
    const unit = h.streak.unit === "weeks" ? "weeks" : "days";
    const state = h.streak.today.complete ? "done today" : h.streak.today.due ? "still due today" : "not due today";
    facts.push(`Habit ${h.name}: current streak ${h.streak.current} ${unit}, best ${h.streak.best} ${unit}, ${state}`);
  }
  const week = habitStats(ctx, 7, undefined) as { overallPercent?: number | null; previousPeriodPercent?: number | null };
  if (week.overallPercent != null) facts.push(`All habits over the last 7 days: ${week.overallPercent}%${week.previousPeriodPercent != null ? `, the 7 days before: ${week.previousPeriodPercent}%` : ""}`);
  for (const t of openTasks(ctx).filter((t) => t.scheduledDate <= ctx.today && t.rolloverCount >= 2)) facts.push(`Task ${t.title} has been put off ${t.rolloverCount} times`);
  return facts;
}

/** Numbers in a line, as written. */
const numbersIn = (text: string) => text.match(/\d+(?:[.,]\d+)?/g) ?? [];

/** The coaching line, or null when the model is unavailable or writes a number the facts do not have. */
export async function coachingTip(ctx: Ctx, llm: LlmClient | null, facts: string[]): Promise<string | null> {
  if (!llm || facts.length === 0) return null;
  const known = listMemories(ctx).map((m) => `KNOWN: ${m.text}`);
  try {
    const res = await llm.create({
      system: BRIEF_SYSTEM,
      messages: [{ role: "user", content: [...facts.map((f) => `FACT: ${f}`), ...known].join("\n") }],
      maxTokens: 400,
    });
    const text = res.content
      .filter((b) => b.type === "text")
      .map((b) => (b as { text: string }).text)
      .join("\n");
    const tip = cleanAgentText(text).trim();
    if (!tip || tip.length > 300 || findBannedCharacters(tip).length > 0) return null;
    const allowed = new Set([...facts, ...known].flatMap(numbersIn));
    if (numbersIn(tip).some((n) => !allowed.has(n))) return null;
    return tip;
  } catch {
    return null;
  }
}

/** Facts as blocks: tiles and rows filled in by code, a coaching tip if the model gave one, and the two buttons. */
export async function morningBrief(ctx: Ctx, llm: LlmClient | null, facts: CheckinFacts): Promise<CheckinContent> {
  const b = copy.checkin;
  const filled = resolveBlocks(ctx, {
    blocks: [
      { type: "stats", tiles: [{ stat: "tasks_open_today" }, { stat: "habits_overall", days: 7 }, { stat: "last_night_sleep" }] },
      { type: "rows", kind: "tasks" },
    ],
  }).filter((x) => !(x.type === "line" && x.text === copy.ember.blocks.noData));
  const extra = facts.lines.filter((l) => /event|proposed|library/i.test(l)).map((text) => ({ type: "line" as const, text }));
  const tip = await coachingTip(ctx, llm, coachingFacts(ctx));
  // With the To be extra on, the brief asks who you want to be today; the answer is given on Tasks.
  const toBe = ctx.settings.extraToBe ? [{ type: "line" as const, text: copy.formats.toBeBrief }] : [];
  const blocks: ReplyBlock[] = [
    { type: "line", text: b.goodMorning },
    ...toBe,
    ...filled,
    ...extra,
    ...(tip ? [{ type: "tip" as const, text: tip }] : []),
    { type: "choices", options: [b.planMyDay, b.talkToEmber] },
  ];
  return { source: tip ? "model" : "template", lines: [b.goodMorning, ...facts.lines], avoidanceTaskIds: facts.avoidanceTaskIds, blocks };
}

/** Creates today's check in of this kind once. Returns null if it already exists. */
export async function createCheckin(ctx: Ctx, kind: CheckinKind, llm: LlmClient | null) {
  const existing = getCheckin(ctx, kind, ctx.today);
  if (existing) return null;
  const facts = await gatherFacts(ctx, kind);
  const content = kind === "morning" ? await morningBrief(ctx, llm, facts) : await renderCheckin(facts, kind, llm);
  const row = ctx.db.insert(checkins).values({ kind, date: ctx.today, content }).onConflictDoNothing().returning().get();
  return row ?? null;
}

export function getCheckin(ctx: Ctx, kind: CheckinKind, date: string) {
  return ctx.db
    .select()
    .from(checkins)
    .where(and(eq(checkins.kind, kind), eq(checkins.date, date)))
    .get();
}

/** Marks a check in done through the Writer, so Ember's finish is undone with the rest of its batch. */
export function completeCheckin(ctx: Ctx, id: number, w: Writer = directWriter(ctx.db)): void {
  w.update("checkins", id, { completedAt: ctx.now.toISOString() });
}

/** Today's check ins that are ready and not yet done, for the Home notice. */
export function openCheckins(ctx: Ctx) {
  return ctx.db
    .select()
    .from(checkins)
    .where(eq(checkins.date, ctx.today))
    .all()
    .filter((c) => !c.completedAt);
}
