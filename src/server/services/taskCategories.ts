import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import type { Ctx } from "../clock";
import { taskCategories, tasks } from "../db/schema";
import { directWriter, type Writer } from "../actions/writer";
import { ServiceError } from "./tasks";

export type TaskCategoryRow = typeof taskCategories.$inferSelect;
export interface TaskCategoryView extends TaskCategoryRow {
  /** Open tasks scheduled for today in this category. */
  openToday: number;
}

export const categoryName = z.string().trim().min(1).max(60);

function all(ctx: Ctx): TaskCategoryRow[] {
  return ctx.db.select().from(taskCategories).orderBy(asc(taskCategories.position), asc(taskCategories.id)).all();
}

function get(ctx: Ctx, id: number): TaskCategoryRow {
  const row = ctx.db.select().from(taskCategories).where(eq(taskCategories.id, id)).get();
  if (!row) throw new ServiceError("category_not_found");
  return row;
}

function assertUnique(ctx: Ctx, name: string, exceptId?: number) {
  const clash = all(ctx).find((c) => c.id !== exceptId && c.name.toLowerCase() === name.toLowerCase());
  if (clash) throw new ServiceError("category_exists");
}

/** Categories in the user's order, each with its count of open tasks for today. */
export function listCategories(ctx: Ctx): TaskCategoryView[] {
  const counts = ctx.db
    .select({ categoryId: tasks.categoryId, n: sql<number>`count(*)` })
    .from(tasks)
    .where(and(eq(tasks.scheduledDate, ctx.today), isNull(tasks.completedAt), isNull(tasks.deletedAt)))
    .groupBy(tasks.categoryId)
    .all();
  return all(ctx).map((c) => ({ ...c, openToday: counts.find((x) => x.categoryId === c.id)?.n ?? 0 }));
}

export function createCategory(ctx: Ctx, name: string, w: Writer = directWriter(ctx.db)): TaskCategoryRow {
  const clean = categoryName.parse(name);
  assertUnique(ctx, clean);
  const last = all(ctx).at(-1);
  return w.insert("task_categories", { name: clean, position: (last?.position ?? -1) + 1, createdAt: ctx.now.toISOString() }) as TaskCategoryRow;
}

export function renameCategory(ctx: Ctx, id: number, name: string, w: Writer = directWriter(ctx.db)): void {
  const clean = categoryName.parse(name);
  get(ctx, id);
  assertUnique(ctx, clean, id);
  w.update("task_categories", id, { name: clean });
}

/** Swaps a category with its neighbour. Moving the first up or the last down does nothing. */
export function moveCategory(ctx: Ctx, id: number, direction: "up" | "down", w: Writer = directWriter(ctx.db)): void {
  ctx.db.transaction((tx) => {
    const list = tx.select().from(taskCategories).orderBy(asc(taskCategories.position), asc(taskCategories.id)).all();
    const i = list.findIndex((c) => c.id === id);
    if (i < 0) throw new ServiceError("category_not_found");
    const j = direction === "up" ? i - 1 : i + 1;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j]!, list[i]!];
    // Rewrite every position, so earlier ties or gaps cannot make a swap a no op.
    list.forEach((c, position) => {
      if (c.position !== position) w.update("task_categories", c.id, { position });
    });
  });
}

/** Saves the order the user dragged the categories into. It must name every category exactly once. */
export function reorderCategories(ctx: Ctx, ids: number[], w: Writer = directWriter(ctx.db)): void {
  const order = z.array(z.number().int().positive()).parse(ids);
  ctx.db.transaction((tx) => {
    const list = tx.select().from(taskCategories).all();
    const known = new Set(list.map((c) => c.id));
    if (order.length !== list.length || new Set(order).size !== order.length || !order.every((id) => known.has(id))) {
      throw new ServiceError("category_order_mismatch");
    }
    const was = new Map(list.map((c) => [c.id, c.position]));
    order.forEach((id, position) => {
      if (was.get(id) !== position) w.update("task_categories", id, { position });
    });
  });
}

export function setCategoryCollapsed(ctx: Ctx, id: number, collapsed: boolean): void {
  get(ctx, id);
  ctx.db.update(taskCategories).set({ collapsed }).where(eq(taskCategories.id, id)).run();
}

/** Tasks that are not deleted, on any date, open or done. Shown before a delete is confirmed. */
export function categoryTaskCount(ctx: Ctx, id: number): number {
  return (
    ctx.db
      .select({ n: sql<number>`count(*)` })
      .from(tasks)
      .where(and(eq(tasks.categoryId, id), isNull(tasks.deletedAt)))
      .get()?.n ?? 0
  );
}

/**
 * Deletes a category after moving every one of its tasks (deleted ones too, so Undo cannot bring back a dangling link)
 * to moveTo, or to no category when moveTo is null. One transaction.
 */
export function deleteCategory(ctx: Ctx, id: number, moveTo: number | null, w: Writer = directWriter(ctx.db)): void {
  get(ctx, id);
  if (moveTo === id) throw new ServiceError("category_move_to_self");
  if (moveTo !== null) get(ctx, moveTo);
  ctx.db.transaction((tx) => {
    const inIt = tx.select({ id: tasks.id }).from(tasks).where(eq(tasks.categoryId, id)).all();
    for (const t of inIt) w.update("tasks", t.id, { categoryId: moveTo });
    w.delete("task_categories", id);
  });
}
