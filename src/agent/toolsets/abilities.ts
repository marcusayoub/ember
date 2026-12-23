// Ember's tools for the rest of what the person can do in the app: habit groups, editing a logged workout,
// task order, restoring a deleted task, the put off task choices and finishing a check in.
// Each calls the same service the page calls, through the batch's Writer, so Undo reverses it.
import { z } from "zod";
import { copy, formatTime } from "@/copy";
import { addDays, formatDate, zonedDateTimeToUtc } from "@/domain/dates";
import { displayWeight, toKg } from "@/domain/units";
import type { Ctx } from "@/server/clock";
import { completeCheckin, getCheckin } from "@/agent/checkins";
import { createGroup, deleteGroup, groupHabitCount, listGroups, moveGroup, renameGroup } from "@/server/services/habitGroups";
import { createProposal } from "@/server/services/proposals";
import { deletedTasks, deleteTask, openTasks, reorderTasks, rescheduleTask, restoreTask, ServiceError, tasksForDate } from "@/server/services/tasks";
import { listExercises, listWorkouts, updateWorkout, type WorkoutDetail } from "@/server/services/workouts";
import { act, card, when } from "../cards";
import { matchByName } from "../match";
import { dateField, defineTool, parseDate, pick, registerTool, type AgentTool, type ToolOutcome } from "../tools";

const NO_GROUP = /^(none|no group|ungrouped)$/i;
const where = copy.ember.cards.where;

function groupError(e: unknown): ToolOutcome {
  if (e instanceof ServiceError && e.code === "group_exists") return { question: copy.habits.groups.exists };
  if (e instanceof z.ZodError) return { question: copy.ask.whatToChange };
  throw e;
}

const createGroupTool = defineTool({
  name: "create_habit_group",
  description: "Create a habit group, a heading on the Habits page that habits sit under. To put habits in it, follow with update_habit and the group's name.",
  writes: true,
  schema: z.object({ name: z.string().min(1).max(60) }),
  run(input, { ctx, writer }) {
    try {
      const g = createGroup(ctx, input.name, writer);
      return { summary: copy.saved.groupCreated(g.name), card: card("group", act.groupCreated, g.name) };
    } catch (e) {
      return groupError(e);
    }
  },
});

const renameGroupTool = defineTool({
  name: "rename_habit_group",
  description: "Rename one of the user's habit groups. Its habits stay in it.",
  writes: true,
  schema: z.object({ group: z.string().min(1).max(60), name: z.string().min(1).max(60) }),
  run(input, { ctx, writer }) {
    const p = pick("group", input.group, listGroups(ctx));
    if ("question" in p) return p;
    try {
      renameGroup(ctx, p.item.id, input.name, writer);
      const name = input.name.trim();
      return { summary: copy.saved.groupRenamed(p.item.name, name), card: card("group", act.renamedFrom(p.item.name), name) };
    } catch (e) {
      return groupError(e);
    }
  },
});

const moveGroupTool = defineTool({
  name: "move_habit_group",
  description: "Move a habit group one place up or down on the Habits page.",
  writes: true,
  schema: z.object({ group: z.string().min(1).max(60), direction: z.enum(["up", "down"]) }),
  run(input, { ctx, writer }) {
    const p = pick("group", input.group, listGroups(ctx));
    if ("question" in p) return p;
    moveGroup(ctx, p.item.id, input.direction, writer);
    return { summary: copy.saved.groupMoved(p.item.name, input.direction), card: card("group", act.moved(where[input.direction]), p.item.name) };
  },
});

const deleteGroupSchema = z.object({
  group: z.string().min(1).max(60),
  move_to: z.string().max(60).optional().describe("Another of the user's groups its habits move to. Needed when the group has habits, unless it is the last group"),
});

function planGroupDelete(ctx: Ctx, input: z.infer<typeof deleteGroupSchema>) {
  const all = listGroups(ctx);
  const p = pick("group", input.group, all);
  if ("question" in p) return p;
  let moveTo: { id: number | null; name: string } = { id: null, name: copy.habits.noGroup };
  if (input.move_to && !NO_GROUP.test(input.move_to.trim())) {
    const m = pick("group", input.move_to, all.filter((g) => g.id !== p.item.id));
    if ("question" in m) return m;
    moveTo = { id: m.item.id, name: m.item.name };
  }
  const count = groupHabitCount(ctx, p.item.id);
  // Like the Habits page: its habits need another group, unless it is the last group.
  const others = all.filter((g) => g.id !== p.item.id);
  if (count > 0 && moveTo.id === null && others.length > 0) return { question: copy.ask.groupMoveTo(p.item.name, others.map((g) => g.name)) };
  return { group: p.item, moveTo, count };
}

