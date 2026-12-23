// get_stats: every number Ember gives about the past is computed here, by the same functions the app's pages use,
// so an answer always matches the Habits, Train and Health pages and the model never does the maths.
import { and, asc, eq, gte, lte } from "drizzle-orm";
import { z } from "zod";
import { formatMinutes } from "@/copy";
import { CONSISTENCY_RANGES, type ConsistencyRange } from "@/domain/consistency";
import { addDays, formatDate } from "@/domain/dates";
import { estimatedOneRepMax } from "@/domain/training";
import { displayWeight } from "@/domain/units";
import type { Ctx } from "@/server/clock";
import { exercises, tasks, workouts, workoutSets } from "@/server/db/schema";
import { healthDays } from "@/server/services/health";
import { consistencyFor, listHabits } from "@/server/services/habits";
import { trainingConsistency } from "@/server/services/routines";
import { openTasks } from "@/server/services/tasks";
import { AVOIDANCE_THRESHOLD } from "@/domain/rollover";
import { matchByName } from "../match";
import { defineTool, registerTool, type AgentTool } from "../tools";

const round = (n: number | null | undefined, places = 0) => (n === null || n === undefined ? null : Math.round(n * 10 ** places) / 10 ** places);
const avg = (xs: Array<number | null>) => {
  const v = xs.filter((x): x is number => x !== null);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};

const NOT_TRACKED = "Steps, calories, body weight, mood and anything not listed in these results are not tracked in this app";

export function habitStats(ctx: Ctx, range: ConsistencyRange, name: string | undefined) {
  const all = listHabits(ctx);
  const c = consistencyFor(ctx, range, all);
  let rows = c.rows;
  if (name) {
    const m = matchByName(name, rows);
    if (m.kind === "none") return { missing: `No habit called ${name}`, habits: rows.map((r) => r.name) };
    if (m.kind === "ambiguous") return { ambiguous: m.options.map((o) => o.name) };
    rows = [m.item];
  }
  const from = c.days[0]?.date ?? ctx.today;
  return {
    from: formatDate(from),
    to: formatDate(ctx.today),
    // The overall line on the Habits page: the mean of each day's share of daily habits done.
    overallPercent: name ? undefined : round(c.average),
    previousPeriodPercent: name ? undefined : round(c.previousAverage),
    habits: rows.map((r) => {
      const h = all.find((x) => x.id === r.id);
      const weekly = h?.version.frequency === "weekly";
      const logs = (h?.logs ?? []).filter((l) => l.date >= from && l.date <= ctx.today);
      return {
        name: r.name,
        consistencyPercent: round(r.pct),
        done: r.done,
        outOf: r.due,
        counts: weekly ? "weeks with the weekly target met" : "days done out of days due",
        currentStreak: h?.streak.current ?? null,
        bestStreak: h?.streak.best ?? null,
        streakUnit: h?.streak.unit ?? null,
        unit: h?.version.unit ?? null,
        totalInRange: h?.version.kind === "measured" ? round(logs.reduce((sum, l) => sum + l.amount, 0), 1) : undefined,
        daysLoggedInRange: new Set(logs.map((l) => l.date)).size,
        today: h ? { amount: h.streak.today.amount, target: h.streak.today.target, done: h.streak.today.complete } : null,
        // Day by day for a single habit, so "yesterday" or "last Tuesday" can be answered exactly.
        lastDays: name
          ? Array.from({ length: Math.min(range, 14) }, (_, i) => addDays(ctx.today, -i)).map((d) => ({
              date: formatDate(d),
              amount: round(
                (h?.logs ?? []).filter((l) => l.date === d).reduce((s, l) => s + l.amount, 0),
                1,
              ),
            }))
          : undefined,
      };
    }),
  };
}

