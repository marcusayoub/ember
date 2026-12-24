// The reply tool: Ember ends each message by calling it with a list of blocks. The model only names things
// (a statistic, some habits, a library item). This file fills in every number, name, state and link from the
// database, so a block can never show something the data does not hold.
import type Anthropic from "@anthropic-ai/sdk";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { copy } from "@/copy";
import { formatDate } from "@/domain/dates";
import { falseClaims, withoutClaims } from "@/domain/honesty";
import type { PlanStep, ReplyBlock, ReplyLink, ReplyRow, StatTile } from "@/domain/replyBlocks";
import { cleanAgentText } from "@/domain/textClean";
import type { Ctx } from "@/server/clock";
import { libraryItems } from "@/server/db/schema";
import { listHabits } from "@/server/services/habits";
import { healthDays } from "@/server/services/health";
import { formatMinutes } from "@/copy";
import { openTasks, tasksForDate } from "@/server/services/tasks";
import { listWorkouts } from "@/server/services/workouts";
import { AVOIDANCE_THRESHOLD } from "@/domain/rollover";
import { matchByName } from "./match";
import { habitStats, healthStats, taskStats, trainingStats } from "./toolsets/stats";

export const REPLY_TOOL = "reply";

const days = z
  .union([z.literal(7), z.literal(30), z.literal(90)])
  .optional()
  .describe("7, 30 or 90; default 30");

const STATS = [
  "habits_overall",
  "habit_consistency",
  "habit_streak",
  "habit_total",
  "tasks_done",
  "tasks_open_today",
  "workouts",
  "training_volume",
  "lift_top_weight",
  "lift_last",
  "sleep",
  "hrv",
  "resting_hr",
  "strain",
  "last_night_sleep",
  "today_hrv",
  "today_resting_hr",
] as const;

// Unknown keys are dropped, so a number the model adds to a tile never reaches the screen.
const tileSchema = z.object({
  stat: z.enum(STATS),
  days,
  habit: z.string().max(100).optional().describe("Needed for habit_consistency, habit_streak and habit_total"),
  exercise: z.string().max(100).optional().describe("Needed for lift_top_weight and lift_last"),
});

const text = (max: number) => z.string().trim().min(1).max(max);

/** The list format tutorials Ember can link to; the same keys as the tutorial pages. */
const TUTORIALS = ["simple", "outcome", "big3", "o135", "six", "blocks", "boxes", "toBe", "hardest"] as const;
const PAGES = ["habits", "tasks", "goals", "train", "health", "journal", "library", "calendar", "activity", "settings"] as const;
const PAGE_HREF: Record<(typeof PAGES)[number], string> = {
  habits: "/habits",
  tasks: "/tasks",
  goals: "/goals",
  train: "/train",
  health: "/train/health",
  journal: "/journal",
  library: "/library",
  calendar: "/calendar",
  activity: "/activity",
  settings: "/settings",
};

const blockSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("line"), text: text(600) }),
  z.object({ type: z.literal("stats"), tiles: z.array(tileSchema).min(1).max(4) }),
  z.object({
    type: z.literal("rows"),
    kind: z.enum(["habits", "tasks", "workouts"]),
    names: z.array(text(100)).max(8).optional().describe("Items by name. Leave out for today's habits, today's tasks or recent workouts"),
  }),
  z.object({
    type: z.literal("plan"),
    steps: z
      .array(z.object({ time: z.string().regex(/^([01]?\d|2[0-3]):[0-5]\d$/).optional().describe("24 hour time, such as 14:30"), text: text(200) }))
      .min(1)
      .max(10),
  }),
  z.object({ type: z.literal("tip"), text: text(300) }),
  z.object({ type: z.literal("choices"), options: z.array(text(40)).min(1).max(3) }),
  z.object({
    type: z.literal("links"),
    items: z
      .array(z.union([z.object({ library: z.number().int().positive() }), z.object({ page: z.enum(PAGES) }), z.object({ tutorial: z.enum(TUTORIALS) })]))
      .min(1)
      .max(5),
  }),
]);

