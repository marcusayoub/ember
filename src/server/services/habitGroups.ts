import { asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Ctx } from "../clock";
import { habitGroups, habits } from "../db/schema";
import { directWriter, type Writer } from "../actions/writer";
import { ServiceError } from "./tasks";

export type HabitGroupRow = typeof habitGroups.$inferSelect;

export const groupName = z.string().trim().min(1).max(60);

/** Groups in the user's order. */
export function listGroups(ctx: Ctx): HabitGroupRow[] {
  return ctx.db.select().from(habitGroups).orderBy(asc(habitGroups.position), asc(habitGroups.id)).all();
}

export function getGroup(ctx: Ctx, id: number): HabitGroupRow {
  const row = ctx.db.select().from(habitGroups).where(eq(habitGroups.id, id)).get();
  if (!row) throw new ServiceError("group_not_found");
  return row;
}

/** A group by name, ignoring case and spaces at the ends. Null when the user has no such group. */
export function findGroupByName(ctx: Ctx, name: string): HabitGroupRow | null {
  const want = name.trim().toLowerCase();
  return listGroups(ctx).find((g) => g.name.toLowerCase() === want) ?? null;
}

function assertUnique(ctx: Ctx, name: string, exceptId?: number) {
  if (listGroups(ctx).some((g) => g.id !== exceptId && g.name.toLowerCase() === name.toLowerCase())) throw new ServiceError("group_exists");
}

export function createGroup(ctx: Ctx, name: string, w: Writer = directWriter(ctx.db)): HabitGroupRow {
  const clean = groupName.parse(name);
  assertUnique(ctx, clean);
  const last = listGroups(ctx).at(-1);
  return w.insert("habit_groups", { name: clean, position: (last?.position ?? -1) + 1, createdAt: ctx.now.toISOString() }) as HabitGroupRow;
}

export function renameGroup(ctx: Ctx, id: number, name: string, w: Writer = directWriter(ctx.db)): void {
  const clean = groupName.parse(name);
  getGroup(ctx, id);
  assertUnique(ctx, clean, id);
  w.update("habit_groups", id, { name: clean });
}

/** Swaps a group with its neighbour. Moving the first up or the last down does nothing. */
export function moveGroup(ctx: Ctx, id: number, direction: "up" | "down", w: Writer = directWriter(ctx.db)): void {
  ctx.db.transaction(() => {
    const list = listGroups(ctx);
    const i = list.findIndex((g) => g.id === id);
    if (i < 0) throw new ServiceError("group_not_found");
    const j = direction === "up" ? i - 1 : i + 1;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j]!, list[i]!];
    // Rewrite every position, so earlier ties or gaps cannot make a swap a no op.
    list.forEach((g, position) => {
      if (g.position !== position) w.update("habit_groups", g.id, { position });
    });
  });
}

/** Habits in a group, archived ones too. Shown before a delete is confirmed. */
export function groupHabitCount(ctx: Ctx, id: number): number {
  return ctx.db.select({ n: sql<number>`count(*)` }).from(habits).where(eq(habits.groupId, id)).get()?.n ?? 0;
}

/**
 * Deletes a group after moving every one of its habits, archived ones too, to moveTo. Habits are never deleted
 * with a group. moveTo may be null (No group) only when there is no other group to move them to. One transaction.
 */
export function deleteGroup(ctx: Ctx, id: number, moveTo: number | null, w: Writer = directWriter(ctx.db)): void {
  getGroup(ctx, id);
  if (moveTo === id) throw new ServiceError("group_move_to_self");
  if (moveTo !== null) getGroup(ctx, moveTo);
  ctx.db.transaction((tx) => {
    const inIt = tx.select({ id: habits.id }).from(habits).where(eq(habits.groupId, id)).all();
    if (inIt.length > 0 && moveTo === null && listGroups(ctx).length > 1) throw new ServiceError("group_move_required");
    for (const h of inIt) w.update("habits", h.id, { groupId: moveTo });
    w.delete("habit_groups", id);
  });
}

export const arrangeInput = z
  .array(z.object({ groupId: z.number().int().positive().nullable(), ids: z.array(z.number().int().positive()) }))
  .max(200);

/**
 * Saves the order the user dragged their habits into: each section names its group (null for No group) and its
 * habits in order. Positions run across the whole page. Only habits whose place or group changed are written,
 * through the Writer. Habits left out keep their place after the ones named.
 */
export function arrangeHabits(ctx: Ctx, sections: z.input<typeof arrangeInput>, w: Writer = directWriter(ctx.db)): void {
  const list = arrangeInput.parse(sections);
  ctx.db.transaction((tx) => {
    const known = new Set(listGroups(ctx).map((g) => g.id));
    if (list.some((s) => s.groupId !== null && !known.has(s.groupId))) throw new ServiceError("group_not_found");
    const rows = tx.select({ id: habits.id, groupId: habits.groupId, position: habits.position }).from(habits).orderBy(asc(habits.position), asc(habits.id)).all();
    const byId = new Map(rows.map((r) => [r.id, r]));
    const named = list.flatMap((s) => s.ids.map((id) => ({ id, groupId: s.groupId })));
    if (new Set(named.map((n) => n.id)).size !== named.length || named.some((n) => !byId.has(n.id))) throw new ServiceError("habit_order_mismatch");
    const seen = new Set(named.map((n) => n.id));
    const rest = rows.filter((r) => !seen.has(r.id)).map((r) => ({ id: r.id, groupId: r.groupId }));
    [...named, ...rest].forEach((n, position) => {
      const was = byId.get(n.id)!;
      const patch: { position?: number; groupId?: number | null } = {};
      if (was.position !== position) patch.position = position;
      if (was.groupId !== n.groupId) patch.groupId = n.groupId;
      if (Object.keys(patch).length) w.update("habits", n.id, patch);
    });
  });
}
