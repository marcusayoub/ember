"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { createJournalEntry, deleteJournalEntry, setJournalShared, updateJournalText } from "@/server/services/journal";
import { assertSession } from "@/server/session";

const id = z.number().int().positive();
const text = z.string().trim().min(1).max(50_000);

export async function saveJournalAction(value: string): Promise<{ ok?: boolean; error?: boolean }> {
  await assertSession();
  const parsed = text.safeParse(value);
  if (!parsed.success) return { error: true };
  createJournalEntry(makeCtx(getDb()), { text: parsed.data });
  revalidatePath("/journal");
  return { ok: true };
}

export async function updateJournalAction(entryId: number, value: string): Promise<{ error?: boolean }> {
  await assertSession();
  const parsed = text.safeParse(value);
  if (!parsed.success) return { error: true };
  updateJournalText(makeCtx(getDb()), id.parse(entryId), parsed.data);
  revalidatePath("/journal");
  redirect("/journal");
}

export async function setSharedAction(entryId: number, shared: boolean): Promise<void> {
  await assertSession();
  setJournalShared(makeCtx(getDb()), id.parse(entryId), z.boolean().parse(shared));
  revalidatePath("/journal");
}

export async function deleteJournalAction(entryId: number): Promise<void> {
  await assertSession();
  deleteJournalEntry(makeCtx(getDb()), id.parse(entryId));
  revalidatePath("/journal");
  redirect("/journal");
}
