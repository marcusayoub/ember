import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { systemNow } from "@/server/clock";
import { getDb } from "@/server/db";
import { undoBatch } from "@/server/actions/service";
import { badRequest, withSession } from "@/server/http";

export const dynamic = "force-dynamic";

const body = z.object({ batchId: z.number().int().positive() });

export const POST = withSession(async (req: Request) => {
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return badRequest();
  const result = undoBatch(getDb(), parsed.data.batchId, systemNow());
  revalidatePath("/", "layout");
  return NextResponse.json(result);
});
