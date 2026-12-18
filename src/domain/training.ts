import { addDays, type DateStr, weekStartOf } from "./dates";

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

export interface HeatCell {
  date: DateStr;
  sets: number;
  future: boolean;
}

/** 52 weeks of days, one column per week, shaded by working sets. */
export function heatmap(sets: Array<{ date: DateStr; isWarmup: boolean }>, today: DateStr, weekStart: number) {
  const counts = new Map<DateStr, number>();
  for (const s of sets) if (!s.isWarmup) counts.set(s.date, (counts.get(s.date) ?? 0) + 1);
  const lastWeek = weekStartOf(today, weekStart);
  const firstWeek = addDays(lastWeek, -51 * 7);
  const weeks: HeatCell[][] = [];
  let max = 0;
  for (let w = 0; w < 52; w++) {
    const ws = addDays(firstWeek, w * 7);
    const col: HeatCell[] = [];
    for (let d = 0; d < 7; d++) {
      const date = addDays(ws, d);
      const n = counts.get(date) ?? 0;
      max = Math.max(max, n);
      col.push({ date, sets: n, future: date > today });
    }
    weeks.push(col);
  }
  return { weeks, max };
}
