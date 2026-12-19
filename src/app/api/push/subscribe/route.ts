import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/server/db";
import { pushSubscriptions } from "@/server/db/schema";
import { badRequest, withSession } from "@/server/http";

export const dynamic = "force-dynamic";

const sub = z.object({
  endpoint: z.string().url().max(2000).startsWith("https://"),
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
});

export const POST = withSession(async (req: Request) => {
  const parsed = sub.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return badRequest();
  const { endpoint, keys } = parsed.data;
  getDb()
    .insert(pushSubscriptions)
    .values({ endpoint, p256dh: keys.p256dh, auth: keys.auth })
    .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: { p256dh: keys.p256dh, auth: keys.auth } })
    .run();
  return NextResponse.json({ ok: true });
});

export const DELETE = withSession(async (req: Request) => {
  const parsed = z.object({ endpoint: z.string().max(2000) }).safeParse(await req.json().catch(() => null));
  if (!parsed.success) return badRequest();
  getDb().delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, parsed.data.endpoint)).run();
  return NextResponse.json({ ok: true });
});
