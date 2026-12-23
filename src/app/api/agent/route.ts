import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { chatHistorySchema, runChat } from "@/agent/runner";
import { getLlm } from "@/integrations/registry";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { badRequest, withSession } from "@/server/http";

export const dynamic = "force-dynamic";

const body = z.object({
  text: z.string().min(1).max(10_000),
  history: chatHistorySchema,
  source: z.enum(["voice", "text"]).default("text"),
  /** Set when the message is the reply to the evening check in. */
  context: z.enum(["evening"]).optional(),
});

/** One chat message to Ember, with up to 20 earlier turns of plain text. */
export const POST = withSession(async (req: Request) => {
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return badRequest();
  const result = await runChat(makeCtx(getDb()), parsed.data, getLlm());
  if (result.batchId !== null) revalidatePath("/", "layout");
  return NextResponse.json(result);
});
