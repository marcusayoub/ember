import { and, desc, eq, gte } from "drizzle-orm";
import { z } from "zod";
import type { Ctx } from "../clock";
import { calendarProposals } from "../db/schema";
import { directWriter, type Writer } from "../actions/writer";

export const proposalInput = z.object({
  taskId: z.number().int().positive().nullable().default(null),
  title: z.string().trim().min(1).max(300),
  startAt: z.iso.datetime(),
  endAt: z.iso.datetime(),
});

/** A pending time block. Nothing is written to Google here; only the user's approval does that. */
export function createProposal(ctx: Ctx, input: z.input<typeof proposalInput>, w: Writer = directWriter(ctx.db)) {
  const d = proposalInput.parse(input);
  if (new Date(d.endAt) <= new Date(d.startAt)) throw new Error("end before start");
  return w.insert("calendar_proposals", { taskId: d.taskId, title: d.title, startAt: d.startAt, endAt: d.endAt, status: "pending" }) as unknown as typeof calendarProposals.$inferSelect;
}

export function pendingProposals(ctx: Ctx) {
  return ctx.db.select().from(calendarProposals).where(eq(calendarProposals.status, "pending")).orderBy(desc(calendarProposals.startAt)).all();
}

/** Proposals approved in the last half hour, so the page can confirm them after it refreshes. */
export function recentlyApproved(ctx: Ctx) {
  const since = new Date(ctx.now.getTime() - 30 * 60_000).toISOString();
  return ctx.db
    .select()
    .from(calendarProposals)
    .where(and(eq(calendarProposals.status, "approved"), gte(calendarProposals.approvedAt, since)))
    .orderBy(desc(calendarProposals.startAt))
    .all();
}

export function getProposal(ctx: Ctx, id: number) {
  return ctx.db.select().from(calendarProposals).where(and(eq(calendarProposals.id, id))).get() ?? null;
}
