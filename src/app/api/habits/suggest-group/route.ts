import { NextResponse } from "next/server";
import { z } from "zod";
import { getLlm } from "@/integrations/registry";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { badRequest, withSession } from "@/server/http";
import { listGroups } from "@/server/services/habitGroups";
import { suggestHabitGroup } from "@/server/services/habitSuggest";

export const dynamic = "force-dynamic";

const body = z.object({ name: z.string().trim().min(1).max(80) });

/**
 * One of the user's group names for a habit being typed, or null. A route rather than a server action, because
 * server actions run one at a time and a slow answer would hold up Save. Nothing is written.
 */
export const POST = withSession(async (req: Request) => {
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return badRequest();
  const groups = listGroups(makeCtx(getDb())).map((g) => g.name);
  const group = await suggestHabitGroup(getLlm(), parsed.data.name, groups);
  return NextResponse.json({ group });
});
