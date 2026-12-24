// Registers tools that belong to later phases. Imported once by the runner.
import { z } from "zod";
import { copy } from "@/copy";
import { formatTime } from "@/copy";
import { addDays, dayOfWeek, formatDate, isDateStr, localDate } from "@/domain/dates";
import { proposeTimeBlock } from "@/server/services/calendar";
import { healthView } from "@/server/services/health";
import { openTasks } from "@/server/services/tasks";
import { toKg, displayWeight } from "@/domain/units";
import { appendToWorkout, listExercises, listWorkouts } from "@/server/services/workouts";
import { listRoutines, logRoutine, routinesForDate } from "@/server/services/routines";
import { plansForDate } from "@/server/services/workoutPlans";
import type { Ctx } from "@/server/clock";
import { defineTool, registerTool, type AgentTool } from "./tools";
import { matchByName } from "./match";
import "./toolsets/tasks";
import { act, card, when } from "./cards";
import "./toolsets/habits";
import "./toolsets/more";
import "./toolsets/stats";
import "./toolsets/abilities";
import "./toolsets/coaching";
import "./toolsets/memory";
import "./toolsets/training";
import "./toolsets/drafts";
import "./toolsets/formats";

const logWorkout = defineTool({
  name: "log_workout",
  description:
    "Log exercises with their sets to today's workout or a stated date. Give every set with reps and weight as the person said them. Leave weight out only for bodyweight exercises with no added weight.",
  writes: true,
  schema: z.object({
    date: z.string().max(20).optional().describe("YYYY-MM-DD, today or yesterday. Omit for today."),
    exercises: z
      .array(
        z.object({
          name: z.string().min(1).max(100),
          unit: z.enum(["kg", "lb"]).optional().describe("Only if the person named a unit; otherwise their setting is used"),
          sets: z
            .array(z.object({ reps: z.number().int().min(1).max(500), weight: z.number().min(0).max(1000).optional(), warmup: z.boolean().optional() }))
            .min(1)
            .max(30),
        }),
      )
      .min(1)
      .max(15),
  }),
  run(input, { ctx, writer }) {
    const raw = input.date?.trim().toLowerCase();
    const date = !raw || raw === "today" ? ctx.today : raw === "yesterday" ? addDays(ctx.today, -1) : isDateStr(raw) ? raw : null;
    if (!date || date > ctx.today) return { question: copy.ask.badDate };
    const catalog = listExercises(ctx);
    const resolved: Array<{ exerciseId: number; sets: Array<{ reps: number; weightKg: number; isWarmup: boolean }> }> = [];
    for (const ex of input.exercises) {
      const m = matchByName(ex.name, catalog);
      if (m.kind === "none") return { question: copy.ask.notFound("exercise", ex.name) };
      if (m.kind === "ambiguous") return { question: copy.ask.which("exercise", m.options[0]?.name ?? "", m.options[1]?.name ?? "") };
      const unit = ex.unit ?? ctx.settings.weightUnit;
      if (!m.item.isBodyweight && ex.sets.some((s) => s.weight === undefined)) return { question: copy.ask.weight(m.item.name) };
      resolved.push({ exerciseId: m.item.id, sets: ex.sets.map((s) => ({ reps: s.reps, weightKg: toKg(s.weight ?? 0, unit), isWarmup: Boolean(s.warmup) })) });
    }
    const { workout, sets } = appendToWorkout(ctx, date, resolved, writer);
    const names = resolved.map((r) => catalog.find((e) => e.id === r.exerciseId)?.name ?? "").filter(Boolean);
    return {
      summary: copy.saved.workout(resolved.length, sets),
      card: card("workout", act.workout, names.join(", "), { id: workout.id, detail: copy.ember.cards.sets(when(ctx, date), resolved.length, sets) }),
    };
  },
});

const logRoutineTool = defineTool({
  name: "log_saved_workout",
  description:
    "Log one of the person's saved workouts (a routine they repeat, such as their Monday or kettlebell workout) for today or a stated date, without sets. Use it when they say they did a named or usual workout and give no sets. Omit routine to use the one planned for that day.",
  writes: true,
  schema: z.object({
    routine: z.string().max(100).optional().describe("Name of the saved workout as they said it. Omit for the one planned that day."),
    date: z.string().max(20).optional().describe("YYYY-MM-DD, today or yesterday. Omit for today."),
  }),
  run(input, { ctx, writer }) {
    const raw = input.date?.trim().toLowerCase();
    const date = !raw || raw === "today" ? ctx.today : raw === "yesterday" ? addDays(ctx.today, -1) : isDateStr(raw) ? raw : null;
    if (!date || date > ctx.today) return { question: copy.ask.badDate };
    const all = listRoutines(ctx);
    if (all.length === 0) return { question: copy.ask.noRoutines };
    let routine;
    if (input.routine?.trim()) {
      const m = matchByName(input.routine, all);
      if (m.kind === "none") return { question: copy.ask.notFound("saved workout", input.routine) };
      if (m.kind === "ambiguous") return { question: copy.ask.which("workout", m.options[0]?.name ?? "", m.options[1]?.name ?? "") };
      routine = m.item;
    } else {
      const planned = routinesForDate(ctx, date);
      if (planned.length === 0) return { question: copy.ask.noRoutineThatDay(copy.train.weekday(dayOfWeek(date))) };
      if (planned.length > 1) return { question: copy.ask.which("workout", planned[0]?.name ?? "", planned[1]?.name ?? "") };
      routine = planned[0]!;
    }
    const res = logRoutine(ctx, { routineId: routine.id, date }, writer);
    const c = card("workout", res.created ? act.workout : act.routineAlready, routine.name, { id: res.workout.id, detail: when(ctx, date) });
    if (!res.created) return { summary: copy.saved.routineAlready(routine.name), card: c };
    if (date === ctx.today) return { summary: copy.saved.routineLogged(routine.name), card: c };
    return { summary: copy.saved.routineLoggedFor(routine.name, formatDate(date)), card: c };
  },
});

