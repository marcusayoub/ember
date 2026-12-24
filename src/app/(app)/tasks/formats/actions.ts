"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { copy } from "@/copy";
import { LIST_FORMATS } from "@/domain/listFormats";
import { undoable } from "@/server/actions/undoable";
import { dayPlanInput, finishInput, finishTry, fitDayBlocks, setFormatExtras, placeTask, timedBlocks, rankSpot, setDayPlan, setListFormat, startTry, stopTry, unplaceTask } from "@/server/services/listFormats";
import { deleteTask, getTask, rescheduleTask, ServiceError } from "@/server/services/tasks";
import { formatDate, localDate } from "@/domain/dates";
import { createProposal, pendingProposals } from "@/server/services/proposals";
import { calendarConnection, upcomingEvents } from "@/server/services/calendar";
import type { Ctx } from "@/server/clock";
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
    if (e instanceof ServiceError && e.code === "nothing_to_add") return { error: copy.formats.blocksNothingToAdd };
    if (e instanceof ServiceError && e.code === "not_connected") return { error: copy.formats.blocksNotConnected };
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

/** Today's timed calendar events, as busy time. Their text is never read, only their times. */
async function todayBusy(ctx: Ctx) {
  if (calendarConnection(ctx).state !== "connected") return [];
  const { events } = await upcomingEvents(ctx);
  return events.filter((e) => !e.allDay && localDate(e.start, ctx.settings.timezone) === ctx.today).map((e) => ({ start: e.start, end: e.end }));
}

/** Fits today's open tasks without a time into the free time, saved only in the app, with Undo. */
export async function fitBlocksAction(): Promise<FormatActionResult> {
  return run(async () => {
    const busy = await todayBusy(makeCtx(getDb()));
    await undoable((c, w) => {
      const r = fitDayBlocks(c, busy, w);
      return r.placed ? copy.undo.blocksFitted(r.placed, r.left) : copy.formats.blocksNothingToFit;
    });
  });
}

/** Gives one task a time and length in Day blocks, with Undo. */
export async function setBlockTimeAction(id: number, startAt: string, minutes: number): Promise<FormatActionResult> {
  return run(async () => {
    const t = getTask(makeCtx(getDb()), taskId.parse(id));
    if (!t || t.deletedAt) throw new ServiceError("task_not_found");
    const at = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).parse(startAt);
    const len = z.number().int().min(5).max(720).parse(minutes);
    await undoable((c, w) => {
      placeTask(c, { taskId: t.id, format: "blocks", spot: "block", startAt: at, minutes: len }, w);
      return copy.undo.blockTimed(t.title, at);
    });
  });
}

/**
 * Turns today's open timed blocks into pending time blocks, the same as Ember's proposals. Nothing reaches Google
 * until the user approves them. A block already waiting is not proposed twice.
 */
export async function addBlocksToCalendarAction(): Promise<FormatActionResult> {
  return run(async () => {
    const ctx = makeCtx(getDb());
    if (calendarConnection(ctx).state !== "connected") throw new ServiceError("not_connected");
    const waiting = new Set(pendingProposals(ctx).map((p) => `${p.taskId}|${p.startAt}`));
    const blocks = timedBlocks(ctx, ctx.today)
      .filter((b) => b.end > ctx.now)
      .map((b) => ({ ...b, task: getTask(ctx, b.taskId) }))
      .filter((b) => b.task && !b.task.completedAt && !b.task.deletedAt && !waiting.has(`${b.taskId}|${b.start.toISOString()}`));
    if (blocks.length === 0) throw new ServiceError("nothing_to_add");
    await undoable((c, w) => {
      for (const b of blocks) createProposal(c, { taskId: b.taskId, title: b.task?.title ?? "", startAt: b.start.toISOString(), endAt: b.end.toISOString() }, w);
      return copy.undo.blocksProposed(blocks.length);
    });
  });
}

/** Turns an extra on or off, with Undo. */
export async function setExtraAction(extra: string, on: boolean): Promise<FormatActionResult> {
  return run(async () => {
    const e = z.enum(["toBe", "hardest"]).parse(extra);
    const value = z.boolean().parse(on);
    await undoable((c, w) => {
      setFormatExtras(c, { [e]: value }, w);
      return copy.undo.extrasSaved(copy.formats.names[e], value);
    });
  });
}

/** Saves who the user wants to be today, for the To be extra, with Undo. */
export async function setToBeAction(words: string): Promise<FormatActionResult> {
  return run(async () => {
    const toBe = dayPlanInput.shape.toBe.parse(words);
    await undoable((c, w) => {
      setDayPlan(c, c.today, { toBe }, w);
      return copy.undo.toBeSaved;
    });
  });
}

/** Chooses today's hardest task, for the Hardest first extra, with Undo. The task itself is not changed. */
export async function setHardestAction(id: number | null): Promise<FormatActionResult> {
  return run(async () => {
    const tid = taskId.nullable().parse(id);
    const t = tid === null ? null : getTask(makeCtx(getDb()), tid);
    if (tid !== null && (!t || t.deletedAt)) throw new ServiceError("task_not_found");
    await undoable((c, w) => {
      setDayPlan(c, c.today, { hardestTaskId: tid }, w);
      return t ? copy.undo.hardestSaved(t.title) : copy.undo.planSaved;
    });
  });
}

/** Saves how a 7 day try felt and what comes next, with Undo. */
export async function finishTryAction(input: { feeling: string; note?: string; decision: string }): Promise<FormatActionResult> {
  return run(async () => {
    const p = finishInput.parse(input);
    await undoable((c, w) => {
      finishTry(c, p, w);
      return copy.undo.tryFinished(p.decision);
    });
  });
}
