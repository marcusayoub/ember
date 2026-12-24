import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { cancelPending, confirmPending } from "@/agent/runner";
import { copy, formatTime } from "@/copy";
import { formatDate, localDate } from "@/domain/dates";
import type { ActionCard } from "@/domain/actionCards";
import type { Ctx } from "@/server/clock";
import { approveMany, proposalsCreatedBy } from "@/server/services/calendar";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { badRequest, withSession } from "@/server/http";

export const dynamic = "force-dynamic";

const field = z.union([z.string().max(300), z.number().min(0).max(1440)]);
const body = z.object({
  id: z.number().int().positive(),
  action: z.enum(["confirm", "cancel"]),
  // For a draft: steps the person removed, and fields they edited. Each step is checked again before it runs.
  remove: z.array(z.number().int().min(0).max(20)).max(20).optional(),
  edits: z.record(z.string().regex(/^\d{1,2}$/), z.object({ title: field, name: field, date: field, at: field, minutes: field }).partial()).optional(),
});

/** The person's tap on a confirm card. This route is the only way a pending delete or bulk change runs. */
export const POST = withSession(async (req: Request) => {
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return badRequest();
  const ctx = makeCtx(getDb());
  if (parsed.data.action === "cancel") {
    cancelPending(ctx, parsed.data.id);
    return NextResponse.json({ kind: "cancelled" });
  }
  try {
    const result = await confirmPending(ctx, parsed.data.id, { remove: parsed.data.remove, edits: parsed.data.edits });
    if (result.kind !== "done") return NextResponse.json(result);
    // Approving a plan in the chat also puts its calendar blocks on Google Calendar: this tap is the person's approval.
    const ids = result.batchId ? proposalsCreatedBy(ctx, result.batchId) : [];
    const cards = ids.length > 0 ? withCalendarResults(ctx, result.cards, await approveMany(ctx, ids)) : result.cards;
    revalidatePath("/", "layout");
    return NextResponse.json({ ...result, cards, card: cards[0] ?? result.card });
  } catch {
    return NextResponse.json({ kind: "failed" }, { status: 500 });
  }
});

/** Calendar cards, in the order the blocks were made, show what happened when each was approved. */
function withCalendarResults(ctx: Ctx, cards: ActionCard[], results: Awaited<ReturnType<typeof approveMany>>): ActionCard[] {
  const a = copy.ember.cards.action;
  const tz = ctx.settings.timezone;
  let n = 0;
  return cards.map((c) => {
    if (c.kind !== "calendar") return c;
    const r = results[n++];
    if (!r) return c;
    const { proposalId: _drop, ...rest } = c;
    void _drop;
    switch (r.result.kind) {
      case "approved":
      case "already":
        return { ...rest, action: a.onCalendar };
      case "moved": {
        const s = new Date(r.result.start);
        return { ...rest, action: a.newTime, detail: `${formatDate(localDate(s, tz))}, ${copy.calendar.range(formatTime(s, tz), formatTime(new Date(r.result.end), tz))}`, proposalId: r.id };
      }
      case "no_slot":
        return { ...rest, action: a.noFreeTime, proposalId: r.id };
      default:
        return { ...rest, action: a.notAdded, proposalId: r.id };
    }
  });
}