const deleteGroupTool = defineTool({
  name: "delete_habit_group",
  description:
    "Delete a habit group. Its habits move to another of the user's groups (to No group only when it is the last group); no habit is deleted. If they did not say where, ask. The person sees a confirm card first and nothing changes until they tap Confirm.",
  writes: true,
  schema: deleteGroupSchema,
  confirm(input, ctx) {
    const plan = planGroupDelete(ctx, input);
    if ("question" in plan) return plan;
    return { prompt: copy.ember.confirm.deleteGroup(plan.group.name, plan.count, plan.moveTo.name) };
  },
  run(input, { ctx, writer }) {
    const plan = planGroupDelete(ctx, input);
    if ("question" in plan) return plan;
    deleteGroup(ctx, plan.group.id, plan.moveTo.id, writer);
    return { summary: copy.saved.groupDeleted(plan.group.name), card: card("group", act.groupDeleted, plan.group.name, { removed: true }) };
  },
});

// Editing a logged workout.

const editWorkoutSchema = z.object({
  date: z.string().min(1).max(20).describe("The date the workout was logged: YYYY-MM-DD, today or yesterday"),
  saved_workout: z.string().max(80).optional().describe("Only when two workouts were logged that day"),
  exercise: z.string().min(1).max(100).describe("The exercise to change, as logged in that workout"),
  sets: z
    .array(z.object({ reps: z.number().int().min(1).max(500), weight: z.number().min(0).max(1000).optional() }))
    .min(1)
    .max(30)
    .optional()
    .describe("The exercise's working sets as they should be, one item per set. Leave weight out to keep the weight it was logged with."),
  unit: z.enum(["kg", "lb"]).optional().describe("Only if the person named a unit"),
  remove: z.boolean().optional().describe("True to take the exercise out of that workout"),
});

function findDayWorkout(ctx: Ctx, rawDate: string, savedWorkout: string | undefined): { workout: WorkoutDetail; date: string } | { question: string } {
  const date = parseDate(ctx, rawDate);
  if (!date || date > ctx.today) return { question: copy.ask.badDate };
  const list = listWorkouts(ctx, { date });
  if (list.length === 0) return { question: copy.ask.noWorkoutThatDay(formatDate(date)) };
  if (list.length === 1) return { workout: list[0]!, date };
  const named = list.map((w) => ({ ...w, name: w.title || copy.train.workout }));
  if (!savedWorkout) return { question: copy.ask.which("workout", named[0]!.name, named[1]!.name) };
  const p = pick("workout", savedWorkout, named);
  if ("question" in p) return p;
  return { workout: p.item, date };
}

