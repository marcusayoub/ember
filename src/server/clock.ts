import { localDate } from "@/domain/dates";
import type { Db } from "./db";
import { env } from "./env";
import { getSettings, type Settings } from "./settings";

/** The current instant. APP_NOW pins it for end to end tests. */
export function systemNow(): Date {
  const fixed = env().fixedNow;
  return fixed ? new Date(fixed) : new Date();
}

/** Everything a service needs to act: the database, the instant, and the user's settings. */
export interface Ctx {
  db: Db;
  now: Date;
  settings: Settings;
  today: string;
}

export function makeCtx(db: Db, now: Date = systemNow()): Ctx {
  const settings = getSettings(db);
  return { db, now, settings, today: localDate(now, settings.timezone) };
}

export function nowIso(now: Date): string {
  return now.toISOString();
}
