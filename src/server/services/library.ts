import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { lessOftenWeight, pickDailyItem, usefulWeight } from "@/domain/resurfacing";
import type { Ctx } from "../clock";
import { goals, LIBRARY_TYPES, LIFE_AREAS, libraryItems, libraryItemTags, libraryPages, tags } from "../db/schema";
import { UNDO_WINDOW_MS } from "../actions/service";
import { directWriter, type Writer } from "../actions/writer";
import { removeOrphanFiles } from "../files";
import { syncLibraryFts } from "./libraryIndex";
import { ServiceError } from "./tasks";

export type LibraryItemRow = typeof libraryItems.$inferSelect;

const text = (max: number) => z.string().trim().max(max);

export const libraryInput = z.object({
  type: z.enum(LIBRARY_TYPES),
  title: text(300).min(1),
  body: text(200_000).default(""),
  url: z.string().url().max(2000).nullable().optional(),
  author: text(200).nullable().optional(),
  source: text(300).nullable().optional(),
  comment: text(5000).nullable().optional(),
  area: z.enum(LIFE_AREAS).nullable().optional(),
  goalId: z.number().int().positive().nullable().optional(),
  tags: z.array(text(40).min(1)).max(20).default([]),
  filePath: z.string().max(500).nullable().optional(),
  status: z.enum(["ok", "unreadable", "no_text"]).default("ok"),
  statusDetail: text(500).nullable().optional(),
  pages: z.array(z.object({ pageNumber: z.number().int().positive(), text: z.string() })).default([]),
});

export type LibraryInput = z.input<typeof libraryInput>;

/**
 * Sets an item's tags. Links go through the writer, so Undo restores them; the tag names themselves are a
 * shared list that is only ever added to, since removing one could take it off other items.
 */
function setTags(ctx: Ctx, itemId: number, names: string[], w: Writer): void {
  const clean = [...new Set(names.map((n) => n.toLowerCase().replace(/\s+/g, " ").trim()).filter(Boolean))];
  const wanted = new Set<number>();
  for (const name of clean) {
    ctx.db.insert(tags).values({ name }).onConflictDoNothing().run();
    const tag = ctx.db.select().from(tags).where(eq(tags.name, name)).get();
    if (tag) wanted.add(tag.id);
  }
  const links = ctx.db.select().from(libraryItemTags).where(eq(libraryItemTags.itemId, itemId)).all();
  for (const l of links) if (!wanted.has(l.tagId)) w.delete("library_item_tags", l.id);
  const have = new Set(links.map((l) => l.tagId));
  for (const tagId of wanted) if (!have.has(tagId)) w.insert("library_item_tags", { itemId, tagId });
}

export function createLibraryItem(ctx: Ctx, input: LibraryInput, w: Writer = directWriter(ctx.db)): LibraryItemRow {
  const d = libraryInput.parse(input);
  if (d.goalId && !ctx.db.select().from(goals).where(eq(goals.id, d.goalId)).get()) throw new ServiceError("goal_not_found");
  const item = w.insert("library_items", {
    type: d.type,
    title: d.title,
    body: d.body,
    url: d.url ?? null,
    author: d.author ?? null,
    source: d.source ?? null,
    comment: d.comment ?? null,
    area: d.area ?? null,
    goalId: d.goalId ?? null,
    filePath: d.filePath ?? null,
    status: d.status,
    statusDetail: d.statusDetail ?? null,
  }) as LibraryItemRow;
  for (const p of d.pages) w.insert("library_pages", { itemId: item.id, pageNumber: p.pageNumber, text: p.text });
  setTags(ctx, item.id, d.tags, w);
  syncLibraryFts(ctx.db, item.id);
  return item;
}

export const libraryUpdate = libraryInput.pick({ title: true, body: true, author: true, source: true, comment: true, area: true, goalId: true, tags: true }).partial();

export function updateLibraryItem(ctx: Ctx, id: number, input: z.input<typeof libraryUpdate>, w: Writer = directWriter(ctx.db)): void {
  const d = libraryUpdate.parse(input);
  const { tags: tagNames, ...rest } = d;
  const patch = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined));
  if (!ctx.db.select({ id: libraryItems.id }).from(libraryItems).where(eq(libraryItems.id, id)).get()) throw new ServiceError("not_found");
  if (Object.keys(patch).length) w.update("library_items", id, patch);
  if (tagNames) setTags(ctx, id, tagNames, w);
  syncLibraryFts(ctx.db, id);
}

