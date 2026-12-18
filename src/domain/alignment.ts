import { addDays, type DateStr, diffDays } from "./dates";

export interface AlignmentTask {
  scheduledDate: DateStr;
  milestoneId: number | null;
  deletedAt: string | null;
}

/** Linked tasks over all tasks scheduled in the last 7 days, including today. Null when there are none. */
export function linkedPercentage(tasks: AlignmentTask[], today: DateStr) {
  const from = addDays(today, -6);
  const inWindow = tasks.filter((t) => !t.deletedAt && t.scheduledDate >= from && t.scheduledDate <= today);
  if (inWindow.length === 0) return null;
  const linked = inWindow.filter((t) => t.milestoneId !== null).length;
  return { linked, total: inWindow.length, percent: Math.round((linked / inWindow.length) * 100) };
}

export interface MilestoneForNext {
  title: string;
  goalTitle: string;
  goalStatus: string;
  targetDate: DateStr | null;
  achievedAt: string | null;
}

export function nextMilestone(milestones: MilestoneForNext[], today: DateStr) {
  const open = milestones
    .filter((m) => m.goalStatus === "active" && !m.achievedAt && m.targetDate)
    .sort((a, b) => ((a.targetDate ?? "") < (b.targetDate ?? "") ? -1 : 1));
  const m = open[0];
  if (!m || !m.targetDate) return null;
  return { title: m.title, goalTitle: m.goalTitle, daysRemaining: diffDays(today, m.targetDate) };
}

export function milestoneProgress(tasks: Array<{ completedAt: string | null; deletedAt: string | null }>) {
  const live = tasks.filter((t) => !t.deletedAt);
  return { done: live.filter((t) => t.completedAt).length, total: live.length };
}

export function goalProgress(milestones: Array<{ achievedAt: string | null }>) {
  return { achieved: milestones.filter((m) => m.achievedAt).length, total: milestones.length };
}
