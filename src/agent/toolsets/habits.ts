// Ember's habit and goal tools. Each calls the same service the Habits and Goals pages call.
import { act, card, when } from "../cards";
import { z } from "zod";
import { copy } from "@/copy";
import type { Ctx } from "@/server/clock";
import { LIFE_AREAS } from "@/server/db/schema";
import {
  createGoal,
  createMilestone,
  deleteMilestone,
  listGoals,
  setMilestoneAchieved,
  updateGoal,
  updateMilestone,
} from "@/server/services/goals";
import { findGroupByName, listGroups } from "@/server/services/habitGroups";
import { clearHabitDay, createHabit, listHabits, pauseHabit, resumeHabit, setHabitStatus, updateHabit, type HabitView } from "@/server/services/habits";
import { ServiceError } from "@/server/services/tasks";
import { dateField, defineTool, parseDate, pick, registerTool, type AgentTool, type ToolOutcome } from "../tools";

const area = z.enum(LIFE_AREAS);
const group = z.string().min(1).max(60).describe("One of the user's habit groups, by name, as get_habits lists them. Never invent one.");
const note = z.string().max(140).describe("A short line shown under the habit's name");

/** The user's group by name. Ember never creates a group: an unknown name becomes a question listing the real ones. */
function groupFor(ctx: Ctx, name: string | undefined): { id: number; name: string } | { question: string } | undefined {
  if (name === undefined) return undefined;
  const g = findGroupByName(ctx, name);
  return g ? { id: g.id, name: g.name } : { question: copy.ask.habitGroup(listGroups(ctx).map((x) => x.name)) };
}
const optionalDate = z.string().max(20).optional().describe("YYYY-MM-DD. Use none to clear it.");

const schedule = {
  kind: z.enum(["yes_no", "measured"]).optional().describe("yes_no for done or not done, measured for an amount like pages or minutes"),
  target: z.number().positive().max(100000).optional().describe("Daily amount for a measured habit"),
  unit: z.string().max(30).optional().describe("Unit for a measured habit, such as pages"),
  frequency: z.enum(["daily", "weekly"]).optional(),
  times_per_week: z.number().int().min(1).max(6).optional().describe("For a weekly habit"),
};

function habitError(e: unknown): ToolOutcome {
  if (e instanceof z.ZodError) return { question: copy.ask.habitSchedule };
  if (e instanceof ServiceError && (e.code === "too_old" || e.code === "future_date")) return { question: copy.ask.tooOld };
  throw e;
}

function activeHabits(ctx: Ctx): HabitView[] {
  return listHabits(ctx);
}

const getHabits = defineTool({
  name: "get_habits",
  description: "Read every active habit with its schedule, whether it is due and done today, and its current and best streak.",
  writes: false,
  schema: z.object({}),
  run(_input, { ctx }) {
    return {
      data: {
        habits: activeHabits(ctx).map((h) => ({
          name: h.name,
          group: h.group?.name ?? null,
          note: h.note,
          kind: h.version.kind,
          target: h.version.target,
          unit: h.version.unit,
          frequency: h.version.frequency,
          timesPerWeek: h.version.timesPerWeek,
          paused: h.pauses.some((p) => p.endDate === null),
          dueToday: h.streak.today.due,
          doneToday: h.streak.today.complete,
          amountToday: h.streak.today.amount,
          streak: h.streak.current,
          best: h.streak.best,
          streakUnit: h.streak.unit,
        })),
      },
    };
  },
});

const clearHabitDayTool = defineTool({
  name: "clear_habit_day",
  description: "Uncheck a habit for today or a stated date within the last 7 days, removing what was logged that day.",
  writes: true,
  schema: z.object({ habit: z.string().min(1).max(100), date: dateField }),
  run(input, { ctx, writer }) {
    const p = pick("habit", input.habit, activeHabits(ctx));
    if ("question" in p) return p;
    const date = parseDate(ctx, input.date);
    if (!date) return { question: copy.ask.badDate };
    try {
      const n = clearHabitDay(ctx, p.item.id, date, writer);
      return {
        summary: n === 0 ? copy.saved.habitNotLogged(p.item.name) : copy.saved.habitCleared(p.item.name),
        card: card("habit", n === 0 ? act.habitNotLogged : act.habitCleared, p.item.name, { id: p.item.id, detail: when(ctx, date) }),
      };
    } catch (e) {
      return habitError(e);
    }
  },
});

