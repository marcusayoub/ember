import { and, desc, eq, like } from "drizzle-orm";
import { z } from "zod";
import { isDateStr } from "@/domain/dates";
import type { Ctx } from "../clock";
import { journalEntries } from "../db/schema";
import { directWriter, type Writer } from "../actions/writer";
import { ServiceError } from "./tasks";

export type JournalEntry = typeof journalEntries.$inferSelect;

/**
 * Journal service for the user's own pages. Agent code must not import this module:
 * it reads the journal only through src/agent/journalAccess.ts.
 */

const entryText = z.string().trim().min(1).max(50_000);

/** Every entry is private at creation. */
export function createJournalEntry(ctx: Ctx, input: { text: string; date?: string }, w: Writer = directWriter(ctx.db)): JournalEntry {
  const text = entryText.parse(input.text);
  const date = input.date && isDateStr(input.date) ? input.date : ctx.today;
  return w.insert("journal_entries", { date, text, sharedWithAgent: false }) as JournalEntry;
}

export function updateJournalText(ctx: Ctx, id: number, text: string, w: Writer = directWriter(ctx.db)): void {
  const clean = entryText.parse(text);
  if (!getJournalEntry(ctx, id)) throw new ServiceError("not_found");
  w.update("journal_entries", id, { text: clean, updatedAt: ctx.now.toISOString() });
}

export function setJournalShared(ctx: Ctx, id: number, shared: boolean, w: Writer = directWriter(ctx.db)): void {
  if (!getJournalEntry(ctx, id)) throw new ServiceError("not_found");
  w.update("journal_entries", id, { sharedWithAgent: shared });
}

export function deleteJournalEntry(ctx: Ctx, id: number, w: Writer = directWriter(ctx.db)): void {
  w.delete("journal_entries", id);
}

export function getJournalEntry(ctx: Ctx, id: number): JournalEntry | null {
  return ctx.db.select().from(journalEntries).where(eq(journalEntries.id, id)).get() ?? null;
}

/** The user's own search, from the journal page only. */
export function listJournal(ctx: Ctx, q?: string): JournalEntry[] {
  const term = q?.trim();
  return ctx.db
    .select()
    .from(journalEntries)
    .where(term ? and(like(journalEntries.text, `%${term.replace(/[%_]/g, "")}%`)) : undefined)
    .orderBy(desc(journalEntries.date), desc(journalEntries.id))
    .limit(200)
    .all();
}
