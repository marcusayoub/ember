import { addDays, type DateStr, dayOfWeek, weekStartOf } from "./dates";

export const MUSCLE_GROUPS = ["Chest", "Back", "Shoulders", "Arms", "Legs", "Core"] as const;
export type MuscleGroup = (typeof MUSCLE_GROUPS)[number];

export function estimatedOneRepMax(weightKg: number, reps: number): number {
  if (reps === 1) return weightKg;
  return weightKg * (1 + reps / 30);
}

export interface StrengthSet {
  workoutId: number;
  date: DateStr;
  reps: number;
  weightKg: number;
  isWarmup: boolean;
}

export interface StrengthPoint {
  date: DateStr;
  workoutId: number;
  value: number;
}

export interface StrengthSeries {
  kind: "e1rm" | "reps";
  points: StrengthPoint[];
}

/**
 * Best estimated one rep max per session for one lift, from working sets of 1 to 12 reps.
 * A bodyweight lift that never had added weight plots best reps per session instead.
 */
export function strengthSeries(sets: StrengthSet[], isBodyweight: boolean): StrengthSeries {
  const working = sets.filter((s) => !s.isWarmup && s.reps > 0);
  const anyWeight = working.some((s) => s.weightKg > 0);
  const kind: StrengthSeries["kind"] = isBodyweight && !anyWeight ? "reps" : "e1rm";

  const bySession = new Map<number, StrengthPoint>();
  for (const s of working) {
    let value: number;
    if (kind === "reps") {
      value = s.reps;
    } else {
      if (s.reps > 12 || s.weightKg <= 0) continue;
      value = estimatedOneRepMax(s.weightKg, s.reps);
    }
    const prev = bySession.get(s.workoutId);
    if (!prev || value > prev.value) bySession.set(s.workoutId, { date: s.date, workoutId: s.workoutId, value: Math.round(value * 100) / 100 });
  }
  const points = [...bySession.values()].sort((a, b) => (a.date === b.date ? a.workoutId - b.workoutId : a.date < b.date ? -1 : 1));
  return { kind, points };
}

export type StrengthRange = "3m" | "1y" | "all";

export function filterRange<T extends { date: DateStr }>(points: T[], range: StrengthRange, today: DateStr): T[] {
  if (range === "all") return points;
  const from = range === "3m" ? addDays(today, -91) : addDays(today, -365);
  return points.filter((p) => p.date >= from && p.date <= today);
}

export type GroupTotals = Record<MuscleGroup, number>;

const emptyTotals = (): GroupTotals => ({ Chest: 0, Back: 0, Shoulders: 0, Arms: 0, Legs: 0, Core: 0 });

export function radarTotals(sets: Array<{ date: DateStr; muscleGroup: string; isWarmup: boolean }>, today: DateStr) {
  const currentFrom = addDays(today, -27);
  const previousFrom = addDays(today, -55);
  const current = emptyTotals();
  const previous = emptyTotals();
  for (const s of sets) {
    if (s.isWarmup) continue;
    if (!(MUSCLE_GROUPS as readonly string[]).includes(s.muscleGroup)) continue;
    const g = s.muscleGroup as MuscleGroup;
    if (s.date >= currentFrom && s.date <= today) current[g] += 1;
    else if (s.date >= previousFrom && s.date < currentFrom) previous[g] += 1;
  }
  return { current, previous };
}

/** A saved workout as the week view needs it: the ISO weekdays it is planned for, from the day it was saved. */
export interface PlannedWorkout {
  name: string;
  days: number[];
  from: DateStr;
}

/** done: trained. missed: planned, past, not trained. due: planned today, not trained yet. planned: a later day this week. */
export type DayState = "done" | "missed" | "due" | "planned" | "rest" | "before";

export interface ConsistencyDay {
  date: DateStr;
  /** ISO weekday, Monday 1. */
  weekday: number;
  /** Names of the saved workouts planned that day. */
  plan: string[];
  state: DayState;
  today: boolean;
}

