"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { copy } from "@/copy";
import { LIST_FORMATS } from "@/domain/listFormats";
import { undoable } from "@/server/actions/undoable";
import { dayPlanInput, placeTask, rankSpot, setDayPlan, setListFormat, startTry, stopTry, unplaceTask } from "@/server/services/listFormats";
import { deleteTask, getTask, rescheduleTask, ServiceError } from "@/server/services/tasks";
import { formatDate } from "@/domain/dates";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { assertSession } from "@/server/session";

const formatInput = z.enum(LIST_FORMATS);

export interface FormatActionResult {
  ok?: boolean;
  error?: string;
}

async function run(fn: () => Promise<void>): Promise<FormatActionResult> {
  await assertSession();
  try {
    await fn();
  } catch (e) {
    if (e instanceof ServiceError && e.code === "format_full") return { error: copy.formats.full };
    if (e instanceof z.ZodError || e instanceof ServiceError) return { error: copy.app.saveFailed };
    throw e;
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Switches the Tasks page to a format, with Undo. Choosing a format on its own ends a running try. */
export async function chooseFormatAction(format: string): Promise<FormatActionResult> {
  return run(async () => {
    const f = formatInput.parse(format);
    await undoable((c, w) => {
      stopTry(c, w);
      setListFormat(c, f, w);
      return copy.undo.formatSwitched(copy.formats.names[f]);
    });
  });
}

/** Starts a 7 day try of a format, which switches to it, with Undo. */
export async function tryFormatAction(format: string): Promise<FormatActionResult> {
  return run(async () => {
    const f = formatInput.parse(format);
    await undoable((c, w) => {
      startTry(c, f, w);
      return copy.undo.tryStarted(copy.formats.names[f]);
    });
  });
}

const markedInput = z.enum(LIST_FORMATS).exclude(["simple"]);
const taskId = z.number().int().positive();

function spotName(format: string, spot: string): string {
  return copy.formats.spots[format]?.[spot] ?? spot;
}

/** Puts a task in a section of a format for today, with Undo. The task itself is not changed. */
export async function placeTaskAction(id: number, format: string, spot: string): Promise<FormatActionResult> {
  return run(async () => {
    const f = markedInput.parse(format);
    const t = getTask(makeCtx(getDb()), taskId.parse(id));
    if (!t) throw new ServiceError("task_not_found");
    await undoable((c, w) => {
      placeTask(c, { taskId: t.id, format: f, spot: z.string().min(1).max(40).parse(spot) }, w);
      return copy.undo.taskPlaced(t.title, spotName(f, spot));
    });
  });
}

/** Takes a task out of a format's sections, back to Not placed yet, with Undo. */
export async function unplaceTaskAction(id: number, format: string): Promise<FormatActionResult> {
  return run(async () => {
    const f = markedInput.parse(format);
    const t = getTask(makeCtx(getDb()), taskId.parse(id));
    if (!t) throw new ServiceError("task_not_found");
    await undoable((c, w) => {
      unplaceTask(c, t.id, f, w);
      return copy.undo.taskPlaced(t.title, spotName(f, "unplaced"));
    });
  });
}

/** Sets the order of the tasks in one section for a day, such as the Six in order ranking, with Undo. */
export async function rankSpotAction(format: string, spot: string, date: string, ids: number[]): Promise<FormatActionResult> {
  return run(async () => {
    const f = markedInput.parse(format);
    const sp = z.string().min(1).max(40).parse(spot);
    const d = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).parse(date);
    const list = z.array(taskId).max(50).parse(ids);
    await undoable((c, w) => {
      rankSpot(c, f, sp, d, list, w);
      return copy.undo.spotRanked(spotName(f, sp));
    });
  });
}

const dayInput = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** Deletes the tasks sorted into Drop, after the user confirmed, all in one change that Undo restores. */
export async function deleteDroppedAction(ids: number[]): Promise<FormatActionResult> {
  return run(async () => {
    const list = z.array(taskId).min(1).max(100).parse(ids);
    const ctx = makeCtx(getDb());
    const live = list.filter((id) => {
      const t = getTask(ctx, id);
      return t && !t.deletedAt;
    });
    if (live.length === 0) return;
    await undoable((c, w) => {
      for (const id of live) deleteTask(c, id, w);
      return copy.undo.tasksDeleted(live.length);
    });
  });
}

/** Moves a task to another day with the usual reschedule, from Schedule in Four boxes, with Undo. */
export async function rescheduleFromFormatAction(id: number, date: string): Promise<FormatActionResult> {
  return run(async () => {
    const t = getTask(makeCtx(getDb()), taskId.parse(id));
    if (!t || t.deletedAt) throw new ServiceError("task_not_found");
    const d = dayInput.parse(date);
    await undoable((c, w) => {
      rescheduleTask(c, t.id, d, w);
      return copy.undo.taskMovedDay(t.title, formatDate(d));
    });
  });
}

/** Saves today's result and why for the Outcome list, with Undo. A chosen goal is only referred to, never changed. */
export async function setOutcomeAction(input: { outcome: string; outcomeWhy: string; goalId: number | null }): Promise<FormatActionResult> {
  return run(async () => {
    const p = dayPlanInput.pick({ outcome: true, outcomeWhy: true, goalId: true }).parse(input);
    await undoable((c, w) => {
      setDayPlan(c, c.today, p, w);
      return copy.undo.planSaved;
    });
  });
}
