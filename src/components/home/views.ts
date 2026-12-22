import type { HabitItem } from "@/components/habits/HabitList";
import type { TaskItem } from "@/components/tasks/TaskList";
import type { HabitView } from "@/server/services/habits";
import type { TaskView } from "@/server/services/tasks";

/** Plain props for the habit list, built on the server. */
export function habitItem(h: HabitView): HabitItem {
  return {
    id: h.id,
    name: h.name,
    note: h.note,
    groupId: h.groupId,
    kind: h.version.kind,
    unit: h.version.unit,
    target: h.version.kind === "measured" ? (h.version.target ?? 1) : 1,
    frequency: h.version.frequency,
    timesPerWeek: h.version.timesPerWeek,
    amount: h.streak.today.amount,
    complete: h.streak.today.complete,
    current: h.streak.current,
    best: h.streak.best,
    unitLabel: h.streak.unit,
    week: h.streak.week,
    due: h.status === "active" && h.streak.today.due,
    paused: h.streak.today.paused,
    archived: h.status === "archived",
  };
}

export function taskItem(t: TaskView): TaskItem {
  return { id: t.id, title: t.title, done: Boolean(t.completedAt), goalTitle: t.goalTitle, goalId: t.goalId, rolloverCount: t.rolloverCount };
}

/** For lists that mix categories, so each row says which category it is in. */
export function taskItemWithCategory(t: TaskView): TaskItem {
  return { ...taskItem(t), categoryName: t.categoryName };
}