export interface ConsistencyWeek {
  start: DateStr;
  days: ConsistencyDay[];
  /** Days with a planned workout, from the start date. */
  planned: number;
  /** Days trained so far, planned or not. */
  trained: number;
  /** Trained days counted against the planned ones, so a workout on a rest day makes up a missed day in the same week. */
  done: number;
}

export interface Consistency {
  /** The first day counted: the day the user started using the app, or else the earliest workout or saved workout; never after today. */
  start: DateStr;
  thisWeek: ConsistencyWeek;
  /** Finished weeks since the start, newest first, at most a year, leaving out empty weeks at the very start. */
  past: ConsistencyWeek[];
  /** Planned days done since the start; today counts once it is trained. */
  plannedDone: number;
  plannedSoFar: number;
  trainedDays: number;
  /** Weeks in a row with every planned day trained. The current week counts once complete and never breaks the run. */
  fullWeeks: number;
}

const MAX_PAST_WEEKS = 52;

/** The week view: this week's planned and trained days, and every finished week since the start. Computed from logs, never stored. */
export function consistency(input: { trainedDays: DateStr[]; planned: PlannedWorkout[]; today: DateStr; weekStart: number; start?: DateStr }): Consistency {
  const { today, planned } = input;
  const trained = new Set(input.trainedDays.filter((d) => d <= today));
  const earliest = [...trained, ...planned.map((p) => p.from), today].reduce((a, b) => (b < a ? b : a));
  // The day the user started using the app, when known; nothing before it is shown or counted.
  const start = input.start && input.start <= today ? input.start : earliest;
  for (const d of trained) if (d < start) trained.delete(d);

  const planFor = (date: DateStr): string[] => {
    if (date < start) return [];
    const wd = dayOfWeek(date);
    return planned.filter((p) => p.from <= date && p.days.includes(wd)).map((p) => p.name);
  };
  const stateOf = (date: DateStr, plan: string[]): DayState => {
    if (date < start) return "before";
    if (date > today) return plan.length > 0 ? "planned" : "rest";
    if (trained.has(date)) return "done";
    if (plan.length === 0) return "rest";
    return date === today ? "due" : "missed";
  };
  const week = (ws: DateStr): ConsistencyWeek => {
    const days = Array.from({ length: 7 }, (_, i) => {
      const date = addDays(ws, i);
      const plan = planFor(date);
      return { date, weekday: dayOfWeek(date), plan, state: stateOf(date, plan), today: date === today };
    });
    const plannedN = days.filter((d) => d.plan.length > 0).length;
    const trainedN = days.filter((d) => d.state === "done").length;
    return { start: ws, days, planned: plannedN, trained: trainedN, done: plannedN > 0 ? Math.min(trainedN, plannedN) : trainedN };
  };

  const thisStart = weekStartOf(today, input.weekStart);
  const thisWeek = week(thisStart);
  const pastAll: ConsistencyWeek[] = [];
  for (let ws = weekStartOf(start, input.weekStart); ws < thisStart; ws = addDays(ws, 7)) pastAll.push(week(ws));
  // A first week with nothing planned or trained, such as a split saved on a Sunday, is not shown.
  while (pastAll.length > 0 && pastAll[0]!.planned === 0 && pastAll[0]!.trained === 0) pastAll.shift();
  pastAll.reverse();

  let plannedDone = 0;
  let plannedSoFar = 0;
  for (const w of pastAll) {
    plannedSoFar += w.planned;
    plannedDone += Math.min(w.trained, w.planned);
  }
  const elapsed = thisWeek.days.filter((d) => d.plan.length > 0 && (d.date < today || (d.date === today && d.state === "done"))).length;
  plannedSoFar += elapsed;
  plannedDone += Math.min(thisWeek.trained, elapsed);

  let fullWeeks = thisWeek.planned > 0 && thisWeek.trained >= thisWeek.planned ? 1 : 0;
  for (const w of pastAll) {
    if (w.planned === 0) continue;
    if (w.trained < w.planned) break;
    fullWeeks++;
  }

  return { start, thisWeek, past: pastAll.slice(0, MAX_PAST_WEEKS), plannedDone, plannedSoFar, trainedDays: trained.size, fullWeeks };
}