const editWorkoutTool = defineTool({
  name: "edit_logged_workout",
  description:
    "Change one exercise in a workout already logged: replace its working sets, or remove it. Warm up sets are kept. Use it for corrections such as change yesterday's bench to 3 sets of 5. To add a new exercise use log_workout.",
  writes: true,
  schema: editWorkoutSchema,
  run(input, { ctx, writer }) {
    const f = findDayWorkout(ctx, input.date, input.saved_workout);
    if ("question" in f) return f;
    const { workout, date } = f;
    const m = matchByName(
      input.exercise,
      workout.exercises.map((e, i) => ({ name: e.exercise.name, i })),
    );
    if (m.kind === "none") {
      // The exercise exists but is not in this workout: say so rather than add it.
      const known = matchByName(input.exercise, listExercises(ctx));
      const name = known.kind === "match" ? known.item.name : input.exercise;
      return { question: copy.ask.notInWorkout(name, formatDate(date)) };
    }
    if (m.kind === "ambiguous") return { question: copy.ask.which("exercise", m.options[0]?.name ?? "", m.options[1]?.name ?? "") };
    const target = workout.exercises[m.item.i]!;
    const name = target.exercise.name;
    if (!input.remove && !input.sets) return { question: copy.ask.whatToChange };

    const unit = input.unit ?? ctx.settings.weightUnit;
    const warmups = target.sets.filter((s) => s.isWarmup);
    let working: Array<{ reps: number; weightKg: number; isWarmup: boolean }> = [];
    if (input.sets) {
      const kept = new Set(target.sets.filter((s) => !s.isWarmup).map((s) => s.weightKg));
      const needsWeight = input.sets.some((s) => s.weight === undefined);
      // Keep the logged weight only when there was one: never guess between two.
      if (needsWeight && !target.exercise.isBodyweight && kept.size !== 1) return { question: copy.ask.weight(name) };
      const keptKg = kept.size === 1 ? [...kept][0]! : 0;
      working = input.sets.map((s) => ({ reps: s.reps, weightKg: s.weight === undefined ? keptKg : toKg(s.weight, unit), isWarmup: false }));
    }
    const exercises = workout.exercises
      .map((e, i) => (i === m.item.i ? (input.remove ? null : { exerciseId: e.exercise.id, sets: [...warmups, ...working] }) : { exerciseId: e.exercise.id, sets: e.sets }))
      .filter((e): e is { exerciseId: number; sets: Array<{ reps: number; weightKg: number; isWarmup: boolean }> } => e !== null && e.sets.length > 0);
    if (exercises.length === 0) return { question: copy.ask.lastExercise };
    updateWorkout(ctx, workout.id, { date: workout.date, notes: workout.notes, routineId: workout.routineId, exercises }, writer);

    const label = when(ctx, date);
    let detail = label;
    if (!input.remove) {
      const reps = new Set(working.map((s) => s.reps));
      const kgs = new Set(working.map((s) => s.weightKg));
      const kg = [...kgs][0]!;
      const weight = kgs.size === 1 && kg > 0 ? `${displayWeight(kg, ctx.settings.weightUnit)} ${ctx.settings.weightUnit}` : null;
      detail =
        reps.size === 1 && kgs.size === 1
          ? copy.ember.cards.setsOf(label, working.length, [...reps][0]!, weight)
          : copy.ember.cards.setsMixed(label, working.length);
    }
    return {
      summary: input.remove ? copy.saved.exerciseRemoved(name, formatDate(date)) : copy.saved.workoutEdited(name, formatDate(date)),
      card: card("workout", input.remove ? act.exerciseRemoved : act.workoutEdited, name, { id: workout.id, detail }),
    };
  },
});

// Tasks.

/** Open tasks, named by title. */
function named<T extends { title: string }>(list: T[]): Array<T & { name: string }> {
  return list.map((t) => ({ ...t, name: t.title }));
}

const reorderTaskTool = defineTool({
  name: "reorder_task",
  description: "Move an open task within its day's list: to the top, to the bottom, or one place up or down.",
  writes: true,
  schema: z.object({ task: z.string().min(1).max(300), position: z.enum(["first", "last", "up", "down"]) }),
  run(input, { ctx, writer }) {
    const p = pick("task", input.task, named(openTasks(ctx)));
    if ("question" in p) return p;
    const list = tasksForDate(ctx, p.item.scheduledDate).filter((t) => !t.completedAt);
    const ids = list.map((t) => t.id);
    const from = ids.indexOf(p.item.id);
    const to = input.position === "first" ? 0 : input.position === "last" ? ids.length - 1 : input.position === "up" ? Math.max(0, from - 1) : Math.min(ids.length - 1, from + 1);
    if (from === to) return { question: copy.ask.alreadyThere(p.item.title) };
    ids.splice(from, 1);
    ids.splice(to, 0, p.item.id);
    reorderTasks(ctx, ids, writer);
    return {
      summary: copy.saved.taskReordered(p.item.title, where[input.position]),
      card: card("task", act.moved(where[input.position]), p.item.title, { id: p.item.id, detail: when(ctx, p.item.scheduledDate) }),
    };
  },
});

const restoreTaskTool = defineTool({
  name: "restore_task",
  description: "Bring back a task that was deleted, on the date it had.",
  writes: true,
  schema: z.object({ task: z.string().min(1).max(300) }),
  run(input, { ctx, writer }) {
    const gone = named(deletedTasks(ctx));
    if (gone.length === 0) return { question: copy.ask.noDeletedTasks };
    const p = pick("deleted task", input.task, gone);
    if ("question" in p) return p;
    restoreTask(ctx, p.item.id, writer);
    return { summary: copy.saved.taskRestored(p.item.title), card: card("task", act.taskRestored, p.item.title, { id: p.item.id, detail: when(ctx, p.item.scheduledDate) }) };
  },
});

