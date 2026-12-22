"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { copy } from "@/copy";
import { formatShortDate, isDateStr } from "@/domain/dates";
import { undoable } from "@/server/actions/undoable";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { LIFE_AREAS } from "@/server/db/schema";
import {
  createGoal,
  createMilestone,
  deleteMilestone,
  getMilestone,
  setMilestoneAchieved,
  updateGoal,
  updateMilestone,
} from "@/server/services/goals";
import {
  clearHabitDay,
  createHabit,
  getHabit,
  logHabit,
  pauseHabit,
  resumeHabit,
  setHabitDayAmount,
  setHabitStatus,
  updateHabit,
} from "@/server/services/habits";
import { createTask, deleteTask, linkTask, reorderTasks, setTaskCategory, renameTask, rescheduleTask, restoreTask, ServiceError, setTaskDone } from "@/server/services/tasks";
import { assertSession } from "@/server/session";

export interface ActionResult {
  ok?: boolean;
  error?: string;
}

const id = z.coerce.number().int().positive();

async function run(fn: () => void | Promise<void>, paths: string[] = ["/"]): Promise<ActionResult> {
  await assertSession();
  try {
    await fn();
  } catch (e) {
    if (e instanceof ServiceError && e.code === "too_old") return { error: copy.habits.tooOld };
    if (e instanceof ServiceError || e instanceof z.ZodError) return { error: copy.app.saveFailed };
    throw e;
  }
  for (const p of paths) revalidatePath(p, p === "/" ? "layout" : "page");
  return { ok: true };
}

const ctx = () => makeCtx(getDb());

// Habits

function habitOrThrow(habitId: number) {
  const h = getHabit(ctx(), id.parse(habitId));
  if (!h) throw new ServiceError("not_found");
  return h;
}

/**
 * A yes or no tick is undone by tapping it again, so it saves without a toast. An amount adds to the day and
 * has no other way back, so it offers Undo.
 */
export async function logHabitAction(habitId: number, amount?: number): Promise<ActionResult> {
  return run(async () => {
    const h = habitOrThrow(habitId);
    if (h.version.kind !== "measured") return void logHabit(ctx(), { habitId: h.id, amount }, "tap");
    await undoable((c, w) => {
      logHabit(c, { habitId: h.id, amount }, "tap", w);
      return copy.undo.habitAmount(amount ?? 0, h.version.unit, h.name);
    });
  });
}

/** Clearing a measured day drops its amounts, so it offers Undo; clearing a tick is undone by ticking again. */
export async function clearHabitTodayAction(habitId: number): Promise<ActionResult> {
  return run(async () => {
    const h = habitOrThrow(habitId);
    if (h.version.kind !== "measured") return void clearHabitDay(ctx(), h.id, ctx().today);
    await undoable((c, w) => {
      clearHabitDay(c, h.id, c.today, w);
      return copy.undo.habitCleared(h.name);
    });
  });
}

export async function setHabitDayAction(habitId: number, date: string, amount: number): Promise<ActionResult> {
  return run(async () => {
    if (!isDateStr(date)) throw new ServiceError("bad_date");
    const h = habitOrThrow(habitId);
    const value = z.number().min(0).max(100000).parse(amount);
    await undoable((c, w) => {
      setHabitDayAmount(c, h.id, date, value, w);
      return copy.undo.habitDay(h.name, formatShortDate(date));
    });
  }, ["/", `/habits/${habitId}`]);
}

function scheduleFrom(form: FormData) {
  const kind = form.get("kind") === "measured" ? "measured" : "yes_no";
  const frequency = form.get("frequency") === "weekly" ? "weekly" : "daily";
  const num = (k: string) => {
    const v = String(form.get(k) ?? "").trim();
    return v === "" ? null : Number(v);
  };
  return {
    kind,
    target: kind === "measured" ? num("target") : null,
    unit: kind === "measured" ? String(form.get("unit") ?? "").trim() || null : null,
    frequency,
    timesPerWeek: frequency === "weekly" ? num("timesPerWeek") : null,
  } as const;
}

