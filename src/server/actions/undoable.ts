import { cookies } from "next/headers";
import { encodeUndoOffer, UNDO_COOKIE, UNDO_COOKIE_SECONDS } from "@/domain/undoOffer";
import { makeCtx, type Ctx } from "../clock";
import { getDb } from "../db";
import { openBatch, recordChange } from "./service";
import type { Writer } from "./writer";

/**
 * For server actions: records the change, then offers Undo on this device through a short lived cookie that
 * the page turns into a toast. offer false records it (for Activity) without a toast, for changes the same
 * control reverses, such as a list's own Undo.
 */
export async function undoable(fn: (ctx: Ctx, w: Writer) => string, opts: { offer?: boolean } = {}): Promise<void> {
  const db = getDb();
  const { batchId, message } = recordChange(db, makeCtx(db), fn);
  await offerUndo(batchId, message, opts);
}

/**
 * For a change that must wait on something first, such as fetching a link or reading a PDF. The writes
 * after the wait still all go into one batch; there is no transaction around the wait.
 */
export async function undoableAsync(fn: (ctx: Ctx, w: Writer) => Promise<string>, opts: { offer?: boolean } = {}): Promise<void> {
  const db = getDb();
  const batch = openBatch(db, { transcript: null, source: "app" });
  batch.writer.setTool("app");
  const message = await fn(makeCtx(db), batch.writer);
  batch.addSummary(message);
  await offerUndo(batch.id(), message, opts);
}

async function offerUndo(batchId: number | null, message: string, opts: { offer?: boolean }): Promise<void> {
  if (batchId === null || opts.offer === false) return;
  (await cookies()).set(UNDO_COOKIE, encodeUndoOffer({ id: batchId, message }), { path: "/", maxAge: UNDO_COOKIE_SECONDS, sameSite: "lax" });
}