const avoidedSchema = z.object({
  task: z.string().min(1).max(300),
  choice: z
    .enum(["tomorrow_block", "another_day", "delete"])
    .describe("tomorrow_block moves it to tomorrow and suggests a one hour calendar block; another_day moves it to a date; delete removes it"),
  time: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .optional()
    .describe("HH:MM in 24 hours, for tomorrow_block. Ask if the person gave no time."),
  date: dateField.describe("YYYY-MM-DD, for another_day"),
});

function findOpen(ctx: Ctx, task: string) {
  return pick("task", task, named(openTasks(ctx)));
}

const avoidedTaskTool = defineTool({
  name: "handle_put_off_task",
  description:
    "The night check in's choices for a task the person keeps putting off. tomorrow_block moves it to tomorrow and adds a one hour calendar block at a time they choose, which waits for their approval on the Calendar page like any proposal. another_day moves it to a date. delete removes it, after a confirm card.",
  writes: true,
  schema: avoidedSchema,
  confirm(input, ctx) {
    if (input.choice !== "delete") return null;
    const p = findOpen(ctx, input.task);
    if ("question" in p) return p;
    return { prompt: copy.ember.confirm.deleteTask(p.item.title) };
  },
  run(input, { ctx, writer }) {
    const p = findOpen(ctx, input.task);
    if ("question" in p) return p;
    const t = p.item;
    if (input.choice === "delete") {
      deleteTask(ctx, t.id, writer);
      return { summary: copy.saved.taskDeleted(t.title), card: card("task", act.taskDeleted, t.title, { removed: true }) };
    }
    if (input.choice === "another_day") {
      const date = parseDate(ctx, input.date);
      if (!input.date || !date || date <= ctx.today) return { question: copy.ask.badDate };
      rescheduleTask(ctx, t.id, date, writer);
      return { summary: copy.saved.taskMoved(t.title, formatDate(date)), card: card("task", act.taskMoved, t.title, { id: t.id, detail: when(ctx, date) }) };
    }
    if (!input.time) return { question: copy.ask.checkinTime(t.title) };
    const tomorrow = addDays(ctx.today, 1);
    rescheduleTask(ctx, t.id, tomorrow, writer);
    const start = zonedDateTimeToUtc(tomorrow, input.time, ctx.settings.timezone);
    // A proposal only: nothing reaches Google until the person approves it.
    createProposal(ctx, { taskId: t.id, title: t.title, startAt: start.toISOString(), endAt: new Date(start.getTime() + 3_600_000).toISOString() }, writer);
    const time = formatTime(start, ctx.settings.timezone);
    return {
      summary: copy.saved.avoidedBlock(t.title, time),
      card: card("task", act.avoidedBlock, t.title, { id: t.id, detail: copy.ember.cards.blockAt(time) }),
    };
  },
});

// Check ins.

const finishCheckinTool = defineTool({
  name: "finish_checkin",
  description: "Mark today's morning or night check in as done, when the person says they have finished it. Omit kind when only one is open.",
  writes: true,
  schema: z.object({ kind: z.enum(["morning", "night"]).optional() }),
  run(input, { ctx, writer }) {
    const open = (["morning", "night"] as const).map((k) => ({ kind: k, row: getCheckin(ctx, k, ctx.today) })).filter((c) => c.row && !c.row.completedAt);
    const chosen = input.kind ? open.find((c) => c.kind === input.kind) : open.length === 1 ? open[0] : undefined;
    if (!chosen?.row) {
      if (!input.kind && open.length > 1) return { question: copy.ask.which("check in", copy.ember.cards.checkin.morning, copy.ember.cards.checkin.night) };
      return { question: copy.ask.noCheckin };
    }
    completeCheckin(ctx, chosen.row.id, writer);
    const name = copy.ember.cards.checkin[chosen.kind];
    return { summary: copy.saved.checkinDone(name), card: card("checkin", act.checkinDone, name, { href: `/checkin/${chosen.kind}` }) };
  },
});

for (const t of [
  createGroupTool,
  renameGroupTool,
  moveGroupTool,
  deleteGroupTool,
  editWorkoutTool,
  reorderTaskTool,
  restoreTaskTool,
  avoidedTaskTool,
  finishCheckinTool,
]) {
  registerTool(t as unknown as AgentTool);
}