/** The group and note fields, when the form has them. An empty group means No group; a form without the field leaves the group alone. */
function groupAndNote(form: FormData) {
  const group = form.has("groupId") ? String(form.get("groupId") ?? "") : undefined;
  return {
    groupId: group === undefined ? undefined : group === "" ? null : id.parse(Number(group)),
    note: form.has("note") ? String(form.get("note") ?? "") : undefined,
  };
}

export async function createHabitAction(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const res = await run(
    () =>
      undoable((c, w) => {
        const h = createHabit(c, { name: String(form.get("name") ?? ""), ...groupAndNote(form), schedule: scheduleFrom(form) }, w);
        return copy.undo.habitAdded(h.name);
      }),
    ["/", "/habits"],
  );
  if (res.ok) redirect("/habits");
  return res;
}

/** From the Add sheet on Habits: saves and stays on the page, so the sheet closes and the toast offers Undo. */
export async function addHabitAction(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  return run(
    () =>
      undoable((c, w) => {
        const h = createHabit(c, { name: String(form.get("name") ?? ""), ...groupAndNote(form), schedule: scheduleFrom(form) }, w);
        return copy.undo.habitAdded(h.name);
      }),
    ["/", "/habits"],
  );
}

export async function updateHabitAction(habitId: number, _prev: ActionResult, form: FormData): Promise<ActionResult> {
  return run(
    () =>
      undoable((c, w) => {
        const name = String(form.get("name") ?? "");
        updateHabit(c, id.parse(habitId), { name, ...groupAndNote(form), schedule: scheduleFrom(form) }, w);
        return copy.undo.habitSaved(name.trim());
      }),
    ["/", "/habits", `/habits/${habitId}`],
  );
}

export async function pauseHabitAction(habitId: number, paused: boolean): Promise<ActionResult> {
  return run(() => {
    if (paused) pauseHabit(ctx(), id.parse(habitId));
    else resumeHabit(ctx(), id.parse(habitId));
  }, ["/", "/habits", `/habits/${habitId}`]);
}

export async function archiveHabitAction(habitId: number, archived: boolean): Promise<ActionResult> {
  return run(() => setHabitStatus(ctx(), id.parse(habitId), archived ? "archived" : "active"), ["/", "/habits", `/habits/${habitId}`]);
}

// Tasks

export async function setTaskDoneAction(taskId: number, done: boolean): Promise<ActionResult> {
  return run(() => {
    setTaskDone(ctx(), id.parse(taskId), done);
  }, ["/", "/goals"]);
}

export async function createTaskAction(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  return run(
    () =>
      undoable((c, w) => {
        const milestone = String(form.get("milestoneId") ?? "");
        const category = String(form.get("categoryId") ?? "");
        const date = String(form.get("scheduledDate") ?? "");
        const t = createTask(
          c,
          { title: String(form.get("title") ?? ""), scheduledDate: date || undefined, milestoneId: milestone ? Number(milestone) : null, categoryId: category ? Number(category) : null },
          w,
        );
        return copy.undo.taskAdded(t.title);
      }),
    ["/", "/goals"],
  );
}

export async function updateTaskAction(taskId: number, _prev: ActionResult, form: FormData): Promise<ActionResult> {
  const res = await run(
    () =>
      undoable((c, w) => {
        const tid = id.parse(taskId);
        const t = renameTask(c, tid, String(form.get("title") ?? ""), w);
        const date = String(form.get("scheduledDate") ?? "");
        if (date) rescheduleTask(c, tid, date, w);
        const milestone = String(form.get("milestoneId") ?? "");
        linkTask(c, tid, milestone ? Number(milestone) : null, w);
        if (form.has("categoryId")) {
          const category = String(form.get("categoryId") ?? "");
          setTaskCategory(c, tid, category ? Number(category) : null, w);
        }
        return copy.undo.taskSaved(t.title);
      }),
    ["/", "/goals", `/tasks/${taskId}`],
  );
  return res;
}

export async function deleteTaskAction(taskId: number): Promise<ActionResult> {
  const res = await run(
    () =>
      undoable((c, w) => {
        const t = deleteTask(c, id.parse(taskId), w);
        return copy.undo.taskDeleted(t.title);
      }),
    ["/", "/goals"],
  );
  if (res.ok) redirect("/tasks");
  return res;
}

