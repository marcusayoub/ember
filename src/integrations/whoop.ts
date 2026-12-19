import type { WhoopCycle, WhoopRecovery, WhoopSleep } from "@/domain/whoop";
import type { TokenResponse } from "./google";
import { ReauthRequired } from "./tokens";

export const WHOOP_SCOPES = ["offline", "read:recovery", "read:sleep", "read:cycles"];
const BASE = "https://api.prod.whoop.com";

export class WhoopError extends Error {
  constructor(public code: string) {
    super(`whoop ${code}`);
  }
}

export interface WhoopClient {
  readonly kind: "live" | "fake";
  authUrl(state: string): string;
  exchange(code: string): Promise<TokenResponse>;
  refresh(refreshToken: string): Promise<TokenResponse>;
  revoke(token: string): Promise<void>;
  fetchRange(token: string, from: Date, to: Date): Promise<{ sleeps: WhoopSleep[]; recoveries: WhoopRecovery[]; cycles: WhoopCycle[] }>;
}

export function liveWhoop(clientId: string, clientSecret: string, redirectUri: string, fetchImpl: typeof fetch = fetch): WhoopClient {
  const tokenCall = async (body: Record<string, string>, json: boolean): Promise<TokenResponse> => {
    const payload = { client_id: clientId, client_secret: clientSecret, ...body };
    const res = await fetchImpl(`${BASE}/oauth/oauth2/token`, {
      method: "POST",
      headers: { "content-type": json ? "application/json" : "application/x-www-form-urlencoded" },
      body: json ? JSON.stringify(payload) : new URLSearchParams(payload),
      signal: AbortSignal.timeout(15_000),
    });
    const out = (await res.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; expires_in?: number; scope?: string; error?: string };
    if (!res.ok || !out.access_token) {
      if (res.status === 400 || res.status === 401 || out.error === "invalid_grant") throw new ReauthRequired("whoop");
      throw new WhoopError(`token_${res.status}`);
    }
    return { accessToken: out.access_token, refreshToken: out.refresh_token ?? null, expiresIn: out.expires_in ?? 3600, scope: out.scope ?? null };
  };

  const list = async <T>(token: string, path: string, from: Date, to: Date): Promise<T[]> => {
    const out: T[] = [];
    let next: string | undefined;
    for (let page = 0; page < 40; page++) {
      const p = new URLSearchParams({ limit: "25", start: from.toISOString(), end: to.toISOString() });
      if (next) p.set("nextToken", next);
      const res = await fetchImpl(`${BASE}/developer${path}?${p}`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20_000) });
      if (res.status === 401) throw new ReauthRequired("whoop");
      if (!res.ok) throw new WhoopError(`list_${res.status}`);
      const body = (await res.json()) as { records?: T[]; next_token?: string | null };
      out.push(...(body.records ?? []));
      if (!body.next_token) break;
      next = body.next_token;
    }
    return out;
  };

  return {
    kind: "live",
    authUrl(state) {
      const p = new URLSearchParams({ response_type: "code", client_id: clientId, redirect_uri: redirectUri, scope: WHOOP_SCOPES.join(" "), state });
      return `${BASE}/oauth/oauth2/auth?${p}`;
    },
    exchange: (code) => tokenCall({ grant_type: "authorization_code", code, redirect_uri: redirectUri }, false),
    refresh: (refreshToken) => tokenCall({ grant_type: "refresh_token", refresh_token: refreshToken, scope: "offline" }, true),
    async revoke(token) {
      await fetchImpl(`${BASE}/developer/v2/user/access`, { method: "DELETE", headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000) }).catch(() => undefined);
    },
    async fetchRange(token, from, to) {
      const [sleeps, recoveries, cycles] = await Promise.all([
        list<WhoopSleep>(token, "/v2/activity/sleep", from, to),
        list<WhoopRecovery>(token, "/v2/recovery", from, to),
        list<WhoopCycle>(token, "/v2/cycle", from, to),
      ]);
      return { sleeps, recoveries, cycles };
    },
  };
}

/** Demo stand in. Demo health data is seeded directly, so a demo sync adds nothing and keeps it. */
export function fakeWhoop(): WhoopClient {
  return {
    kind: "fake",
    authUrl: (state) => `/api/oauth/whoop/callback?code=demo&state=${state}`,
    exchange: async () => ({ accessToken: "demo", refreshToken: "demo", expiresIn: 3600 * 24 * 365 }),
    refresh: async () => ({ accessToken: "demo", refreshToken: "demo", expiresIn: 3600 * 24 * 365 }),
    revoke: async () => undefined,
    fetchRange: async () => ({ sleeps: [], recoveries: [], cycles: [] }),
  };
}
