"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { createJournalEntry, deleteJournalEntry, setJournalShared, updateJournalText } from "@/server/services/journal";
import { copy } from "@/copy";
import { undoable } from "@/server/actions/undoable";
import { assertSession } from "@/server/session";

const id = z.number().int().positive();
const text = z.string().trim().min(1).max(50_000);

export async function saveJournalAction(value: string): Promise<{ ok?: boolean; error?: boolean }> {
  await assertSession();
  const parsed = text.safeParse(value);
  if (!parsed.success) return { error: true };
  // The toast and Activity name the change, never the entry's text.
  await undoable((c, w) => {
    createJournalEntry(c, { text: parsed.data }, w);
    return copy.undo.journalSaved;
  });
  revalidatePath("/journal");
  return { ok: true };
}

export async function updateJournalAction(entryId: number, value: string): Promise<{ error?: boolean }> {
  await assertSession();
  const parsed = text.safeParse(value);
  if (!parsed.success) return { error: true };
  await undoable((c, w) => {
    updateJournalText(c, id.parse(entryId), parsed.data, w);
    return copy.undo.journalEdited;
  });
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
  await undoable((c, w) => {
    deleteJournalEntry(c, id.parse(entryId), w);
    return copy.undo.journalDeleted;
  });
  revalidatePath("/journal");
  redirect("/journal");
}
