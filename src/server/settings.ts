import { eq } from "drizzle-orm";
import { z } from "zod";
import { isValidTimeZone } from "@/domain/dates";
import type { Db } from "./db";
import { settings } from "./db/schema";
import { directWriter, type Writer } from "./actions/writer";

export type Settings = typeof settings.$inferSelect;

export function getSettings(db: Db): Settings {
  const row = db.select().from(settings).where(eq(settings.id, 1)).get();
  if (row) return row;
  db.insert(settings).values({ id: 1 }).onConflictDoNothing().run();
  return db.select().from(settings).where(eq(settings.id, 1)).get() as Settings;
}

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export const settingsUpdateSchema = z
  .object({
    timezone: z.string().refine(isValidTimeZone),
    weekStart: z.coerce.number().int().min(1).max(7),
    weightUnit: z.enum(["kg", "lb"]),
    morningCheckinTime: time,
    morningCheckinEnabled: z.boolean(),
    nightCheckinTime: time,
    nightCheckinEnabled: z.boolean(),
    weeklyReviewTime: time,
    weeklyReviewEnabled: z.boolean(),
    blockStart: time,
    blockEnd: time,
    blockBufferMinutes: z.coerce.number().int().min(0).max(120),
    selectedCalendars: z.array(z.string().min(1).max(300)).max(50),
  })
  .partial()
  .refine((s) => !s.blockStart || !s.blockEnd || s.blockStart < s.blockEnd, { path: ["blockEnd"] });

export type SettingsUpdate = z.infer<typeof settingsUpdateSchema>;

export function updateSettings(db: Db, patch: SettingsUpdate, w: Writer = directWriter(db)): Settings {
  getSettings(db);
  const parsed = settingsUpdateSchema.parse(patch);
  if (Object.keys(parsed).length > 0) w.update("settings", 1, parsed);
  return getSettings(db);
}