export const replyInputSchema = z.object({ blocks: z.array(blockSchema).min(1).max(8) });
export type ReplyInput = z.infer<typeof replyInputSchema>;
type Tile = z.infer<typeof tileSchema>;

const DESCRIPTION = `Shows your reply to the person. Call it once at the end of every message, after your other tools have returned. The blocks are drawn in the chat in this order:
line: one or two short sentences. Start every reply with one.
stats: up to 4 number tiles. Name each statistic and the app fills in the real number, so never write a number for a tile. habits_overall is all habits together; habit_consistency, habit_streak and habit_total need habit; lift_top_weight and lift_last need exercise; sleep, hrv, resting_hr and strain are Whoop averages; last_night_sleep, today_hrv and today_resting_hr are this morning's values. Pick the tile that answers the exact question.
rows: habits, tasks or workouts shown with their real state, which the person can tap. Name the items, or leave names out for today's habits, today's tasks or recent workouts.
plan: ordered steps with optional 24 hour times. Only when asked to plan or order something. It saves nothing.
tip: one short coaching line.
choices: up to 3 short follow ups the person might tap, worded as they would say them, such as Plan my day.
links: library items by id from search_library, app pages, or a list format's tutorial.`;

export function replyToolDefinition(): Anthropic.Tool {
  const schema = z.toJSONSchema(replyInputSchema) as Record<string, unknown>;
  delete schema.$schema;
  return { name: REPLY_TOOL, description: DESCRIPTION, input_schema: schema as Anthropic.Tool.InputSchema };
}

const pct = copy.habits.consistency.pct;
const b = copy.ember.blocks;

type Data = Record<string, unknown> & { missing?: string; ambiguous?: string[] };
const usable = (d: Data) => !d.missing && !d.ambiguous;

