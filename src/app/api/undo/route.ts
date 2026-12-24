import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { makeCtx, systemNow } from "@/server/clock";
import { getDb } from "@/server/db";
import { calendarProposals } from "@/server/db/schema";
import { undoBatch } from "@/server/actions/service";
import { eventsAddedBy, removeEvents } from "@/server/services/calendar";
import { badRequest, withSession } from "@/server/http";

export const dynamic = "force-dynamic";

const body = z.object({ batchId: z.number().int().positive() });

/** The person's Undo. Blocks that were approved onto Google Calendar are taken off it again. */
export const POST = withSession(async (req: Request) => {
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return badRequest();
  const db = getDb();
  const ctx = makeCtx(db, systemNow());
  const added = eventsAddedBy(ctx, parsed.data.batchId);
  const result = undoBatch(db, parsed.data.batchId, systemNow());
  let calendarKept = false;
  if (result.ok && added.length > 0) {
    // Only blocks Undo actually removed; one that had to stay keeps its event.
    const gone = added.filter((e) => !db.select({ id: calendarProposals.id }).from(calendarProposals).where(eq(calendarProposals.id, e.id)).get());
    calendarKept = !(await removeEvents(ctx, gone));
  }
  revalidatePath("/", "layout");
  return NextResponse.json({ ...result, calendarKept });
});
