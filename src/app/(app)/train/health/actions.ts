"use server";

import { revalidatePath } from "next/cache";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { syncWhoop } from "@/server/services/health";
import { assertSession } from "@/server/session";

export async function syncWhoopAction(): Promise<{ ok: boolean }> {
  await assertSession();
  try {
    await syncWhoop(makeCtx(getDb()));
    return { ok: true };
  } catch {
    return { ok: false };
  } finally {
    revalidatePath("/train/health");
  }
}
