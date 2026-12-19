import { desc, eq } from "drizzle-orm";
import type { Db } from "@/server/db";
import { journalEntries } from "@/server/db/schema";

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
