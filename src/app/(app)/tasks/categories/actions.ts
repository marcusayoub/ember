"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { copy } from "@/copy";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { undoable } from "@/server/actions/undoable";
import { assertSession } from "@/server/session";
import {
  createCategory,
  deleteCategory,
  listCategories,
  moveCategory,
  renameCategory,
  reorderCategories,
  setCategoryCollapsed,
} from "@/server/services/taskCategories";
import { ServiceError } from "@/server/services/tasks";

export interface CategoryResult {
  ok?: boolean;
  error?: string;
}

const id = z.number().int().positive();

async function run(fn: (ctx: ReturnType<typeof makeCtx>) => void | Promise<void>): Promise<CategoryResult> {
  await assertSession();
  try {
    await fn(makeCtx(getDb()));
  } catch (e) {
    if (e instanceof ServiceError && e.code === "category_exists") return { error: copy.tasks.categories.exists };
    if (e instanceof ServiceError || e instanceof z.ZodError) return { error: copy.app.saveFailed };
    throw e;
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function setCategoryCollapsedAction(categoryId: number, collapsed: boolean): Promise<CategoryResult> {
  return run((ctx) => setCategoryCollapsed(ctx, id.parse(categoryId), z.boolean().parse(collapsed)));
}

export async function createCategoryAction(_prev: CategoryResult, form: FormData): Promise<CategoryResult> {
  return run(() =>
    undoable((c, w) => {
      const created = createCategory(c, String(form.get("name") ?? ""), w);
      return copy.undo.categoryAdded(created.name);
    }),
  );
}

export async function renameCategoryAction(categoryId: number, _prev: CategoryResult, form: FormData): Promise<CategoryResult> {
  return run(() =>
    undoable((c, w) => {
      const name = String(form.get("name") ?? "");
      renameCategory(c, id.parse(categoryId), name, w);
      return copy.undo.categoryRenamed(name.trim());
    }),
  );
}

export async function moveCategoryAction(categoryId: number, direction: "up" | "down"): Promise<CategoryResult> {
  return run((ctx) => moveCategory(ctx, id.parse(categoryId), z.enum(["up", "down"]).parse(direction)));
}

/** The order the user dragged the categories into on Tasks. */
export async function reorderCategoriesAction(ids: number[]): Promise<CategoryResult> {
  return run((ctx) => reorderCategories(ctx, z.array(id).parse(ids)));
}

/** Only reached from the confirmation step, which names the tasks and where they go. */
export async function deleteCategoryAction(categoryId: number, moveTo: number | null): Promise<CategoryResult> {
  return run(() =>
    undoable((c, w) => {
      const category = listCategories(c).find((x) => x.id === id.parse(categoryId));
      if (!category) throw new ServiceError("category_not_found");
      deleteCategory(c, category.id, moveTo === null ? null : id.parse(moveTo), w);
      return copy.undo.categoryDeleted(category.name);
    }),
  );
}
