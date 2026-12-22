import { NextResponse, type NextRequest } from "next/server";

const SESSION_COOKIE = "pp_session";
const PUBLIC_PATHS = ["/login", "/setup", "/offline", "/privacy", "/api/health"];

function sameOrigin(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/**
 * Cheap checks before rendering: a session cookie must exist, and state changing requests must
 * come from this origin. The session itself is validated on the server for every page and action.
 */
export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const method = req.method.toUpperCase();
  const isOAuthCallback = pathname.startsWith("/api/oauth/") && method === "GET";

  if (!["GET", "HEAD", "OPTIONS"].includes(method) && !sameOrigin(req)) {
    return new NextResponse("Forbidden", { status: 403 });
  }

  if (PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`)) || isOAuthCallback) {
    return NextResponse.next();
  }

  if (!req.cookies.get(SESSION_COOKIE)?.value) {
    if (pathname.startsWith("/api/")) return new NextResponse("Unauthorized", { status: 401 });
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|sw.js|manifest.webmanifest|icons/|images/).*)"],
};
