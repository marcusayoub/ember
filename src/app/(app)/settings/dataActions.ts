"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { copy } from "@/copy";
import { SESSION_COOKIE } from "@/server/auth";
import { getDb } from "@/server/db";
import { deleteEverything } from "@/server/services/data";
import { assertSession } from "@/server/session";

export interface DeleteState {
  error?: string;
}

export async function deleteEverythingAction(_prev: DeleteState, form: FormData): Promise<DeleteState> {
  await assertSession();
  if (form.get("confirm") !== "DELETE") return { error: copy.settings.deleteConfirm };
  await deleteEverything(getDb());
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/setup");
}