const createHabitTool = defineTool({
  name: "create_habit",
  description:
    "Create a habit. Ask for anything missing rather than guessing: a measured habit needs a target and unit, a weekly habit needs times per week. Put it in the user's group that fits best; without one it goes under No group.",
  writes: true,
  schema: z.object({ name: z.string().min(1).max(80), group: group.optional(), note: note.optional(), ...schedule }),
  run(input, { ctx, writer }) {
    const g = groupFor(ctx, input.group);
    if (g && "question" in g) return g;
    try {
      const h = createHabit(
        ctx,
        {
          name: input.name,
          groupId: g?.id ?? null,
          note: input.note ?? null,
          schedule: {
            kind: input.kind ?? "yes_no",
            target: input.target ?? null,
            unit: input.unit ?? null,
            frequency: input.frequency ?? "daily",
            timesPerWeek: input.times_per_week ?? null,
          },
        },
        writer,
      );
      return { summary: copy.saved.habitCreated(h.name), card: card("habit", act.habitCreated, h.name, { id: h.id, detail: g?.name }) };
    } catch (e) {
      return habitError(e);
    }
  },
});

export const updateHabitTool = defineTool({
  name: "update_habit",
  description: "Rename a habit, move it to another of the user's groups, change its note, or change its schedule or target from today. Give only what changes.",
  writes: true,
  schema: z.object({ habit: z.string().min(1).max(100), name: z.string().min(1).max(80).optional(), group: group.optional(), note: note.optional(), ...schedule }),
  run(input, { ctx, writer }) {
    const p = pick("habit", input.habit, activeHabits(ctx));
    if ("question" in p) return p;
    const h = p.item;
    const changesSchedule = [input.kind, input.target, input.unit, input.frequency, input.times_per_week].some((v) => v !== undefined);
    if (!input.name && !input.group && input.note === undefined && !changesSchedule) return { question: copy.ask.whatToChange };
    const g = groupFor(ctx, input.group);
    if (g && "question" in g) return g;
    const kind = input.kind ?? h.version.kind;
    const frequency = input.frequency ?? h.version.frequency;
    try {
      updateHabit(
        ctx,
        h.id,
        {
          name: input.name,
          groupId: g?.id,
          note: input.note,
          schedule: changesSchedule
            ? {
                kind,
                target: kind === "measured" ? (input.target ?? h.version.target) : null,
                unit: kind === "measured" ? (input.unit ?? h.version.unit) : null,
                frequency,
                timesPerWeek: frequency === "weekly" ? (input.times_per_week ?? h.version.timesPerWeek) : null,
              }
            : undefined,
        },
        writer,
      );
      return { summary: copy.saved.habitUpdated(input.name?.trim() || h.name), card: card("habit", act.habitUpdated, input.name?.trim() || h.name, { id: h.id }) };
    } catch (e) {
      return habitError(e);
    }
  },
});

const pauseHabitTool = defineTool({
  name: "pause_habit",
  description: "Pause a habit from today, for example while sick or travelling. Paused days never break a streak.",
  writes: true,
  schema: z.object({ habit: z.string().min(1).max(100) }),
  run(input, { ctx, writer }) {
    const p = pick("habit", input.habit, activeHabits(ctx));
    if ("question" in p) return p;
    const paused = pauseHabit(ctx, p.item.id, writer);
    return {
      summary: paused ? copy.saved.habitPaused(p.item.name) : copy.saved.habitAlreadyPaused(p.item.name),
      card: card("habit", paused ? act.habitPaused : act.habitAlreadyPaused, p.item.name, { id: p.item.id }),
    };
  },
});

