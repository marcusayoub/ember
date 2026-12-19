"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { copy } from "@/copy";
import { isDateStr } from "@/domain/dates";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { LIFE_AREAS } from "@/server/db/schema";
import {
  createGoal,
  createMilestone,
  deleteMilestone,
  setMilestoneAchieved,
  updateGoal,
  updateMilestone,
} from "@/server/services/goals";
import {
  clearHabitDay,
  createHabit,
  logHabit,
  pauseHabit,
  resumeHabit,
  setHabitDayAmount,
  setHabitStatus,
  updateHabit,
} from "@/server/services/habits";
import { createTask, deleteTask, linkTask, renameTask, rescheduleTask, restoreTask, ServiceError, setTaskDone } from "@/server/services/tasks";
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

export async function logHabitAction(habitId: number, amount?: number): Promise<ActionResult> {
  return run(() => {
    logHabit(ctx(), { habitId: id.parse(habitId), amount }, "tap");
  });
}

export async function clearHabitTodayAction(habitId: number): Promise<ActionResult> {
  return run(() => {
    const c = ctx();
    clearHabitDay(c, id.parse(habitId), c.today);
  });
}

export async function setHabitDayAction(habitId: number, date: string, amount: number): Promise<ActionResult> {
  return run(() => {
    if (!isDateStr(date)) throw new ServiceError("bad_date");
    setHabitDayAmount(ctx(), id.parse(habitId), date, z.number().min(0).max(100000).parse(amount));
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

export async function createHabitAction(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const res = await run(() => {
    createHabit(ctx(), {
      name: String(form.get("name") ?? ""),
      area: z.enum(LIFE_AREAS).parse(form.get("area")),
      schedule: scheduleFrom(form),
    });
  }, ["/", "/habits"]);
  if (res.ok) redirect("/habits");
  return res;
}

export async function updateHabitAction(habitId: number, _prev: ActionResult, form: FormData): Promise<ActionResult> {
  return run(() => {
    updateHabit(ctx(), id.parse(habitId), {
      name: String(form.get("name") ?? ""),
      area: z.enum(LIFE_AREAS).parse(form.get("area")),
      schedule: scheduleFrom(form),
    });
  }, ["/", "/habits", `/habits/${habitId}`]);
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
  return run(() => {
    const milestone = String(form.get("milestoneId") ?? "");
    const date = String(form.get("scheduledDate") ?? "");
    createTask(ctx(), {
      title: String(form.get("title") ?? ""),
      scheduledDate: date || undefined,
      milestoneId: milestone ? Number(milestone) : null,
    });
  }, ["/", "/goals"]);
}

export async function updateTaskAction(taskId: number, _prev: ActionResult, form: FormData): Promise<ActionResult> {
  const res = await run(() => {
    const c = ctx();
    const tid = id.parse(taskId);
    renameTask(c, tid, String(form.get("title") ?? ""));
    const date = String(form.get("scheduledDate") ?? "");
    if (date) rescheduleTask(c, tid, date);
    const milestone = String(form.get("milestoneId") ?? "");
    linkTask(c, tid, milestone ? Number(milestone) : null);
  }, ["/", "/goals", `/tasks/${taskId}`]);
  return res;
}

export async function deleteTaskAction(taskId: number): Promise<ActionResult> {
  const res = await run(() => {
    deleteTask(ctx(), id.parse(taskId));
  }, ["/", "/goals"]);
  if (res.ok) redirect("/");
  return res;
}

/** Delete from a list, staying on the page so Undo can follow. */
export async function removeTaskAction(taskId: number): Promise<ActionResult> {
  return run(() => {
    deleteTask(ctx(), id.parse(taskId));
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
  const res = await run(() => {
    const c = ctx();
    const g = createGoal(c, goalFields(form));
    goalId = g.id;
    const firstMilestone = String(form.get("milestone") ?? "").trim();
    if (firstMilestone) createMilestone(c, { goalId: g.id, title: firstMilestone, targetDate: String(form.get("milestoneDate") ?? "") });
  }, ["/", "/goals"]);
  if (res.ok) redirect(`/goals/${goalId}`);
  return res;
}

export async function updateGoalAction(goalId: number, _prev: ActionResult, form: FormData): Promise<ActionResult> {
  return run(() => {
    updateGoal(ctx(), id.parse(goalId), { ...goalFields(form), status: z.enum(["active", "achieved", "dropped"]).parse(form.get("status")) });
  }, ["/", "/goals", `/goals/${goalId}`]);
}

export async function createMilestoneAction(goalId: number, _prev: ActionResult, form: FormData): Promise<ActionResult> {
  return run(() => {
    createMilestone(ctx(), {
      goalId: id.parse(goalId),
      title: String(form.get("title") ?? ""),
      measure: String(form.get("measure") ?? ""),
      targetDate: String(form.get("targetDate") ?? ""),
    });
  }, ["/", "/goals", `/goals/${goalId}`]);
}

export async function updateMilestoneAction(milestoneId: number, goalId: number, _prev: ActionResult, form: FormData): Promise<ActionResult> {
  return run(() => {
    updateMilestone(ctx(), id.parse(milestoneId), {
      title: String(form.get("title") ?? ""),
      measure: String(form.get("measure") ?? ""),
      targetDate: String(form.get("targetDate") ?? ""),
    });
  }, ["/", `/goals/${goalId}`]);
}

export async function setMilestoneAchievedAction(milestoneId: number, goalId: number, achieved: boolean): Promise<ActionResult> {
  return run(() => setMilestoneAchieved(ctx(), id.parse(milestoneId), achieved), ["/", "/goals", `/goals/${goalId}`]);
}

export async function deleteMilestoneAction(milestoneId: number, goalId: number): Promise<ActionResult> {
  return run(() => deleteMilestone(ctx(), id.parse(milestoneId)), ["/", "/goals", `/goals/${goalId}`]);
}
