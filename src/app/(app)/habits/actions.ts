"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { copy } from "@/copy";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { undoable } from "@/server/actions/undoable";
import { assertSession } from "@/server/session";
import { arrangeHabits, arrangeInput, createGroup, deleteGroup, getGroup, moveGroup, renameGroup } from "@/server/services/habitGroups";
import { ServiceError } from "@/server/services/tasks";
import type { NameResult } from "@/components/ui/NameListManager";

const id = z.number().int().positive();

async function run(fn: (ctx: ReturnType<typeof makeCtx>) => void | Promise<void>): Promise<NameResult> {
  await assertSession();
  try {
    await fn(makeCtx(getDb()));
  } catch (e) {
    if (e instanceof ServiceError && e.code === "group_exists") return { error: copy.habits.groups.exists };
    if (e instanceof ServiceError || e instanceof z.ZodError) return { error: copy.app.saveFailed };
    throw e;
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function createGroupAction(_prev: NameResult, form: FormData): Promise<NameResult> {
  return run(() =>
    undoable((c, w) => {
      const g = createGroup(c, String(form.get("name") ?? ""), w);
      return copy.undo.groupAdded(g.name);
    }),
  );
}

export async function renameGroupAction(groupId: number, _prev: NameResult, form: FormData): Promise<NameResult> {
  return run(() =>
    undoable((c, w) => {
      const name = String(form.get("name") ?? "");
      renameGroup(c, id.parse(groupId), name, w);
      return copy.undo.groupRenamed(name.trim());
    }),
  );
}

/** Up and down are undone by moving back, like dragging. */
export async function moveGroupAction(groupId: number, direction: "up" | "down"): Promise<NameResult> {
  return run((ctx) => moveGroup(ctx, id.parse(groupId), z.enum(["up", "down"]).parse(direction)));
}

/** Only reached from the confirmation step, which says how many habits the group has and where they go. */
export async function deleteGroupAction(groupId: number, moveTo: number | null): Promise<NameResult> {
  return run(() =>
    undoable((c, w) => {
      const g = getGroup(c, id.parse(groupId));
      deleteGroup(c, g.id, moveTo === null ? null : id.parse(moveTo), w);
      return copy.undo.groupDeleted(g.name);
    }),
  );
}

/** The order and groups the user dragged their habits into in Edit. */
export async function arrangeHabitsAction(sections: z.input<typeof arrangeInput>): Promise<NameResult> {
  return run((ctx) => arrangeHabits(ctx, arrangeInput.parse(sections)));
}
