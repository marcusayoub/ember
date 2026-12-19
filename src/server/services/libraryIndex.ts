import { eq } from "drizzle-orm";
import type { Db } from "../db";
import { libraryItems, libraryItemTags, libraryPages, tags } from "../db/schema";

/** Rewrites the full text rows for one item: one row for the item, one per PDF page. Removes them if the item is gone. */
export function syncLibraryFts(db: Db, itemId: number): void {
  const sqlite = db.$client;
  sqlite.prepare("DELETE FROM library_fts WHERE item_id = ?").run(itemId);
  const item = db.select().from(libraryItems).where(eq(libraryItems.id, itemId)).get();
  if (!item) return;
  const tagNames = db
    .select({ name: tags.name })
    .from(libraryItemTags)
    .innerJoin(tags, eq(libraryItemTags.tagId, tags.id))
    .where(eq(libraryItemTags.itemId, itemId))
    .all()
    .map((t) => t.name)
    .join(" ");
  const body = [item.body, item.comment, item.author, item.source, item.url].filter(Boolean).join("\n");
  const insert = sqlite.prepare("INSERT INTO library_fts (title, body, tags, item_id, page_number) VALUES (?, ?, ?, ?, ?)");
  insert.run(item.title, body, tagNames, itemId, 0);
  for (const p of db.select().from(libraryPages).where(eq(libraryPages.itemId, itemId)).all()) {
    insert.run(item.title, p.text, tagNames, itemId, p.pageNumber);
  }
}

export function rebuildLibraryFts(db: Db): void {
  db.$client.exec("DELETE FROM library_fts");
  for (const { id } of db.select({ id: libraryItems.id }).from(libraryItems).all()) syncLibraryFts(db, id);
}
