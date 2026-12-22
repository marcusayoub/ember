import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { cancelPending, confirmPending } from "@/agent/runner";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { badRequest, withSession } from "@/server/http";

export const dynamic = "force-dynamic";

const body = z.object({ id: z.number().int().positive(), action: z.enum(["confirm", "cancel"]) });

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
    const result = await confirmPending(ctx, parsed.data.id);
    if (result.kind === "done") revalidatePath("/", "layout");
    return NextResponse.json(result);
  } catch {
    return NextResponse.json({ kind: "failed" }, { status: 500 });
  }
});