const resumeHabitTool = defineTool({
  name: "resume_habit",
  description: "Resume a paused habit. It is due again from today.",
  writes: true,
  schema: z.object({ habit: z.string().min(1).max(100) }),
  run(input, { ctx, writer }) {
    const p = pick("habit", input.habit, activeHabits(ctx));
    if ("question" in p) return p;
    const resumed = resumeHabit(ctx, p.item.id, writer);
    return {
      summary: resumed ? copy.saved.habitResumed(p.item.name) : copy.saved.habitNotPaused(p.item.name),
      card: card("habit", resumed ? act.habitResumed : act.habitNotPaused, p.item.name, { id: p.item.id }),
    };
  },
});

const archiveHabitTool = defineTool({
  name: "archive_habit",
  description: "Archive a habit so it leaves the habit list. Its history is kept, and the person can undo it from your reply.",
  writes: true,
  schema: z.object({ habit: z.string().min(1).max(100) }),
  run(input, { ctx, writer }) {
    const p = pick("habit", input.habit, activeHabits(ctx));
    if ("question" in p) return p;
    setHabitStatus(ctx, p.item.id, "archived", writer);
    return { summary: copy.saved.habitArchived(p.item.name), card: card("habit", act.habitArchived, p.item.name, { id: p.item.id }) };
  },
});

// Goals

function goalList(ctx: Ctx) {
  return listGoals(ctx).map((g) => ({ ...g, name: g.title }));
}

function milestoneList(ctx: Ctx) {
  return listGoals(ctx).flatMap((g) => g.milestones.map((m) => ({ ...m, name: m.title, goalTitle: g.title })));
}

/** "none" clears a date, a date string sets it, undefined leaves it. */
function dateOrClear(ctx: Ctx, raw: string | undefined): { value: string | undefined } | { question: string } {
  if (raw === undefined) return { value: undefined };
  if (/^none$/i.test(raw.trim())) return { value: "" };
  const d = parseDate(ctx, raw);
  return d ? { value: d } : { question: copy.ask.badDate };
}

const createGoalTool = defineTool({
  name: "create_goal",
  description: "Create a goal, optionally with its first milestone. Life area is one of Physical, Spiritual, Academic or Entrepreneurship.",
  writes: true,
  schema: z.object({
    title: z.string().min(1).max(200),
    area,
    why: z.string().max(2000).optional(),
    target_date: optionalDate,
    first_milestone: z.string().max(200).optional(),
  }),
  run(input, { ctx, writer }) {
    const d = dateOrClear(ctx, input.target_date);
    if ("question" in d) return d;
    const g = createGoal(ctx, { title: input.title, area: input.area, why: input.why ?? "", targetDate: d.value ?? "" }, writer);
    if (input.first_milestone?.trim()) createMilestone(ctx, { goalId: g.id, title: input.first_milestone }, writer);
    return { summary: copy.saved.goalCreated(g.title), card: card("goal", act.goalCreated, g.title, { id: g.id, detail: input.area }) };
  },
});

const updateGoalTool = defineTool({
  name: "update_goal",
  description: "Change a goal's title, life area, why, target date or status (active, achieved or dropped). Give only what changes.",
  writes: true,
  schema: z.object({
    goal: z.string().min(1).max(200),
    title: z.string().min(1).max(200).optional(),
    area: area.optional(),
    why: z.string().max(2000).optional(),
    target_date: optionalDate,
    status: z.enum(["active", "achieved", "dropped"]).optional(),
  }),
  run(input, { ctx, writer }) {
    const p = pick("goal", input.goal, goalList(ctx));
    if ("question" in p) return p;
    const d = dateOrClear(ctx, input.target_date);
    if ("question" in d) return d;
    updateGoal(ctx, p.item.id, { title: input.title, area: input.area, why: input.why, targetDate: d.value, status: input.status }, writer);
    return { summary: copy.saved.goalUpdated(input.title?.trim() || p.item.title), card: card("goal", act.goalUpdated, input.title?.trim() || p.item.title, { id: p.item.id }) };
  },
});