export function taskStats(ctx: Ctx, range: ConsistencyRange) {
  const from = addDays(ctx.today, -(range - 1));
  const rows = ctx.db
    .select({ scheduledDate: tasks.scheduledDate, completedAt: tasks.completedAt, deletedAt: tasks.deletedAt })
    .from(tasks)
    .where(and(gte(tasks.scheduledDate, from), lte(tasks.scheduledDate, ctx.today)))
    .all()
    .filter((t) => !t.deletedAt);
  const open = openTasks(ctx);
  return {
    from: formatDate(from),
    to: formatDate(ctx.today),
    doneInRange: rows.filter((t) => t.completedAt).length,
    scheduledInRange: rows.length,
    doneToday: rows.filter((t) => t.scheduledDate === ctx.today && t.completedAt).length,
    openToday: open.filter((t) => t.scheduledDate === ctx.today).length,
    openLater: open.filter((t) => t.scheduledDate > ctx.today).length,
    putOffAtLeast3Times: open.filter((t) => t.rolloverCount >= AVOIDANCE_THRESHOLD).map((t) => ({ title: t.title, timesPutOff: t.rolloverCount })),
  };
}

export function trainingStats(ctx: Ctx, range: ConsistencyRange, exercise: string | undefined) {
  const unit = ctx.settings.weightUnit;
  const from = addDays(ctx.today, -(range - 1));
  const sets = ctx.db
    .select({
      date: workouts.date,
      workoutId: workouts.id,
      exerciseId: exercises.id,
      name: exercises.name,
      muscleGroup: exercises.muscleGroup,
      isBodyweight: exercises.isBodyweight,
      reps: workoutSets.reps,
      weightKg: workoutSets.weightKg,
      isWarmup: workoutSets.isWarmup,
    })
    .from(workoutSets)
    .innerJoin(workouts, eq(workoutSets.workoutId, workouts.id))
    .innerJoin(exercises, eq(workoutSets.exerciseId, exercises.id))
    .where(lte(workouts.date, ctx.today))
    .orderBy(asc(workouts.date))
    .all();
  const inRange = sets.filter((s) => s.date >= from);
  const working = inRange.filter((s) => !s.isWarmup);
  const plan = trainingConsistency(ctx);
  const w = (kg: number) => Number(displayWeight(kg, unit));

  const liftSummary = (name: string, list: typeof sets) => {
    const work = list.filter((s) => !s.isWarmup);
    const recent = work.filter((s) => s.date >= from);
    const lastDate = work.at(-1)?.date ?? null;
    const best1rm = recent.reduce((b, s) => (s.weightKg > 0 ? Math.max(b, estimatedOneRepMax(s.weightKg, s.reps)) : b), 0);
    return {
      exercise: name,
      sessionsInRange: new Set(recent.map((s) => s.workoutId)).size,
      heaviestWorkingWeightInRange: recent.length ? w(Math.max(...recent.map((s) => s.weightKg))) : null,
      bestEstimatedOneRepMaxInRange: best1rm ? w(best1rm) : null,
      mostRepsInASetInRange: recent.length ? Math.max(...recent.map((s) => s.reps)) : null,
      lastSession: lastDate
        ? {
            date: formatDate(lastDate),
            sets: work.filter((s) => s.date === lastDate).map((s) => ({ reps: s.reps, weight: w(s.weightKg) })),
          }
        : null,
    };
  };

  let lifts;
  if (exercise) {
    const names = [...new Map(sets.map((s) => [s.exerciseId, { id: s.exerciseId, name: s.name }])).values()];
    const m = matchByName(exercise, names);
    if (m.kind === "none") return { unit, missing: `No logged sets of ${exercise}`, exercisesWithHistory: names.map((n) => n.name) };
    if (m.kind === "ambiguous") return { unit, ambiguous: m.options.map((o) => o.name) };
    lifts = [liftSummary(m.item.name, sets.filter((s) => s.exerciseId === m.item.id))];
  } else {
    const byExercise = new Map<string, typeof sets>();
    for (const s of inRange) byExercise.set(s.name, [...(byExercise.get(s.name) ?? []), s]);
    lifts = [...byExercise.entries()]
      .sort((a, b) => b[1].length - a[1].length)
      .slice(0, 10)
      .map(([name]) => liftSummary(name, sets.filter((s) => s.name === name)));
  }

  const groups: Record<string, number> = {};
  for (const s of working) groups[s.muscleGroup] = (groups[s.muscleGroup] ?? 0) + 1;
  return {
    unit,
    from: formatDate(from),
    to: formatDate(ctx.today),
    workoutsInRange: new Set(inRange.map((s) => s.workoutId)).size,
    daysTrainedInRange: new Set(inRange.map((s) => s.date)).size,
    workingSetsInRange: working.length,
    volumeInRange: w(working.reduce((sum, s) => sum + s.reps * s.weightKg, 0)),
    workingSetsByMuscleGroup: groups,
    plannedWorkoutsDoneSinceStart: plan.plannedDone,
    plannedWorkoutsSoFar: plan.plannedSoFar,
    fullWeeksInARow: plan.fullWeeks,
    lifts,
  };
}

