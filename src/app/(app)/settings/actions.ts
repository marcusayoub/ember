"use server";

import { revalidatePath } from "next/cache";
import { copy } from "@/copy";
import { getDb } from "@/server/db";
import { assertSession } from "@/server/session";
import { settingsUpdateSchema, updateSettings } from "@/server/settings";

export interface SettingsState {
  ok?: boolean;
  error?: string;
}

export async function saveSettingsAction(_prev: SettingsState, form: FormData): Promise<SettingsState> {
  await assertSession();
  const raw = {
    timezone: form.get("timezone"),
    weekStart: form.get("weekStart"),
    weightUnit: form.get("weightUnit"),
    morningCheckinTime: form.get("morningCheckinTime"),
    morningCheckinEnabled: form.get("morningCheckinEnabled") === "on",
    nightCheckinTime: form.get("nightCheckinTime"),
    nightCheckinEnabled: form.get("nightCheckinEnabled") === "on",
    blockStart: form.get("blockStart"),
    blockEnd: form.get("blockEnd"),
    blockBufferMinutes: form.get("blockBufferMinutes"),
  };
  const parsed = settingsUpdateSchema.safeParse(raw);
  if (!parsed.success) return { error: copy.app.genericError };
  updateSettings(getDb(), parsed.data);
  revalidatePath("/", "layout");
  return { ok: true };
}
