"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { copy, formatTime } from "@/copy";
import { formatDate, isValidTimeZone, localDate } from "@/domain/dates";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { undoable } from "@/server/actions/undoable";
import { approveProposal, dismissProposal } from "@/server/services/calendar";
import { assertSession } from "@/server/session";
import { updateSettings } from "@/server/settings";

const id = z.number().int().positive();

/** The user's approval. This is the only request that writes an event to Google. */
export async function approveProposalAction(proposalId: number): Promise<{ message: string; ok: boolean }> {
  await assertSession();
  const ctx = makeCtx(getDb());
  try {
    const r = await approveProposal(ctx, id.parse(proposalId));
    revalidatePath("/", "layout");
    switch (r.kind) {
      case "approved":
      case "already":
        return { ok: true, message: copy.calendar.approved };
      case "moved": {
        const tz = ctx.settings.timezone;
        const s = new Date(r.start);
        return { ok: false, message: `${copy.calendar.moved}\n${formatDate(localDate(s, tz))} ${copy.calendar.range(formatTime(s, tz), formatTime(new Date(r.end), tz))}` };
      }
      case "no_slot":
        return { ok: false, message: copy.calendar.noSlot };
      default:
        return { ok: false, message: copy.app.notConnected };
    }
  } catch {
    return { ok: false, message: copy.calendar.failed };
  }
}

export async function dismissProposalAction(proposalId: number): Promise<void> {
  await assertSession();
  await undoable((c, w) => {
    const title = dismissProposal(c, id.parse(proposalId), w);
    return copy.undo.proposalDismissed(title ?? "");
  });
  revalidatePath("/", "layout");
}

/** Sets the app's one time zone from the calendar's picker. Same setting as Settings, same undo. */
export async function setTimezoneAction(timezone: string): Promise<{ ok: boolean }> {
  await assertSession();
  const parsed = z.string().max(100).refine(isValidTimeZone).safeParse(timezone);
  if (!parsed.success) return { ok: false };
  await undoable((c, w) => {
    updateSettings(c.db, { timezone: parsed.data }, w);
    return copy.undo.settingsSaved;
  });
  revalidatePath("/", "layout");
  return { ok: true };
}