export function healthStats(ctx: Ctx, range: ConsistencyRange) {
  const days = healthDays(ctx, range);
  const scored = days.filter((d) => d.scoreState === "scored");
  if (!scored.length) return { missing: "No health data for this period: Whoop is not connected or has not synced" };
  const sleep = avg(days.map((d) => d.sleepMinutes));
  return {
    from: formatDate(days[0]?.date ?? ctx.today),
    to: formatDate(ctx.today),
    scoredDays: scored.length,
    averageSleep: sleep === null ? null : formatMinutes(sleep),
    averageSleepMinutes: round(sleep),
    averageHrvMs: round(avg(days.map((d) => d.hrvMs))),
    averageRestingHr: round(avg(days.map((d) => d.restingHr))),
    averageStrain: round(avg(days.map((d) => d.strain)), 1),
    // Sleep on a date is the night before it.
    days: days
      .slice(-14)
      .reverse()
      .map((d) => ({
        date: formatDate(d.date),
        sleep: d.sleepMinutes === null ? null : formatMinutes(d.sleepMinutes),
        hrvMs: d.hrvMs,
        restingHr: d.restingHr,
        strain: d.strain,
        scored: d.scoreState === "scored",
      })),
  };
}

const getStats = defineTool({
  name: "get_stats",
  description:
    "Numbers about the past, computed exactly: habit consistency, streaks and totals; tasks done; workouts, sets, volume, top weights and last sessions; sleep, HRV, resting heart rate and strain averages. Use it for every question about how much, how often, how consistent, a streak, a best, an average or a trend, and quote its numbers as given. Pick 7, 30 or 90 days: this week or the last week is 7, this month or the last month is 30, the last few months or this quarter is 90.",
  writes: false,
  schema: z.object({
    topic: z.enum(["habits", "tasks", "training", "health"]),
    days: z
      .union([z.literal(7), z.literal(30), z.literal(90)])
      .optional()
      .describe("7, 30 or 90; default 30"),
    habit: z.string().max(100).optional().describe("One habit by name, for its day by day amounts"),
    exercise: z.string().max(100).optional().describe("One exercise by name, for its top weights and last session"),
  }),
  run(input, { ctx }) {
    const range = (CONSISTENCY_RANGES as readonly number[]).includes(input.days ?? 30) ? ((input.days ?? 30) as ConsistencyRange) : 30;
    const data =
      input.topic === "habits"
        ? habitStats(ctx, range, input.habit)
        : input.topic === "tasks"
          ? taskStats(ctx, range)
          : input.topic === "training"
            ? trainingStats(ctx, range, input.exercise)
            : healthStats(ctx, range);
    return { data: { ...data, notTracked: NOT_TRACKED } };
  },
});

registerTool(getStats as AgentTool);
