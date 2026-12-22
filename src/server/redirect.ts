import { NextResponse } from "next/server";

/**
 * A redirect to a path of this app, sent as a relative address. Behind a proxy such as Tailscale the
 * server sees its internal address, so an absolute URL built from the request would point there; the
 * browser resolves a relative one against the address it is really on.
 */
export function redirectTo(target: string): NextResponse {
  return new NextResponse(null, { status: 307, headers: { Location: target } });
}