/** Delete from a list, staying on the page; the list shows its own Undo, so this one is for Activity only. */
export async function removeTaskAction(taskId: number): Promise<ActionResult> {
  return run(() =>
    undoable(
      (c, w) => {
        const t = deleteTask(c, id.parse(taskId), w);
        return copy.undo.taskDeleted(t.title);
      },
      { offer: false },
    ),
  );
}

/** The order of one list after the user dragged a task in it. */
export async function reorderTasksAction(taskIds: number[]): Promise<ActionResult> {
  return run(() => {
    reorderTasks(ctx(), z.array(id).parse(taskIds));
  });
}

export async function restoreTaskAction(taskId: number): Promise<ActionResult> {
  return run(() => {
    restoreTask(ctx(), id.parse(taskId));
  });
}

// Goals

function goalFields(form: FormData) {
  return {
    title: String(form.get("title") ?? ""),
    area: z.enum(LIFE_AREAS).parse(form.get("area")),
    why: String(form.get("why") ?? ""),
    targetDate: String(form.get("targetDate") ?? ""),
  };
}

export async function createGoalAction(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  let goalId = 0;
  const res = await run(
    () =>
      undoable((c, w) => {
        const g = createGoal(c, goalFields(form), w);
        goalId = g.id;
        const firstMilestone = String(form.get("milestone") ?? "").trim();
        if (firstMilestone) createMilestone(c, { goalId: g.id, title: firstMilestone, targetDate: String(form.get("milestoneDate") ?? "") }, w);
        return copy.undo.goalAdded(g.title);
      }),
    ["/", "/goals"],
  );
  if (res.ok) redirect(`/goals/${goalId}`);
  return res;
}

export async function updateGoalAction(goalId: number, _prev: ActionResult, form: FormData): Promise<ActionResult> {
  return run(
    () =>
      undoable((c, w) => {
        const fields = goalFields(form);
        updateGoal(c, id.parse(goalId), { ...fields, status: z.enum(["active", "achieved", "dropped"]).parse(form.get("status")) }, w);
        return copy.undo.goalSaved(fields.title.trim());
      }),
    ["/", "/goals", `/goals/${goalId}`],
  );
}

export async function createMilestoneAction(goalId: number, _prev: ActionResult, form: FormData): Promise<ActionResult> {
  return run(
    () =>
      undoable((c, w) => {
        const m = createMilestone(
          c,
          { goalId: id.parse(goalId), title: String(form.get("title") ?? ""), measure: String(form.get("measure") ?? ""), targetDate: String(form.get("targetDate") ?? "") },
          w,
        );
        return copy.undo.milestoneAdded(m.title);
      }),
    ["/", "/goals", `/goals/${goalId}`],
  );
}

export async function updateMilestoneAction(milestoneId: number, goalId: number, _prev: ActionResult, form: FormData): Promise<ActionResult> {
  return run(
    () =>
      undoable((c, w) => {
        const title = String(form.get("title") ?? "");
        updateMilestone(c, id.parse(milestoneId), { title, measure: String(form.get("measure") ?? ""), targetDate: String(form.get("targetDate") ?? "") }, w);
        return copy.undo.milestoneSaved(title.trim());
      }),
    ["/", `/goals/${goalId}`],
  );
}

export async function setMilestoneAchievedAction(milestoneId: number, goalId: number, achieved: boolean): Promise<ActionResult> {
  return run(() => setMilestoneAchieved(ctx(), id.parse(milestoneId), achieved), ["/", "/goals", `/goals/${goalId}`]);
}

export async function deleteMilestoneAction(milestoneId: number, goalId: number): Promise<ActionResult> {
  return run(
    () =>
      undoable((c, w) => {
        const m = getMilestone(c, id.parse(milestoneId));
        if (!m) throw new ServiceError("milestone_not_found");
        deleteMilestone(c, m.id, w);
        return copy.undo.milestoneDeleted(m.title);
      }),
    ["/", "/goals", `/goals/${goalId}`],
  );
}
