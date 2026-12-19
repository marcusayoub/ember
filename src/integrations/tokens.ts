import { eq } from "drizzle-orm";
import type { Db } from "@/server/db";
import { integrationStatus, oauthTokens } from "@/server/db/schema";
import { decrypt, encrypt } from "@/server/crypto";

export type Provider = "google" | "whoop";

export interface TokenSet {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: Date;
  scope: string | null;
}

/** The provider said the grant is gone; the user must connect again. */
export class ReauthRequired extends Error {
  constructor(public provider: Provider) {
    super(`${provider} needs to be connected again`);
  }
}

/** Tokens are stored encrypted with AES 256 GCM and never logged. */
export function saveTokens(db: Db, provider: Provider, t: { accessToken: string; refreshToken?: string | null; expiresIn: number; scope?: string | null }, now = new Date()): void {
  const existing = db.select().from(oauthTokens).where(eq(oauthTokens.provider, provider)).get();
  // Keep the old refresh token when the provider did not send a new one.
  const refreshEnc = t.refreshToken ? encrypt(t.refreshToken) : (existing?.refreshTokenEnc ?? null);
  const values = {
    provider,
    accessTokenEnc: encrypt(t.accessToken),
    refreshTokenEnc: refreshEnc,
    expiresAt: new Date(now.getTime() + Math.max(0, t.expiresIn - 60) * 1000).toISOString(),
    scope: t.scope ?? existing?.scope ?? null,
    updatedAt: now.toISOString(),
  };
  db.insert(oauthTokens).values(values).onConflictDoUpdate({ target: oauthTokens.provider, set: values }).run();
}

export function loadTokens(db: Db, provider: Provider): TokenSet | null {
  const row = db.select().from(oauthTokens).where(eq(oauthTokens.provider, provider)).get();
  if (!row) return null;
  return {
    accessToken: decrypt(row.accessTokenEnc),
    refreshToken: row.refreshTokenEnc ? decrypt(row.refreshTokenEnc) : null,
    expiresAt: new Date(row.expiresAt),
    scope: row.scope,
  };
}

export function hasTokens(db: Db, provider: Provider): boolean {
  return Boolean(db.select({ id: oauthTokens.id }).from(oauthTokens).where(eq(oauthTokens.provider, provider)).get());
}

export function deleteTokens(db: Db, provider: Provider): void {
  db.delete(oauthTokens).where(eq(oauthTokens.provider, provider)).run();
}

const g = globalThis as unknown as { __ppRefresh?: Map<Provider, Promise<string>> };

/**
 * Returns a valid access token, refreshing when needed. Only one refresh per provider runs at a time,
 * because a refresh can replace the refresh token and a second parallel refresh would use a dead one.
 */
export async function accessToken(
  db: Db,
  provider: Provider,
  refresh: (refreshToken: string) => Promise<{ accessToken: string; refreshToken?: string | null; expiresIn: number; scope?: string | null }>,
): Promise<string> {
  const t = loadTokens(db, provider);
  if (!t) throw new ReauthRequired(provider);
  if (t.expiresAt.getTime() > Date.now()) return t.accessToken;
  if (!t.refreshToken) throw new ReauthRequired(provider);
  g.__ppRefresh ??= new Map();
  const inflight = g.__ppRefresh.get(provider);
  if (inflight) return inflight;
  const p = (async () => {
    try {
      const fresh = await refresh(t.refreshToken as string);
      saveTokens(db, provider, fresh);
      return fresh.accessToken;
    } finally {
      g.__ppRefresh?.delete(provider);
    }
  })();
  g.__ppRefresh.set(provider, p);
  return p;
}

export function markSuccess(db: Db, provider: string, now = new Date()): void {
  const v = { provider, lastSuccessAt: now.toISOString(), lastError: null };
  db.insert(integrationStatus).values(v).onConflictDoUpdate({ target: integrationStatus.provider, set: v }).run();
}

/** Stores a short error code only, never a response body or token. */
export function markError(db: Db, provider: string, code: string, now = new Date()): void {
  const v = { provider, lastErrorAt: now.toISOString(), lastError: code.slice(0, 60) };
  db.insert(integrationStatus).values(v).onConflictDoUpdate({ target: integrationStatus.provider, set: v }).run();
}

export function getStatus(db: Db, provider: string) {
  return db.select().from(integrationStatus).where(eq(integrationStatus.provider, provider)).get() ?? null;
}
