import { localDate } from "@/domain/dates";
import type { Ctx } from "@/server/clock";
import { type Db, openDb } from "@/server/db";
import { getSettings, updateSettings } from "@/server/settings";

export function testDb(tz = "Europe/London"): Db {
  const db = openDb(":memory:");
  getSettings(db);
  updateSettings(db, { timezone: tz });
  return db;
}

/** A context pinned to a given instant, so tests control the clock. */
export function ctxAt(db: Db, iso: string): Ctx {
  const now = new Date(iso);
  const settings = getSettings(db);
  return { db, now, settings, today: localDate(now, settings.timezone) };
}
