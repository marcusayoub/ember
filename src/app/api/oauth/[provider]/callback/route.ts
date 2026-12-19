import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getGoogle, getWhoop } from "@/integrations/registry";
import { markError, markSuccess, saveTokens } from "@/integrations/tokens";
import { makeCtx } from "@/server/clock";
import { safeEqual } from "@/server/crypto";
import { getDb } from "@/server/db";
import { syncWhoop } from "@/server/services/health";
import { hasSession } from "@/server/session";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  const url = new URL(req.url);
  if (!(await hasSession())) return NextResponse.redirect(new URL("/login", req.url));
  if (provider !== "google" && provider !== "whoop") return NextResponse.redirect(new URL("/settings", req.url));
  const back = new URL(provider === "whoop" ? "/train/health" : "/settings", req.url);
  const jar = await cookies();
  const expected = jar.get(`pp_oauth_${provider}`)?.value ?? "";
  const state = url.searchParams.get("state") ?? "";
  const code = url.searchParams.get("code");
  const done = (status: string) => {
    back.searchParams.set(provider, status);
    const res = NextResponse.redirect(back);
    res.cookies.set(`pp_oauth_${provider}`, "", { path: "/api/oauth", maxAge: 0 });
    return res;
  };
  if (!expected || !safeEqual(expected, state) || !code) return done("failed");
  const client = provider === "google" ? getGoogle() : getWhoop();
  if (!client) return done("failed");
  const db = getDb();
  try {
    const tokens = await client.exchange(code);
    saveTokens(db, provider, tokens);
    markSuccess(db, provider);
  } catch {
    markError(db, provider, "exchange");
    return done("failed");
  }
  if (provider === "whoop") {
    // The 90 day import runs in the background; the health page shows progress through its last update time.
    syncWhoop(makeCtx(db), { days: 90 }).catch(() => undefined);
  }
  return done("connected");
}
