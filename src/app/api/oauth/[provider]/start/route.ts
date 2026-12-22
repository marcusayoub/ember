import { getGoogle, getWhoop } from "@/integrations/registry";
import { randomAlphanumeric } from "@/server/crypto";
import { env } from "@/server/env";
import { redirectTo } from "@/server/redirect";
import { hasSession } from "@/server/session";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  if (!(await hasSession())) return redirectTo("/login");
  const client = provider === "google" ? getGoogle() : provider === "whoop" ? getWhoop() : null;
  if (!client) return redirectTo("/settings");
  // WHOOP requires a state of exactly 8 characters. The state is bound to this browser by an HttpOnly cookie.
  const state = randomAlphanumeric(provider === "whoop" ? 8 : 32);
  const res = redirectTo(client.authUrl(state));
  res.cookies.set(`pp_oauth_${provider}`, state, { httpOnly: true, secure: env().cookieSecure, sameSite: "lax", path: "/api/oauth", maxAge: 600 });
  return res;
}
