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

/** Creates today's check in of this kind once. Returns null if it already exists. */
export async function createCheckin(ctx: Ctx, kind: CheckinKind, llm: LlmClient | null) {
  const existing = getCheckin(ctx, kind, ctx.today);
  if (existing) return null;
  const content = await renderCheckin(await gatherFacts(ctx, kind), kind, llm);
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