/**
 * Tag links and pages go through the writer too, so Undo restores the item whole. The file stays on disk for
 * the undo window; removeOrphanFiles clears it after that.
 */
export function deleteLibraryItem(ctx: Ctx, id: number, w: Writer = directWriter(ctx.db)): string | null {
  const item = getLibraryItem(ctx, id);
  if (!item) return null;
  ctx.db.transaction(() => {
    const links = ctx.db.select({ id: libraryItemTags.id }).from(libraryItemTags).where(eq(libraryItemTags.itemId, id)).all();
    for (const l of links) w.delete("library_item_tags", l.id);
    for (const p of item.pages) w.delete("library_pages", p.id);
    w.delete("library_items", id);
  });
  syncLibraryFts(ctx.db, id);
  return item.filePath ?? null;
}

export function getLibraryItem(ctx: Ctx, id: number) {
  const item = ctx.db.select().from(libraryItems).where(eq(libraryItems.id, id)).get();
  if (!item) return null;
  const itemTags = ctx.db
    .select({ name: tags.name })
    .from(libraryItemTags)
    .innerJoin(tags, eq(libraryItemTags.tagId, tags.id))
    .where(eq(libraryItemTags.itemId, id))
    .all()
    .map((t) => t.name);
  const pages = ctx.db.select().from(libraryPages).where(eq(libraryPages.itemId, id)).orderBy(libraryPages.pageNumber).all();
  const goal = item.goalId ? (ctx.db.select({ id: goals.id, title: goals.title }).from(goals).where(eq(goals.id, item.goalId)).get() ?? null) : null;
  return { ...item, tags: itemTags, pages, goal };
}

export function listLibraryItems(ctx: Ctx, opts: { type?: (typeof LIBRARY_TYPES)[number]; limit?: number } = {}) {
  return ctx.db
    .select()
    .from(libraryItems)
    .where(opts.type ? eq(libraryItems.type, opts.type) : undefined)
    .orderBy(desc(libraryItems.createdAt), desc(libraryItems.id))
    .limit(opts.limit ?? 200)
    .all();
}

export interface SearchHit {
  id: number;
  type: LibraryItemRow["type"];
  title: string;
  pageNumber: number | null;
  /** Excerpt with matches wrapped in \u0001 and \u0002. Never contains an ellipsis. */
  excerpt: string;
  rank: number;
}

/** Turns free text into a safe FTS5 query: each word quoted, prefix matched. */
const STOP = new Set("a an and are about any anything as at be did do does for from have how i in is it me my of on or save saved show tell that the this to was what when where which who why with you".split(" "));

/** Content words of a query, lower case, question words removed unless nothing else is left. */
export function queryWords(q: string): string[] {
  const all = q
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1);
  const content = all.filter((w) => !STOP.has(w));
  return (content.length ? content : all).slice(0, 12);
}

export function ftsQuery(q: string, mode: "and" | "or" = "and"): string | null {
  const all = q
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1);
  // Question words are dropped unless they are all there is.
  const content = all.filter((w) => !STOP.has(w));
  const words = (content.length ? content : all).slice(0, 12);
  if (words.length === 0) return null;
  return words.map((w) => `"${w}"*`).join(mode === "and" ? " " : " OR ");
}

