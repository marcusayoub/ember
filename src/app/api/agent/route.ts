import { NextResponse } from "next/server";
import { z } from "zod";
import { runUtterance } from "@/agent/runner";
import { getLlm } from "@/integrations/registry";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { badRequest, withSession } from "@/server/http";

export const dynamic = "force-dynamic";

const body = z.object({ text: z.string().min(1).max(10_000) });

export const POST = withSession(async (req: Request) => {
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return badRequest();
  const result = await runUtterance(makeCtx(getDb()), parsed.data.text, "text", getLlm());
  return NextResponse.json(result);
});