/** One tile from the same numbers get_stats gives, or null when the data is not there. */
function resolveTile(ctx: Ctx, t: Tile): StatTile | null {
  const range = t.days ?? 30;
  switch (t.stat) {
    case "habits_overall": {
      const d = habitStats(ctx, range, undefined) as Data & { overallPercent?: number | null; previousPeriodPercent?: number | null };
      if (d.overallPercent === null || d.overallPercent === undefined) return null;
      const prev = d.previousPeriodPercent;
      return {
        label: b.allHabits(range),
        value: pct(d.overallPercent),
        change: prev === null || prev === undefined ? undefined : copy.habits.consistency.change(d.overallPercent - prev, range),
      };
    }
    case "habit_consistency":
    case "habit_streak":
    case "habit_total": {
      if (!t.habit) return null;
      const d = habitStats(ctx, range, t.habit) as Data & { habits?: Array<Record<string, unknown>> };
      const h = usable(d) ? d.habits?.[0] : undefined;
      if (!h) return null;
      const name = String(h.name);
      if (t.stat === "habit_consistency") {
        if (h.consistencyPercent === null || !h.outOf) return null;
        return { label: b.habitRange(name, range), value: pct(Number(h.consistencyPercent)), detail: b.doneOf(Number(h.done), Number(h.outOf), String(h.counts).includes("week")) };
      }
      if (t.stat === "habit_streak") {
        if (h.currentStreak === null || h.streakUnit === null) return null;
        const unit = h.streakUnit as "days" | "weeks";
        return { label: b.streak(name), value: b.streakValue(Number(h.currentStreak), unit), detail: b.best(Number(h.bestStreak), unit) };
      }
      if (h.totalInRange === undefined) return null;
      return { label: b.habitRange(name, range), value: b.amount(Number(h.totalInRange), (h.unit as string | null) ?? null), detail: b.daysLogged(Number(h.daysLoggedInRange)) };
    }
    case "tasks_done": {
      const d = taskStats(ctx, range);
      return { label: b.tasksDone(range), value: String(d.doneInRange), detail: b.ofPlanned(d.scheduledInRange) };
    }
    case "tasks_open_today": {
      const d = taskStats(ctx, range);
      return { label: b.openToday, value: String(d.openToday), detail: d.openLater ? b.openLater(d.openLater) : undefined };
    }
    case "workouts":
    case "training_volume": {
      const d = trainingStats(ctx, range, undefined) as Data & { workoutsInRange?: number; daysTrainedInRange?: number; volumeInRange?: number; workingSetsInRange?: number; unit: string };
      if (!usable(d)) return null;
      if (t.stat === "workouts") return { label: b.workouts(range), value: String(d.workoutsInRange ?? 0), detail: b.daysTrained(d.daysTrainedInRange ?? 0) };
      if (!d.workingSetsInRange) return null;
      return { label: b.volume(range), value: b.weight(d.volumeInRange ?? 0, d.unit), detail: b.workingSets(d.workingSetsInRange) };
    }
    case "lift_top_weight":
    case "lift_last": {
      if (!t.exercise) return null;
      type Lift = {
        exercise: string;
        heaviestWorkingWeightInRange: number | null;
        bestEstimatedOneRepMaxInRange: number | null;
        lastSession: { date: string; sets: Array<{ reps: number; weight: number }> } | null;
      };
      const d = trainingStats(ctx, range, t.exercise) as Data & { lifts?: Lift[]; unit: string };
      const lift = usable(d) ? d.lifts?.[0] : undefined;
      if (!lift) return null;
      if (t.stat === "lift_top_weight") {
        if (lift.heaviestWorkingWeightInRange === null) return null;
        return {
          label: b.heaviest(lift.exercise, range),
          value: b.weight(lift.heaviestWorkingWeightInRange, d.unit),
          detail: lift.bestEstimatedOneRepMaxInRange ? b.estimatedMax(lift.bestEstimatedOneRepMaxInRange, d.unit) : undefined,
        };
      }
      const last = lift.lastSession;
      if (!last?.sets.length) return null;
      const top = Math.max(...last.sets.map((s) => s.weight));
      const reps = new Set(last.sets.map((s) => s.reps));
      return { label: b.lastTime(lift.exercise), value: b.weight(top, d.unit), detail: b.lastSets(last.date, last.sets.length, reps.size === 1 ? (last.sets[0]?.reps ?? null) : null) };
    }
    case "sleep":
    case "hrv":
    case "resting_hr":
    case "strain": {
      const d = healthStats(ctx, range) as Data & { averageSleep?: string | null; averageHrvMs?: number | null; averageRestingHr?: number | null; averageStrain?: number | null };
      if (!usable(d)) return null;
      if (t.stat === "sleep") return d.averageSleep ? { label: b.sleep(range), value: d.averageSleep, detail: b.perNight } : null;
      if (t.stat === "hrv") return d.averageHrvMs === null || d.averageHrvMs === undefined ? null : { label: b.hrv(range), value: b.ms(d.averageHrvMs) };
      if (t.stat === "resting_hr") return d.averageRestingHr === null || d.averageRestingHr === undefined ? null : { label: b.restingHr(range), value: b.bpm(d.averageRestingHr) };
      return d.averageStrain === null || d.averageStrain === undefined ? null : { label: b.strain(range), value: String(d.averageStrain) };
    }
    case "last_night_sleep":
    case "today_hrv":
    case "today_resting_hr": {
      // This morning's Whoop day, scored; an older day is not last night.
      const day = healthDays(ctx, 1).find((x) => x.date === ctx.today && x.scoreState === "scored");
      if (!day) return null;
      if (t.stat === "last_night_sleep") return day.sleepMinutes === null ? null : { label: b.lastNight, value: formatMinutes(day.sleepMinutes) };
      if (t.stat === "today_hrv") return day.hrvMs === null ? null : { label: b.hrvToday, value: b.ms(day.hrvMs) };
      return day.restingHr === null ? null : { label: b.restingHrToday, value: b.bpm(day.restingHr) };
    }
  }
}

