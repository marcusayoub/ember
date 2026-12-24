import fs from "node:fs";
import path from "node:path";
import { getTableName, sql } from "drizzle-orm";
import { getGoogle, getWhoop } from "@/integrations/registry";
import { loadTokens } from "@/integrations/tokens";
import type { Db } from "../db";
import * as s from "../db/schema";
import { env } from "../env";
import { filesDir } from "../files";
import { makeZip } from "../zip";
import { ensureExerciseCatalog } from "./exerciseCatalog";

/** Tables in the export. Secrets (passphrase hash, sessions, OAuth tokens, push keys) are never exported. */
const EXPORT_TABLES = [
  s.goals,
  s.milestones,
  s.taskCategories,
  s.tasks,
  s.habitGroups,
  s.habits,
  s.habitVersions,
  s.habitPauses,
  s.habitLogs,
  s.exercises,
  s.workoutRoutines,
  s.workouts,
  s.workoutSets,
  s.workoutPlans,
  s.journalEntries,
  s.libraryItems,
  s.libraryPages,
  s.tags,
  s.libraryItemTags,
  s.whoopDays,
  s.calendarProposals,
  s.checkins,
  s.memories,
  s.taskMarks,
  s.dayPlans,
  s.formatTries,
  s.actionBatches,
  s.actions,
];

export function exportZip(db: Db, now = new Date()): Buffer {
  const settings = db.select().from(s.settings).get();
  const data: Record<string, unknown> = {
    exportedAt: now.toISOString(),
    settings: settings ? { ...settings, passphraseHash: undefined } : null,
  };
  for (const t of EXPORT_TABLES) data[getTableName(t)] = db.select().from(t).all();
  const entries = [{ name: "data.json", data: Buffer.from(JSON.stringify(data, null, 2)) }];
  const dir = filesDir();
  for (const f of fs.readdirSync(dir)) {
    const full = path.join(/*turbopackIgnore: true*/ dir, f);
    if (fs.statSync(full).isFile()) entries.push({ name: `files/${f}`, data: fs.readFileSync(full) });
  }
  return makeZip(entries, now);
}

/**
 * Deletes every row, every uploaded file and every backup, after revoking connected accounts.
 * The app returns to first run setup.
 */
export async function deleteEverything(db: Db): Promise<void> {
  for (const [provider, client] of [
    ["google", getGoogle()],
    ["whoop", getWhoop()],
  ] as const) {
    try {
      const t = loadTokens(db, provider);
      if (client && t) await client.revoke(t.refreshToken ?? t.accessToken);
    } catch {
      // Revoking is best effort; the tokens are deleted below either way.
    }
  }
  const tables = db.$client
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '__drizzle%' AND name NOT LIKE 'library_fts_%'")
    .all() as Array<{ name: string }>;
  db.$client.pragma("foreign_keys = OFF");
  try {
    db.transaction(() => {
      for (const { name } of tables) db.run(sql.raw(`DELETE FROM "${name.replace(/"/g, "")}"`));
    });
  } finally {
    db.$client.pragma("foreign_keys = ON");
  }
  db.$client.exec("VACUUM");
  fs.rmSync(filesDir(), { recursive: true, force: true });
  fs.rmSync(backupsDir(), { recursive: true, force: true });
  // Forget what this process holds in memory: cached events and the demo clients' state.
  const g = globalThis as unknown as Record<string, unknown>;
  delete g.__ppEventsCache;
  delete g.__ppIntegrations;
  // The exercise catalog is part of a fresh install, not user data.
  ensureExerciseCatalog(db);
}

export function backupsDir(): string {
  return path.join(/*turbopackIgnore: true*/ env().dataDir, "backups");
}

export const BACKUPS_KEPT = 7;

/** Copies the live database with SQLite's online backup and keeps the newest seven copies. */
export async function backupNow(db: Db, date: string): Promise<string> {
  const dir = backupsDir();
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(/*turbopackIgnore: true*/ dir, `app-${date}.db`);
  await db.$client.backup(target);
  const copies = fs
    .readdirSync(dir)
    .filter((f) => /^app-\d{4}-\d{2}-\d{2}\.db$/.test(f))
    .sort();
  for (const old of copies.slice(0, Math.max(0, copies.length - BACKUPS_KEPT))) fs.rmSync(path.join(/*turbopackIgnore: true*/ dir, old), { force: true });
  return target;
}