const createMilestoneTool = defineTool({
  name: "create_milestone",
  description: "Add a milestone to a goal.",
  writes: true,
  schema: z.object({
    goal: z.string().min(1).max(200),
    title: z.string().min(1).max(200),
    measure: z.string().max(500).optional().describe("How the person will know it is done"),
    target_date: optionalDate,
  }),
  run(input, { ctx, writer }) {
    const p = pick("goal", input.goal, goalList(ctx));
    if ("question" in p) return p;
    const d = dateOrClear(ctx, input.target_date);
    if ("question" in d) return d;
    const m = createMilestone(ctx, { goalId: p.item.id, title: input.title, measure: input.measure ?? "", targetDate: d.value ?? "" }, writer);
    return {
      summary: copy.saved.milestoneCreated(m.title, p.item.title),
      card: card("milestone", act.milestoneCreated, m.title, { href: `/goals/${p.item.id}`, detail: copy.ember.cards.inGoal(p.item.title) }),
    };
  },
});

const updateMilestoneTool = defineTool({
  name: "update_milestone",
  description: "Change a milestone's title, measure or target date. Give only what changes.",
  writes: true,
  schema: z.object({
    milestone: z.string().min(1).max(200),
    title: z.string().min(1).max(200).optional(),
    measure: z.string().max(500).optional(),
    target_date: optionalDate,
  }),
  run(input, { ctx, writer }) {
    const p = pick("milestone", input.milestone, milestoneList(ctx));
    if ("question" in p) return p;
    const d = dateOrClear(ctx, input.target_date);
    if ("question" in d) return d;
    updateMilestone(ctx, p.item.id, { title: input.title, measure: input.measure, targetDate: d.value }, writer);
    return {
      summary: copy.saved.milestoneUpdated(input.title?.trim() || p.item.title),
      card: card("milestone", act.milestoneUpdated, input.title?.trim() || p.item.title, { href: `/goals/${p.item.goalId}`, detail: copy.ember.cards.inGoal(p.item.goalTitle) }),
    };
  },
});

const setMilestoneAchievedTool = defineTool({
  name: "set_milestone_achieved",
  description: "Mark a milestone achieved, or not achieved. Only when the person says the outcome happened.",
  writes: true,
  schema: z.object({ milestone: z.string().min(1).max(200), achieved: z.boolean() }),
  run(input, { ctx, writer }) {
    const p = pick("milestone", input.milestone, milestoneList(ctx));
    if ("question" in p) return p;
    setMilestoneAchieved(ctx, p.item.id, input.achieved, writer);
    return {
      summary: input.achieved ? copy.saved.milestoneAchieved(p.item.title) : copy.saved.milestoneReopened(p.item.title),
      card: card("milestone", input.achieved ? act.milestoneAchieved : act.milestoneReopened, p.item.title, { href: `/goals/${p.item.goalId}`, detail: copy.ember.cards.inGoal(p.item.goalTitle) }),
    };
  },
});

const deleteMilestoneTool = defineTool({
  name: "delete_milestone",
  description: "Delete a milestone. Its tasks stay and lose only the link. The person sees a confirm card first.",
  writes: true,
  schema: z.object({ milestone: z.string().min(1).max(200) }),
  confirm(input, ctx) {
    const p = pick("milestone", input.milestone, milestoneList(ctx));
    if ("question" in p) return p;
    return { prompt: copy.ember.confirm.deleteMilestone(p.item.title, p.item.goalTitle) };
  },
  run(input, { ctx, writer }) {
    const p = pick("milestone", input.milestone, milestoneList(ctx));
    if ("question" in p) return p;
    deleteMilestone(ctx, p.item.id, writer);
    return {
      summary: copy.saved.milestoneDeleted(p.item.title),
      card: card("milestone", act.milestoneDeleted, p.item.title, { removed: true, detail: copy.ember.cards.inGoal(p.item.goalTitle) }),
    };
  },
});

for (const t of [
  getHabits,
  clearHabitDayTool,
  createHabitTool,
  updateHabitTool,
  pauseHabitTool,
  resumeHabitTool,
  archiveHabitTool,
  createGoalTool,
  updateGoalTool,
  createMilestoneTool,
  updateMilestoneTool,
  setMilestoneAchievedTool,
  deleteMilestoneTool,
]) {
  registerTool(t as unknown as AgentTool);
}
