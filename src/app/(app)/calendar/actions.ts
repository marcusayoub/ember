"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { copy, formatTime } from "@/copy";
import { formatDate, localDate } from "@/domain/dates";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { approveProposal, dismissProposal } from "@/server/services/calendar";
import { assertSession } from "@/server/session";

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
  dismissProposal(makeCtx(getDb()), id.parse(proposalId));
  revalidatePath("/", "layout");
}