export function searchLibrary(ctx: Ctx, q: string, opts: { limit?: number; type?: string } = {}): SearchHit[] {
  const limit = opts.limit ?? 20;
  const run = (query: string) =>
    ctx.db.$client
      .prepare(
        `SELECT item_id AS id, page_number AS pageNumber,
                snippet(library_fts, 1, char(1), char(2), '', 16) AS bodySnippet,
                snippet(library_fts, 0, char(1), char(2), '', 16) AS titleSnippet,
                bm25(library_fts, 5.0, 1.0, 3.0) AS rank
         FROM library_fts WHERE library_fts MATCH ? ORDER BY rank LIMIT ?`,
      )
      .all(query, limit * 3) as Array<{ id: number; pageNumber: number; bodySnippet: string; titleSnippet: string; rank: number }>;

  const and = ftsQuery(q, "and");
  if (!and) return [];
  let rows = run(and);
  if (rows.length === 0) rows = run(ftsQuery(q, "or") as string);

  const seen = new Set<string>();
  const ids = [...new Set(rows.map((r) => r.id))];
  const items = ids.length ? ctx.db.select().from(libraryItems).where(inArray(libraryItems.id, ids)).all() : [];
  const byId = new Map(items.map((i) => [i.id, i]));
  const hits: SearchHit[] = [];
  for (const r of rows) {
    const item = byId.get(r.id);
    if (!item || (opts.type && item.type !== opts.type)) continue;
    const key = `${r.id}:${item.type === "pdf" ? r.pageNumber : 0}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const excerpt = r.bodySnippet.includes("\u0001") || !r.titleSnippet.includes("\u0001") ? r.bodySnippet : item.body.slice(0, 200);
    hits.push({ id: r.id, type: item.type, title: item.title, pageNumber: r.pageNumber > 0 ? r.pageNumber : null, excerpt: excerpt || item.body.slice(0, 200), rank: r.rank });
    if (hits.length >= limit) break;
  }
  return hits;
}

/** One stable item per day. Persists the pick so it stays the same all day. */
export function dailyItem(ctx: Ctx) {
  const items = ctx.db
    .select({ id: libraryItems.id, lastResurfacedOn: libraryItems.lastResurfacedOn, resurfacingWeight: libraryItems.resurfacingWeight })
    .from(libraryItems)
    .all();
  const id = pickDailyItem(items, ctx.today);
  if (id === null) return null;
  ctx.db.update(libraryItems).set({ lastResurfacedOn: ctx.today }).where(eq(libraryItems.id, id)).run();
  return getLibraryItem(ctx, id);
}

export function rateResurfaced(ctx: Ctx, id: number, rating: "useful" | "less", w: Writer = directWriter(ctx.db)): void {
  const item = ctx.db.select().from(libraryItems).where(eq(libraryItems.id, id)).get();
  if (!item) return;
  const weight = rating === "useful" ? usefulWeight(item.resurfacingWeight) : lessOftenWeight(item.resurfacingWeight);
  w.update("library_items", id, { resurfacingWeight: weight });
}

/**
 * Up to 3 items relevant to a task or goal title. An item counts only when it contains at least two of the
 * title's content words (or the only one), which works the same for a small or a large library.
 */
export function relevantItems(ctx: Ctx, texts: string[], max = 3): SearchHit[] {
  const query = texts.join(" ");
  const words = queryWords(query);
  if (words.length === 0) return [];
  const need = Math.min(2, words.length);
  const hits = searchLibrary(ctx, query, { limit: 12 });
  const out: SearchHit[] = [];
  for (const h of hits) {
    if (out.some((x) => x.id === h.id)) continue;
    const item = getLibraryItem(ctx, h.id);
    if (!item) continue;
    const page = h.pageNumber ? (item.pages.find((p) => p.pageNumber === h.pageNumber)?.text ?? "") : "";
    const hay = [item.title, item.body, item.comment, item.source, item.tags.join(" "), page].join(" ").toLowerCase();
    const matched = words.filter((w) => new RegExp(`(^|[^\\p{L}\\p{N}])${w}`, "u").test(hay)).length;
    if (matched >= need) out.push(h);
    if (out.length >= max) break;
  }
  return out;
}

export function itemsForGoal(ctx: Ctx, goalId: number) {
  return ctx.db
    .select()
    .from(libraryItems)
    .where(and(eq(libraryItems.goalId, goalId)))
    .all();
}

/**
 * A deleted item's file stays for the undo window, so Undo brings back a working item. Once no item refers
 * to it and the window has passed, the nightly job removes it.
 */
export function removeOrphanLibraryFiles(ctx: Ctx): number {
  const referenced = new Set(
    ctx.db
      .select({ filePath: libraryItems.filePath })
      .from(libraryItems)
      .all()
      .map((r) => r.filePath)
      .filter((f): f is string => Boolean(f)),
  );
  return removeOrphanFiles(referenced, new Date(ctx.now.getTime() - UNDO_WINDOW_MS));
}