const getWorkouts = defineTool({
  name: "get_workouts",
  description: "Read recent workouts with every set, in the person's weight unit.",
  writes: false,
  schema: z.object({ days: z.number().int().min(1).max(90).optional().describe("How many days back, default 14") }),
  run(input, { ctx }) {
    const unit = ctx.settings.weightUnit;
    const list = listWorkouts(ctx, { from: addDays(ctx.today, -(input.days ?? 14)), to: ctx.today, limit: 30 });
    return {
      data: {
        unit,
        workouts: list.map((w) => ({
          date: w.date,
          savedWorkout: w.title || null,
          exercises: w.exercises.map((e) => ({
            name: e.exercise.name,
            sets: e.sets.map((s) => ({ reps: s.reps, weight: Number(displayWeight(s.weightKg, unit)), warmup: s.isWarmup })),
          })),
        })),
        planned: [ctx.today, addDays(ctx.today, 1)].map((date) => plannedFor(ctx, date)),
      },
    };
  },
});

/** The saved workouts planned on a date, with any change made for that day. */
function plannedFor(ctx: Ctx, date: string) {
  const plans = plansForDate(ctx, date);
  const routines = routinesForDate(ctx, date).map((r) => {
    const plan = plans.find((p) => p.routineId === r.id);
    return { savedWorkout: r.name, details: plan?.details ?? r.details, changedForTheDay: Boolean(plan) };
  });
  const own = plans.filter((p) => p.routineId === null).map((p) => ({ savedWorkout: null, details: p.details, changedForTheDay: true }));
  return { date, workouts: [...routines, ...own] };
}

registerTool(logWorkout as AgentTool);
registerTool(logRoutineTool as AgentTool);
registerTool(getWorkouts as AgentTool);

const proposeTimeBlockTool = defineTool({
  name: "propose_time_block",
  description:
    "Suggest a calendar time block, at the time the person said or in free time. This only creates a proposal that the person must approve in the app; it never writes to their calendar. Optionally name a task to link it to.",
  writes: true,
  async: true,
  schema: z.object({
    title: z.string().min(1).max(200),
    minutes: z.number().int().min(10).max(480).optional().describe("Length in minutes. Omit when the person gave none: 60 is used, or say 30 for a short call. Never ask just for the length."),
    date: z.string().max(20).optional().describe("YYYY-MM-DD, today or tomorrow. Without at, the first free slot from that day is used."),
    at: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
      .optional()
      .describe("HH:MM in 24 hours, only when the person said a time, such as 16:00 for at 4 in the afternoon"),
    task: z.string().max(300).optional().describe("Title of an open task this block is for"),
  }),
  async run(input, { ctx, writer }) {
    const raw = input.date?.trim().toLowerCase();
    const date = !raw || raw === "today" ? ctx.today : raw === "tomorrow" ? addDays(ctx.today, 1) : isDateStr(raw) ? raw : null;
    if (!date || date < ctx.today) return { question: copy.ask.badDate };
    let taskId: number | null = null;
    if (input.task) {
      const m = matchByName(input.task, openTasks(ctx).map((t) => ({ ...t, name: t.title })));
      if (m.kind === "ambiguous") return { question: copy.ask.which("task", m.options[0]?.title ?? "", m.options[1]?.title ?? "") };
      if (m.kind === "match") taskId = m.item.id;
    } else {
      // No task named: link the one open task the title clearly names, if exactly one does.
      const m = matchByName(input.title, openTasks(ctx).map((t) => ({ ...t, name: t.title })));
      if (m.kind === "match") taskId = m.item.id;
    }
    const res = await proposeTimeBlock(ctx, { title: input.title, minutes: input.minutes ?? 60, date, at: input.at, taskId }, writer);
    if (res.kind === "not_connected") return { question: copy.calendar.notConnectedAgent };
    if (res.kind === "no_slot") return { question: copy.calendar.noSlot };
    const tz = ctx.settings.timezone;
    const range = copy.calendar.range(formatTime(res.start, tz), formatTime(res.end, tz));
    return {
      summary: copy.saved.proposal(input.title, `${formatDate(localDate(res.start, tz))} ${range}`),
      card: { ...card("calendar", act.proposal, input.title, { detail: `${when(ctx, localDate(res.start, tz))}, ${range}` }), proposalId: res.id },
    };
  },
});

const getHealth = defineTool({
  name: "get_health",
  description: "Read recent sleep, HRV, resting heart rate and strain, and habit patterns. Patterns are associations, never causes, and you give no medical advice.",
  writes: false,
  schema: z.object({ days: z.number().int().min(1).max(30).optional() }),
  run(input, { ctx }) {
    const view = healthView(ctx);
    return {
      data: {
        days: view.days.slice(-(input.days ?? 14)).map((d) => ({ date: d.date, sleepMinutes: d.sleepMinutes, hrvMs: d.hrvMs, restingHr: d.restingHr, strain: d.strain, scored: d.scoreState === "scored" })),
        averages30Days: view.averages,
        patterns: view.links.slice(0, 6).map((l) => ({ habit: l.habitName, metric: l.metric, withHabit: l.doneAverage, without: l.notDoneAverage, daysWith: l.doneDays, daysWithout: l.notDoneDays })),
      },
    };
  },
});

registerTool(proposeTimeBlockTool as AgentTool);
registerTool(getHealth as AgentTool);
