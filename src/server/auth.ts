import { hash, verify } from "@node-rs/argon2";
import { eq, lt } from "drizzle-orm";
import type { Db } from "./db";
import { sessions, settings } from "./db/schema";
import { randomToken, sha256 } from "./crypto";
import { getSettings } from "./settings";

export const SESSION_COOKIE = "pp_session";
export const SESSION_DAYS = 30;
export const MIN_PASSPHRASE = 12;

// Argon2id with OWASP recommended minimums. Algorithm 2 is Argon2id.
const ARGON = { algorithm: 2, memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

export function isSetUp(db: Db): boolean {
  return Boolean(getSettings(db).passphraseHash);
}

export async function setPassphrase(db: Db, passphrase: string, timezone: string): Promise<void> {
  if (passphrase.length < MIN_PASSPHRASE) throw new Error("Passphrase too short");
  const passphraseHash = await hash(passphrase, ARGON);
  getSettings(db);
  db.update(settings).set({ passphraseHash, timezone }).where(eq(settings.id, 1)).run();
}

export async function checkPassphrase(db: Db, passphrase: string): Promise<boolean> {
  const stored = getSettings(db).passphraseHash;
  if (!stored) return false;
  try {
    return await verify(stored, passphrase);
  } catch {
    return false;
  }
}

export function createSession(db: Db, now: Date): { token: string; expiresAt: Date } {
  const token = randomToken();
  const expiresAt = new Date(now.getTime() + SESSION_DAYS * 86_400_000);
  db.delete(sessions).where(lt(sessions.expiresAt, now.toISOString())).run();
  db.insert(sessions).values({ tokenHash: sha256(token), expiresAt: expiresAt.toISOString() }).run();
  return { token, expiresAt };
}

export function validateSession(db: Db, token: string | undefined, now: Date): boolean {
  if (!token) return false;
  const row = db.select().from(sessions).where(eq(sessions.tokenHash, sha256(token))).get();
  return Boolean(row && row.expiresAt > now.toISOString());
}

export function destroySession(db: Db, token: string | undefined): void {
  if (token) db.delete(sessions).where(eq(sessions.tokenHash, sha256(token))).run();
}

export function destroyAllSessions(db: Db): void {
  db.delete(sessions).run();
}

/** In memory login throttle: 5 failures in 15 minutes locks login for 15 minutes. One app instance runs. */
const WINDOW_MS = 15 * 60_000;
const MAX_FAILURES = 5;
const failures: number[] = [];

export function loginLocked(now: number): boolean {
  while (failures.length && (failures[0] ?? 0) < now - WINDOW_MS) failures.shift();
  return failures.length >= MAX_FAILURES;
}

export function recordLoginFailure(now: number): void {
  failures.push(now);
}

export function resetLoginFailures(): void {
  failures.length = 0;
}
