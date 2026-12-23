"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { copy } from "@/copy";
import { undoable } from "@/server/actions/undoable";
import { createMemory, deleteMemory, getMemory, memoryTopic, updateMemory } from "@/server/services/memories";
import { ServiceError } from "@/server/services/tasks";
import { assertSession } from "@/server/session";

export interface MemoryResult {
  ok?: boolean;
  error?: string;
}

const id = z.number().int().positive();

async function run(fn: () => Promise<void>): Promise<MemoryResult> {
  await assertSession();
  try {
    await fn();
  } catch (e) {
    if (e instanceof ServiceError && e.code === "memory_exists") return { error: copy.memories.exists };
    if (e instanceof ServiceError && e.code === "memory_full") return { error: copy.memories.full };
    if (e instanceof ServiceError || e instanceof z.ZodError) return { error: copy.app.saveFailed };
    throw e;
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function createMemoryAction(_prev: MemoryResult, form: FormData): Promise<MemoryResult> {
  return run(() =>
    undoable((ctx, w) => {
      const m = createMemory(ctx, { text: String(form.get("text") ?? ""), topic: memoryTopic.parse(form.get("topic") ?? "other"), source: "user" }, w);
      return copy.undo.memoryAdded(m.text);
    }),
  );
}

export async function updateMemoryAction(memoryId: number, _prev: MemoryResult, form: FormData): Promise<MemoryResult> {
  return run(() =>
    undoable((ctx, w) => {
      const m = updateMemory(ctx, id.parse(memoryId), { text: String(form.get("text") ?? "") }, w);
      return copy.undo.memoryChanged(m.text);
    }),
  );
}

export async function deleteMemoryAction(memoryId: number): Promise<MemoryResult> {
  return run(() =>
    undoable((ctx, w) => {
      const m = getMemory(ctx, id.parse(memoryId));
      deleteMemory(ctx, m.id, w);
      return copy.undo.memoryDeleted(m.text);
    }),
  );
}
