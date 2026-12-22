import { min } from "drizzle-orm";
import { type DateStr, localDate } from "@/domain/dates";
import type { Ctx } from "../clock";
import { habitLogs, habitVersions, workoutRoutines, workouts } from "../db/schema";

/**
 * The day the user started using the app, for every consistency view: the first day a habit,
 * a habit log, a workout or a saved workout exists. Never after today. Views start here and
 * never reach back to days before it.
 */
export function trackingStart(ctx: Ctx): DateStr {
  const version = ctx.db.select({ d: min(habitVersions.effectiveFrom) }).from(habitVersions).get()?.d;
  const log = ctx.db.select({ d: min(habitLogs.date) }).from(habitLogs).get()?.d;
  const workout = ctx.db.select({ d: min(workouts.date) }).from(workouts).get()?.d;
  const routine = ctx.db.select({ d: min(workoutRoutines.createdAt) }).from(workoutRoutines).get()?.d;
  const candidates = [version, log, workout, routine ? localDate(new Date(routine), ctx.settings.timezone) : null, ctx.today];
  return candidates.filter((d): d is string => Boolean(d)).reduce((a, b) => (b < a ? b : a));
}
