"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { copy, formatTime } from "@/copy";
import { formatDate, isValidTimeZone, localDate } from "@/domain/dates";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { undoable } from "@/server/actions/undoable";
import { approveMany, approveProposal, dismissProposal } from "@/server/services/calendar";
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

const ids = z.array(id).min(1).max(50);

/** The user's one tap on several waiting blocks. Each goes to Google with its own fixed event id, one after another. */
export async function approveProposalsAction(proposalIds: number[]): Promise<{ added: number; left: number; message: string }> {
  await assertSession();
  const ctx = makeCtx(getDb());
  const results = await approveMany(ctx, ids.parse(proposalIds));
  revalidatePath("/", "layout");
  const added = results.filter((r) => r.result.kind === "approved" || r.result.kind === "already").length;
  const left = results.length - added;
  if (added === 0 && results.some((r) => r.result.kind === "not_connected")) return { added, left, message: copy.app.notConnected };
  const lines = [...(added > 0 ? [copy.calendar.addedCount(added)] : []), ...(left > 0 ? [copy.calendar.leftCount(left)] : [])];
  return { added, left, message: lines.join("\n") };
}

/** Dismisses the chosen blocks in one batch, so one Undo brings them all back. */
export async function dismissProposalsAction(proposalIds: number[]): Promise<void> {
  await assertSession();
  const chosen = ids.parse(proposalIds);
  await undoable((c, w) => {
    for (const p of chosen) dismissProposal(c, p, w);
    return copy.undo.proposalsDismissed(chosen.length);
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
