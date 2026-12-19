import { NextResponse } from "next/server";
import { getGoogle, getWhoop } from "@/integrations/registry";
import { randomAlphanumeric } from "@/server/crypto";
import { env } from "@/server/env";
import { hasSession } from "@/server/session";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  if (!(await hasSession())) return NextResponse.redirect(new URL("/login", req.url));
  const client = provider === "google" ? getGoogle() : provider === "whoop" ? getWhoop() : null;
  if (!client) return NextResponse.redirect(new URL("/settings", req.url));
  // WHOOP requires a state of exactly 8 characters. The state is bound to this browser by an HttpOnly cookie.
  const state = randomAlphanumeric(provider === "whoop" ? 8 : 32);
  const res = NextResponse.redirect(new URL(client.authUrl(state), req.url));
  res.cookies.set(`pp_oauth_${provider}`, state, { httpOnly: true, secure: env().cookieSecure, sameSite: "lax", path: "/api/oauth", maxAge: 600 });
  return res;
}
