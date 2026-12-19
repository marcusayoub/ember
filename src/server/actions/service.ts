import { and, desc, eq, gte, isNull } from "drizzle-orm";
import type { Db } from "../db";
import { actionBatches, actions } from "../db/schema";
import { syncLibraryFts } from "../services/libraryIndex";
import { readRow, recordingWriter, TABLES, type TableName, type Writer } from "./writer";

export const UNDO_WINDOW_MS = 24 * 60 * 60_000;

export interface BatchHandle {
  writer: Writer;
  /** Batch id, or null if nothing was written. */
  id(): number | null;
  addSummary(line: string): void;
}

/**
 * Opens a batch for one utterance. The batch row is created on the first write,
 * so an utterance that saves nothing leaves no empty batch.
 */
export function openBatch(db: Db, opts: { transcript: string | null; source: "voice" | "text" | "checkin" }): BatchHandle {
  let id: number | null = null;
  const summary: string[] = [];
  const ensure = () => {
    if (id === null) {
      id = db.insert(actionBatches).values({ transcript: opts.transcript, source: opts.source, summary }).returning({ id: actionBatches.id }).get().id;
    }
    return id;
  };
  return {
    writer: recordingWriter(db, ensure),
    id: () => id,
    addSummary(line) {
      summary.push(line);
      if (id !== null) db.update(actionBatches).set({ summary }).where(eq(actionBatches.id, id)).run();
    },
  };
}

/** Runs fn inside one transaction with the batch's writer. */
export function inBatch<T>(db: Db, batch: BatchHandle, fn: (w: Writer) => T): T {
  return db.transaction(() => fn(batch.writer));
}

const stable = (v: unknown) => JSON.stringify(v, Object.keys((v as object) ?? {}).sort());

function sameRow(a: Record<string, unknown> | null, b: Record<string, unknown> | null): boolean {
  if (a === null || b === null) return a === b;
  return stable(a) === stable(b);
}

export interface UndoResult {
  ok: boolean;
  reason?: "not_found" | "already_undone" | "expired";
  reversed: number;
  /** Items that changed after the batch and were left alone. */
  skipped: Array<{ table: string; id: number }>;
}

/** Reverses a whole batch in one transaction. Rows edited after the batch are left alone. */
export function undoBatch(db: Db, batchId: number, now: Date): UndoResult {
  return db.transaction((tx) => {
    const batch = tx.select().from(actionBatches).where(eq(actionBatches.id, batchId)).get();
    if (!batch) return { ok: false, reason: "not_found", reversed: 0, skipped: [] } as UndoResult;
    if (batch.undoneAt) return { ok: false, reason: "already_undone", reversed: 0, skipped: [] } as UndoResult;
    if (new Date(batch.createdAt).getTime() < now.getTime() - UNDO_WINDOW_MS) {
      return { ok: false, reason: "expired", reversed: 0, skipped: [] } as UndoResult;
    }
    const list = tx.select().from(actions).where(eq(actions.batchId, batchId)).orderBy(desc(actions.id)).all();
    const skipped: UndoResult["skipped"] = [];
    let reversed = 0;
    const stamp = now.toISOString();
    for (const a of list) {
      const table = a.targetTable as TableName;
      if (!(table in TABLES)) continue;
      const current = readRow(db, table, a.targetId);
      if (!sameRow(current, a.after)) {
        skipped.push({ table, id: a.targetId });
        continue;
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const t: any = TABLES[table];
      if (a.before === null) {
        tx.delete(t).where(eq(t.id, a.targetId)).run();
      } else {
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { id: _id, ...restore } = a.before;
        tx.update(t).set(restore).where(eq(t.id, a.targetId)).run();
      }
      tx.update(actions).set({ undoneAt: stamp }).where(eq(actions.id, a.id)).run();
      reversed += 1;
    }
    tx.update(actionBatches).set({ undoneAt: stamp }).where(eq(actionBatches.id, batchId)).run();
    // Keep the search index in step with restored or removed library items.
    for (const a of list) if (a.targetTable === "library_items") syncLibraryFts(db, a.targetId);
    return { ok: true, reversed, skipped };
  });
}

/** Batches from the last 24 hours, newest first, for the activity log. */
export function recentBatches(db: Db, now: Date) {
  const since = new Date(now.getTime() - UNDO_WINDOW_MS).toISOString();
  return db.select().from(actionBatches).where(gte(actionBatches.createdAt, since)).orderBy(desc(actionBatches.id)).all();
}

export function openBatches(db: Db) {
  return db.select().from(actionBatches).where(and(isNull(actionBatches.undoneAt))).all();
}
