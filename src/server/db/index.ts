import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { type BetterSQLite3Database, drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { env } from "../env";
import * as schema from "./schema";

export type Db = BetterSQLite3Database<typeof schema> & { $client: Database.Database };

function migrationsFolder(): string {
  const cwd = process.cwd();
  const candidates = [path.join(/*turbopackIgnore: true*/ cwd, "drizzle"), path.join(/*turbopackIgnore: true*/ cwd, "..", "drizzle")];
  const found = candidates.find((p) => fs.existsSync(path.join(/*turbopackIgnore: true*/ p, "meta", "_journal.json")));
  if (!found) throw new Error("Migrations folder not found");
  return found;
}

/** Opens a database, applies migrations and returns a Drizzle handle. Use ":memory:" in tests. */
export function openDb(file: string): Db {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  const sqlite = new Database(file);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  sqlite.pragma("busy_timeout = 5000");
  const db = drizzle(sqlite, { schema }) as Db;
  migrate(db, { migrationsFolder: migrationsFolder() });
  return db;
}

export function dbFile(): string {
  return path.join(/*turbopackIgnore: true*/ env().dataDir, "app.db");
}

const g = globalThis as unknown as { __ppDb?: Db };

export function getDb(): Db {
  if (!g.__ppDb) g.__ppDb = openDb(dbFile());
  return g.__ppDb;
}

/** Closes the shared handle, used before restoring or deleting the database file. */
export function closeDb(): void {
  g.__ppDb?.$client.close();
  g.__ppDb = undefined;
}

export { schema };
