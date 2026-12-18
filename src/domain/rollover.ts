import { type DateStr, diffDays } from "./dates";

export interface RolloverTask {
  id: number;
  scheduledDate: DateStr;
  rolloverCount: number;
  completedAt: string | null;
  deletedAt: string | null;
}

export interface RolloverChange {
  id: number;
  scheduledDate: DateStr;
  rolloverCount: number;
  lastRolloverDate: DateStr;
}

/**
 * Moves every open task dated before today to today.
 * The count rises by one for each day the task slid, so a missed night is still counted.
 * Idempotent: once moved, a task is dated today and the second run finds nothing.
 */
export function planRollover(tasks: RolloverTask[], today: DateStr): RolloverChange[] {
  const out: RolloverChange[] = [];
  for (const t of tasks) {
    if (t.completedAt || t.deletedAt) continue;
    if (t.scheduledDate >= today) continue;
    out.push({
      id: t.id,
      scheduledDate: today,
      rolloverCount: t.rolloverCount + diffDays(t.scheduledDate, today),
      lastRolloverDate: today,
    });
  }
  return out;
}

/** A hand reschedule to a future date resets the count. */
export function rescheduleTask(task: { rolloverCount: number }, newDate: DateStr, today: DateStr) {
  return { scheduledDate: newDate, rolloverCount: newDate > today ? 0 : task.rolloverCount };
}

export const AVOIDANCE_THRESHOLD = 3;
