import { NextResponse } from "next/server";
import { z } from "zod";
import { copy } from "@/copy";
import { formatDate } from "@/domain/dates";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { badRequest, withSession } from "@/server/http";
import { createLibraryItem } from "@/server/services/library";

export const dynamic = "force-dynamic";

const body = z.object({ text: z.string().min(1).max(10_000) });

/** Saves words the agent could not handle as a library note, exactly as written. */
export const POST = withSession(async (req: Request) => {
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return badRequest();
  const ctx = makeCtx(getDb());
  const item = createLibraryItem(ctx, { type: "note", title: copy.agent.noteTitle(formatDate(ctx.today)), body: parsed.data.text });
  return NextResponse.json({ id: item.id });
});