/** Picks named items, keeping the order the model gave; names that match nothing, or more than one thing, are left out. */
function pickNamed<T extends { name: string }>(names: string[] | undefined, all: T[], fallback: T[]): T[] {
  if (!names?.length) return fallback;
  const out: T[] = [];
  for (const n of names) {
    const m = matchByName(n, all);
    if (m.kind === "match" && !out.includes(m.item)) out.push(m.item);
  }
  return out;
}

function habitRows(ctx: Ctx, names?: string[]): ReplyRow[] {
  const all = listHabits(ctx);
  const dueToday = all.filter((h) => h.streak.today.due && !h.streak.today.paused);
  return pickNamed(names, all, dueToday).map((h) => {
    const t = h.streak.today;
    const measured = h.version.kind === "measured";
    const state = t.paused ? b.row.paused : t.complete ? b.row.done : !t.due ? b.row.notDue : measured && t.amount > 0 ? b.row.progress(t.amount, t.target, h.version.unit ?? null) : b.row.toDo;
    return { label: h.name, state, done: t.complete, href: `/habits/${h.id}` };
  });
}

function taskRows(ctx: Ctx, names?: string[]): ReplyRow[] {
  const today = tasksForDate(ctx, ctx.today);
  const pool = [...today, ...openTasks(ctx).filter((t) => !today.some((x) => x.id === t.id))].map((t) => ({ ...t, name: t.title }));
  const fallback = pool.filter((t) => t.scheduledDate === ctx.today);
  return pickNamed(names, pool, fallback).map((t) => {
    const done = Boolean(t.completedAt);
    const state = done
      ? b.row.done
      : t.rolloverCount >= AVOIDANCE_THRESHOLD
        ? b.row.putOff(t.rolloverCount)
        : t.scheduledDate === ctx.today
          ? b.row.today
          : b.row.on(formatDate(t.scheduledDate));
    return { label: t.title, state, done, href: `/tasks/${t.id}` };
  });
}

function workoutRows(ctx: Ctx, names?: string[]): ReplyRow[] {
  const recent = listWorkouts(ctx, { to: ctx.today, limit: 30 }).map((w) => ({
    ...w,
    name: w.title || w.exercises.map((e) => e.exercise.name).slice(0, 3).join(", "),
  }));
  let picked = recent.slice(0, 5);
  if (names?.length) {
    // A name can be the saved workout's title or an exercise in it: the latest workout that matches.
    picked = [];
    for (const n of names) {
      const hit = recent.find((w) => matchByName(n, [{ name: w.name }, ...w.exercises.map((e) => ({ name: e.exercise.name }))]).kind === "match");
      if (hit && !picked.includes(hit)) picked.push(hit);
    }
  }
  return picked.map((w) => ({
    label: w.name || formatDate(w.date),
    state: b.row.sets(formatDate(w.date), w.exercises.reduce((n, e) => n + e.sets.filter((s) => !s.isWarmup).length, 0)),
    done: true,
    href: `/train/${w.id}`,
  }));
}

function resolveLinks(ctx: Ctx, items: Array<{ library: number } | { page: (typeof PAGES)[number] } | { tutorial: (typeof TUTORIALS)[number] }>): ReplyLink[] {
  const out: ReplyLink[] = [];
  for (const it of items) {
    if ("tutorial" in it) out.push({ label: copy.formats.tutorialLink(copy.formats.names[it.tutorial]), href: `/tasks/formats/${it.tutorial}` });
    else if ("page" in it) out.push({ label: b.pages[it.page], href: PAGE_HREF[it.page] });
    else {
      const row = ctx.db.select({ id: libraryItems.id, title: libraryItems.title }).from(libraryItems).where(eq(libraryItems.id, it.library)).get();
      // A saved source's title is shown as written.
      if (row) out.push({ label: row.title, href: `/library/${row.id}` });
    }
  }
  return out;
}

const clean = (s: string) => cleanAgentText(s).replace(/\n+/g, " ").trim();

