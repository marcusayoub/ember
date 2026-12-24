import { and, desc, eq, gte, isNull } from "drizzle-orm";
import type { Ctx } from "../clock";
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
export function openBatch(db: Db, opts: { transcript: string | null; source: "voice" | "text" | "checkin" | "app" }): BatchHandle {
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

/**
 * Runs one user change as one batch: every row it writes is recorded, so Undo (the toast, or Activity for
 * 24 hours) reverses all of it in one go. fn returns the line that names the change. Nothing is recorded when
 * fn writes nothing, and a throw rolls back the change and the batch together.
 */
export function recordChange(db: Db, ctx: Ctx, fn: (ctx: Ctx, w: Writer) => string): { batchId: number | null; message: string } {
  const batch = openBatch(db, { transcript: null, source: "app" });
  const message = inBatch(db, batch, (w) => {
    w.setTool("app");
    const line = fn(ctx, w);
    batch.addSummary(line);
    return line;
  });
  return { batchId: batch.id(), message };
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

/** For each table, the columns in other tables that point at its rows. */
function references(db: Db): Map<string, Array<{ table: string; column: string }>> {
  const map = new Map<string, Array<{ table: string; column: string }>>();
  const tables = db.$client.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '__drizzle%'").all() as Array<{ name: string }>;
  for (const { name } of tables) {
    const keys = db.$client.pragma(`foreign_key_list("${name.replace(/"/g, "")}")`) as Array<{ table: string; from: string }>;
    for (const k of keys) map.set(k.table, [...(map.get(k.table) ?? []), { table: name, column: k.from }]);
  }
  return map;
}

type Refs = ReturnType<typeof references>;
const quote = (name: string) => `"${name.replace(/"/g, "")}"`;

/** Rows that point at this one, as table and id. */
function dependents(db: Db, refs: Refs, table: string, id: number): Array<{ table: string; id: number }> {
  return (refs.get(table) ?? []).flatMap((r) =>
    (db.$client.prepare(`SELECT rowid AS id FROM ${quote(r.table)} WHERE ${quote(r.column)} = ?`).all(id) as Array<{ id: number }>).map((row) => ({ table: r.table, id: row.id })),
  );
}

/**
 * Which of a batch's rows Undo must leave alone: rows edited since, and rows it created that other rows have come
 * to point at since (removing one would take them with it, such as sets added to a logged workout). A row the
 * batch itself pointed at a created row does not count, since Undo points it back first. A created
 * row the batch also made children for keeps those children, so a habit never loses its schedule.
 */
function rowsToKeep(db: Db, refs: Refs, list: Array<typeof actions.$inferSelect>): Set<string> {
  const key = (table: string, id: number) => `${table}:${id}`;
  const created = new Set(list.filter((a) => a.before === null).map((a) => key(a.targetTable, a.targetId)));
  const keep = new Set<string>();
  for (const a of list) {
    if (!(a.targetTable in TABLES)) continue;
    if (!sameRow(readRow(db, a.targetTable as TableName, a.targetId), a.after)) keep.add(key(a.targetTable, a.targetId));
  }
  // Rows this batch changed and Undo puts back as they were, so they stop pointing at what it created,
  // such as a habit moved into a new group in the same message.
  const restored = new Set(list.filter((a) => a.before !== null && a.after !== null && !keep.has(key(a.targetTable, a.targetId))).map((a) => key(a.targetTable, a.targetId)));
  for (const a of list) {
    if (!(a.targetTable in TABLES) || a.before !== null || keep.has(key(a.targetTable, a.targetId))) continue;
    const blocked = dependents(db, refs, a.targetTable, a.targetId).some((d) => !created.has(key(d.table, d.id)) && !restored.has(key(d.table, d.id)));
    if (blocked) keep.add(key(a.targetTable, a.targetId));
  }
  // A kept parent keeps the children this batch made for it.
  let grew = true;
  while (grew) {
    grew = false;
    for (const k of [...keep]) {
      const [table, id] = [k.slice(0, k.lastIndexOf(":")), Number(k.slice(k.lastIndexOf(":") + 1))];
      for (const d of dependents(db, refs, table, id)) {
        const dk = key(d.table, d.id);
        if (created.has(dk) && !keep.has(dk)) {
          keep.add(dk);
          grew = true;
        }
      }
    }
  }
  return keep;
}

/**
 * Reverses a whole batch in one transaction, leaving alone the rows rowsToKeep names; each is reported as
 * skipped, so the user hears that part of it stayed.
 */
export function undoBatch(db: Db, batchId: number, now: Date): UndoResult {
  return db.transaction((tx) => {
    const batch = tx.select().from(actionBatches).where(eq(actionBatches.id, batchId)).get();
    if (!batch) return { ok: false, reason: "not_found", reversed: 0, skipped: [] } as UndoResult;
    if (batch.undoneAt) return { ok: false, reason: "already_undone", reversed: 0, skipped: [] } as UndoResult;
    if (new Date(batch.createdAt).getTime() < now.getTime() - UNDO_WINDOW_MS) {
      return { ok: false, reason: "expired", reversed: 0, skipped: [] } as UndoResult;
    }
    const list = tx.select().from(actions).where(eq(actions.batchId, batchId)).orderBy(desc(actions.id)).all();
    const keep = rowsToKeep(db, references(db), list);
    const skipped: UndoResult["skipped"] = [];
    let reversed = 0;
    const stamp = now.toISOString();
    for (const a of list) {
      const table = a.targetTable as TableName;
      if (!(table in TABLES)) continue;
      if (keep.has(`${table}:${a.targetId}`)) {
        skipped.push({ table, id: a.targetId });
        continue;
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const t: any = TABLES[table];
      if (a.before === null) {
        tx.delete(t).where(eq(t.id, a.targetId)).run();
      } else if (a.after === null) {
        // A deleted row comes back with its original id.
        tx.insert(t).values(a.before).run();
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

/**
 * Folds a follow up change the person made in the same tap into a batch's record, so Undo still reverses the
 * row: the plan's time blocks, created by the batch and approved by that same Approve tap, are the one case.
 */
export function absorbIntoBatch(db: Db, batchId: number, table: TableName, ids: number[]): void {
  for (const id of ids) {
    const row = readRow(db, table, id);
    if (!row) continue;
    db.update(actions)
      .set({ after: row })
      .where(and(eq(actions.batchId, batchId), eq(actions.targetTable, table), eq(actions.targetId, id), isNull(actions.undoneAt)))
      .run();
  }
}

/** Batches from the last 24 hours, newest first, for the activity log. */
export function recentBatches(db: Db, now: Date) {
  const since = new Date(now.getTime() - UNDO_WINDOW_MS).toISOString();
  return db.select().from(actionBatches).where(gte(actionBatches.createdAt, since)).orderBy(desc(actionBatches.id)).all();
}

export function openBatches(db: Db) {
  return db.select().from(actionBatches).where(and(isNull(actionBatches.undoneAt))).all();
}
