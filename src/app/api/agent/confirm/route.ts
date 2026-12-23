import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { cancelPending, confirmPending } from "@/agent/runner";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { badRequest, withSession } from "@/server/http";

export const dynamic = "force-dynamic";

const field = z.union([z.string().max(300), z.number().min(0).max(1440)]);
const body = z.object({
  id: z.number().int().positive(),
  action: z.enum(["confirm", "cancel"]),
  // For a draft: steps the person removed, and fields they edited. Each step is checked again before it runs.
  remove: z.array(z.number().int().min(0).max(20)).max(20).optional(),
  edits: z.record(z.string().regex(/^\d{1,2}$/), z.object({ title: field, name: field, date: field, at: field, minutes: field }).partial()).optional(),
});

/** The person's tap on a confirm card. This route is the only way a pending delete or bulk change runs. */
export const POST = withSession(async (req: Request) => {
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return badRequest();
  const ctx = makeCtx(getDb());
  if (parsed.data.action === "cancel") {
    cancelPending(ctx, parsed.data.id);
    return NextResponse.json({ kind: "cancelled" });
  }
  try {
    const result = await confirmPending(ctx, parsed.data.id, { remove: parsed.data.remove, edits: parsed.data.edits });
    if (result.kind === "done") revalidatePath("/", "layout");
    return NextResponse.json(result);
  } catch {
    return NextResponse.json({ kind: "failed" }, { status: 500 });
  }
});