/** Turns the model's blocks into what the chat shows. Blocks with nothing real to show are left out. */
export function resolveBlocks(ctx: Ctx, input: ReplyInput): ReplyBlock[] {
  const out: ReplyBlock[] = [];
  let leftOut = false;
  for (const block of input.blocks) {
    switch (block.type) {
      case "line": {
        for (const line of cleanAgentText(block.text).split("\n")) if (line.trim()) out.push({ type: "line", text: line.trim() });
        break;
      }
      case "tip": {
        // Two sentences stay on two lines, so a full stop taken out never runs them together.
        const t = cleanAgentText(block.text).trim();
        if (t) out.push({ type: "tip", text: t });
        break;
      }
      case "stats": {
        const tiles = block.tiles.map((t) => resolveTile(ctx, t));
        if (tiles.some((t) => !t)) leftOut = true;
        const real = tiles.filter((t): t is StatTile => t !== null);
        if (real.length) out.push({ type: "stats", tiles: real });
        break;
      }
      case "rows": {
        const rows = block.kind === "habits" ? habitRows(ctx, block.names) : block.kind === "tasks" ? taskRows(ctx, block.names) : workoutRows(ctx, block.names);
        if (rows.length) out.push({ type: "rows", kind: block.kind, rows: rows.slice(0, 8) });
        break;
      }
      case "plan": {
        const steps: PlanStep[] = block.steps.map((s) => ({ time: s.time ? s.time.replace(/^0(\d)/, "$1") : undefined, text: clean(s.text) })).filter((s) => s.text);
        if (steps.length) out.push({ type: "plan", steps });
        break;
      }
      case "choices": {
        const options = [...new Set(block.options.map(clean).filter(Boolean))].slice(0, 3);
        if (options.length) out.push({ type: "choices", options });
        break;
      }
      case "links": {
        const items = resolveLinks(ctx, block.items);
        if (items.length) out.push({ type: "links", items });
        break;
      }
    }
  }
  if (leftOut) out.push({ type: "line", text: b.noData });
  // Choices sit at the end, where the thumb is.
  return [...out.filter((x) => x.type !== "choices"), ...out.filter((x) => x.type === "choices")];
}

/**
 * Never says something was saved unless it was: with nothing saved, sentences in lines and tips that claim a change
 * are taken out, and a plain note says nothing was saved.
 */
export function honestBlocks(blocks: ReplyBlock[], saved: string[], confirms: number, draft = false): { blocks: ReplyBlock[]; corrected?: true } {
  if (saved.length > 0) return { blocks };
  // With a draft waiting, sentences like "I put the receipts first" describe the plan, so they stay and a note says nothing changed yet.
  if (draft) {
    const claims = blocks.some((b) => (b.type === "line" || b.type === "tip") && falseClaims(b.text).length > 0);
    if (!claims) return { blocks };
    const at = blocks.reduce((last, x, i) => (x.type === "line" ? i + 1 : last), 0);
    const noteBlocks = copy.ember.draftWaiting.split("\n").map((t) => ({ type: "line" as const, text: t }));
    return { blocks: [...blocks.slice(0, at), ...noteBlocks, ...blocks.slice(at)], corrected: true };
  }
  let removedAny = false;
  const kept: ReplyBlock[] = [];
  for (const block of blocks) {
    if (block.type !== "line" && block.type !== "tip") {
      kept.push(block);
      continue;
    }
    const { reply, removed } = withoutClaims(block.text);
    if (removed.length) removedAny = true;
    for (const line of reply.split("\n")) if (line.trim()) kept.push({ ...block, text: line.trim() });
  }
  if (!removedAny) return { blocks };
  const note = confirms > 0 ? copy.ember.needsConfirm : copy.ember.notSaved;
  // The note goes after the last line, before any tiles or rows.
  const at = kept.reduce((last, x, i) => (x.type === "line" ? i + 1 : last), 0);
  const noteBlocks = note.split("\n").map((t) => ({ type: "line" as const, text: t }));
  return { blocks: [...kept.slice(0, at), ...noteBlocks, ...kept.slice(at)], corrected: true };
}
