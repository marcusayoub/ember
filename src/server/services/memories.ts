// What Ember knows: short lasting facts about the person. Every write goes through a Writer, so Undo reverses it.
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { directWriter, type Writer } from "../actions/writer";
import type { Ctx } from "../clock";
import { memories, MEMORY_TOPICS } from "../db/schema";
import { ServiceError } from "./tasks";

export type MemoryRow = typeof memories.$inferSelect;
export const memoryText = z.string().trim().min(3).max(200);
export const memoryTopic = z.enum(MEMORY_TOPICS);

/** At most this many, so the instructions stay short. */
export const MEMORY_LIMIT = 60;

export function listMemories(ctx: Ctx): MemoryRow[] {
  return ctx.db.select().from(memories).orderBy(asc(memories.createdAt), asc(memories.id)).all();
}

export function getMemory(ctx: Ctx, id: number): MemoryRow {
  const m = ctx.db.select().from(memories).where(eq(memories.id, id)).get();
  if (!m) throw new ServiceError("memory_not_found");
  return m;
}

export function createMemory(ctx: Ctx, input: { text: string; topic?: string; source: "ember" | "user" }, w: Writer = directWriter(ctx.db)): MemoryRow {
  const text = memoryText.parse(input.text);
  const list = listMemories(ctx);
  if (list.length >= MEMORY_LIMIT) throw new ServiceError("memory_full");
  if (list.some((m) => m.text.toLowerCase() === text.toLowerCase())) throw new ServiceError("memory_exists");
  return w.insert("memories", { text, topic: memoryTopic.parse(input.topic ?? "other"), source: input.source, createdAt: ctx.now.toISOString() }) as MemoryRow;
}

export function updateMemory(ctx: Ctx, id: number, input: { text?: string; topic?: string }, w: Writer = directWriter(ctx.db)): MemoryRow {
  getMemory(ctx, id);
  const patch: Record<string, unknown> = { updatedAt: ctx.now.toISOString() };
  if (input.text !== undefined) patch.text = memoryText.parse(input.text);
  if (input.topic !== undefined) patch.topic = memoryTopic.parse(input.topic);
  return w.update("memories", id, patch) as MemoryRow;
}

export function deleteMemory(ctx: Ctx, id: number, w: Writer = directWriter(ctx.db)): void {
  getMemory(ctx, id);
  w.delete("memories", id);
}
