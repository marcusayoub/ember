"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getGoogle, getWhoop } from "@/integrations/registry";
import { deleteTokens, loadTokens } from "@/integrations/tokens";
import { integrationStatus } from "@/server/db/schema";
import { copy } from "@/copy";
import { getDb } from "@/server/db";
import { undoable } from "@/server/actions/undoable";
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
    weeklyReviewTime: form.get("weeklyReviewTime"),
    weeklyReviewEnabled: form.get("weeklyReviewEnabled") === "on",
    blockStart: form.get("blockStart"),
    blockEnd: form.get("blockEnd"),
    blockBufferMinutes: form.get("blockBufferMinutes"),
  };
  const parsed = settingsUpdateSchema.safeParse(raw);
  if (!parsed.success) return { error: copy.app.genericError };
  await undoable((c, w) => {
    updateSettings(c.db, parsed.data, w);
    return copy.undo.settingsSaved;
  });
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function disconnectAction(provider: "google" | "whoop"): Promise<void> {
  await assertSession();
  const p = z.enum(["google", "whoop"]).parse(provider);
  const db = getDb();
  const client = p === "google" ? getGoogle() : getWhoop();
  const tokens = loadTokens(db, p);
  // Revoke at the provider when possible, then forget the tokens either way.
  if (client && tokens) await client.revoke(tokens.refreshToken ?? tokens.accessToken).catch(() => undefined);
  deleteTokens(db, p);
  db.delete(integrationStatus).where(eq(integrationStatus.provider, p)).run();
  revalidatePath("/", "layout");
}

export async function saveCalendarsAction(form: FormData): Promise<void> {
  await assertSession();
  const ids = form.getAll("calendar").map(String).filter((s) => s.length > 0 && s.length < 300).slice(0, 20);
  await undoable((c, w) => {
    updateSettings(c.db, { selectedCalendars: ids.length ? ids : ["primary"] }, w);
    return copy.undo.calendarsSaved;
  });
  revalidatePath("/", "layout");
}
