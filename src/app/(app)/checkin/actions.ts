"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { completeCheckin } from "@/agent/checkins";
import { addDays, isDateStr, zonedDateTimeToUtc } from "@/domain/dates";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { createProposal } from "@/server/services/proposals";
import { deleteTask, getTask, rescheduleTask, ServiceError } from "@/server/services/tasks";
import { assertSession } from "@/server/session";

export interface CheckinActionResult {
  ok?: boolean;
  error?: boolean;
}

const id = z.number().int().positive();
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

async function guard(fn: () => void): Promise<CheckinActionResult> {
  await assertSession();
  try {
    fn();
  } catch (e) {
    if (e instanceof ServiceError || e instanceof z.ZodError) return { error: true };
    throw e;
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Moves the task to tomorrow and proposes a one hour block at the chosen time. The proposal still needs approval. */
export async function avoidTomorrowAction(taskId: number, time: string): Promise<CheckinActionResult> {
  return guard(() => {
    const ctx = makeCtx(getDb());
    const task = getTask(ctx, id.parse(taskId));
    if (!task) throw new ServiceError("not_found");
    const tomorrow = addDays(ctx.today, 1);
    rescheduleTask(ctx, task.id, tomorrow);
    const start = zonedDateTimeToUtc(tomorrow, hhmm.parse(time), ctx.settings.timezone);
    createProposal(ctx, { taskId: task.id, title: task.title, startAt: start.toISOString(), endAt: new Date(start.getTime() + 3_600_000).toISOString() });
  });
}

export async function avoidRescheduleAction(taskId: number, date: string): Promise<CheckinActionResult> {
  return guard(() => {
    if (!isDateStr(date)) throw new ServiceError("bad_date");
    rescheduleTask(makeCtx(getDb()), id.parse(taskId), date);
  });
}

export async function avoidDeleteAction(taskId: number): Promise<CheckinActionResult> {
  return guard(() => {
    deleteTask(makeCtx(getDb()), id.parse(taskId));
  });
}

export async function completeCheckinAction(checkinId: number): Promise<CheckinActionResult> {
  return guard(() => {
    completeCheckin(makeCtx(getDb()), id.parse(checkinId));
  });
}
