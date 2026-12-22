import { desc, eq } from "drizzle-orm";
import type { Db } from "@/server/db";
import { journalEntries } from "@/server/db/schema";
import type { Ctx } from "@/server/clock";
import type { Writer } from "@/server/actions/writer";
import { createJournalEntry } from "@/server/services/journal";

/**
 * The only way agent code may read the journal.
 * Privacy is enforced here in SQL, not by instructions in a prompt: private rows never leave the database.
 */
export function listSharedJournalForAgent(db: Db, limit = 20): Array<{ id: number; date: string; text: string }> {
  return db
    .select({ id: journalEntries.id, date: journalEntries.date, text: journalEntries.text })
    .from(journalEntries)
    .where(eq(journalEntries.sharedWithAgent, true))
    .orderBy(desc(journalEntries.date), desc(journalEntries.id))
    .limit(limit)
    .all();
}

/**
 * The only way agent code may write the journal. Entries are always private:
 * agent code cannot share, edit, read back or delete a private entry.
 */
export function addPrivateJournalEntry(ctx: Ctx, input: { text: string; date?: string }, w: Writer): void {
  createJournalEntry(ctx, input, w);
}
