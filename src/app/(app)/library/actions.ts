"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { copy } from "@/copy";
import { askLibrary, type AskResult } from "@/agent/ask";
import { getLlm } from "@/integrations/registry";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { LIFE_AREAS } from "@/server/db/schema";
import { removeFile } from "@/server/files";
import { createLibraryItem, deleteLibraryItem, rateResurfaced, updateLibraryItem } from "@/server/services/library";
import { IngestError, saveLink, savePdf } from "@/server/services/libraryIngest";
import { assertSession } from "@/server/session";

export interface LibraryFormState {
  error?: string;
}

const str = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" ? v.trim() : "";
};
const opt = (f: FormData, k: string) => str(f, k) || null;

function common(f: FormData) {
  const area = str(f, "area");
  const goal = Number(str(f, "goalId"));
  return {
    tags: str(f, "tags")
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 20),
    area: (LIFE_AREAS as readonly string[]).includes(area) ? (area as (typeof LIFE_AREAS)[number]) : null,
    goalId: Number.isInteger(goal) && goal > 0 ? goal : null,
  };
}

export async function saveItemAction(_prev: LibraryFormState, f: FormData): Promise<LibraryFormState> {
  await assertSession();
  const ctx = makeCtx(getDb());
  const type = str(f, "type");
  let id: number;
  try {
    if (type === "note") {
      id = createLibraryItem(ctx, { type: "note", title: str(f, "title"), body: str(f, "body"), ...common(f) }).id;
    } else if (type === "highlight") {
      const book = str(f, "source");
      id = createLibraryItem(ctx, { type: "highlight", title: book || str(f, "body").slice(0, 80), body: str(f, "body"), source: book || null, author: opt(f, "author"), comment: opt(f, "comment"), ...common(f) }).id;
    } else if (type === "link") {
      id = (await saveLink(ctx, { url: str(f, "url"), reason: str(f, "comment") || undefined, ...common(f) })).id;
    } else if (type === "pdf") {
      const file = f.get("file");
      if (!(file instanceof File) || file.size === 0) return { error: copy.library.notPdf };
      if (file.size > 25 * 1024 * 1024) return { error: copy.library.tooLarge };
      id = (await savePdf(ctx, new Uint8Array(await file.arrayBuffer()), { title: str(f, "title") || file.name.replace(/\.pdf$/i, ""), course: str(f, "source") || undefined, ...common(f) })).id;
    } else return { error: copy.app.genericError };
  } catch (e) {
    if (e instanceof IngestError) return { error: e.code === "too_large" ? copy.library.tooLarge : copy.library.notPdf };
    if (e instanceof z.ZodError) return { error: copy.library.checkFields };
    throw e;
  }
  revalidatePath("/library");
  redirect(`/library/${id}`);
}

export async function updateItemAction(id: number, _prev: LibraryFormState, f: FormData): Promise<LibraryFormState> {
  await assertSession();
  try {
    const input: Parameters<typeof updateLibraryItem>[2] = { title: str(f, "title"), comment: opt(f, "comment"), ...common(f) };
    if (f.has("body")) input.body = str(f, "body");
    if (f.has("source")) input.source = opt(f, "source");
    if (f.has("author")) input.author = opt(f, "author");
    updateLibraryItem(makeCtx(getDb()), z.number().int().positive().parse(id), input);
  } catch (e) {
    if (e instanceof z.ZodError) return { error: copy.library.checkFields };
    throw e;
  }
  revalidatePath(`/library/${id}`);
  redirect(`/library/${id}`);
}

export async function deleteItemAction(id: number): Promise<void> {
  await assertSession();
  removeFile(deleteLibraryItem(makeCtx(getDb()), z.number().int().positive().parse(id)));
  revalidatePath("/library");
  redirect("/library");
}

export async function rateAction(id: number, rating: "useful" | "less"): Promise<void> {
  await assertSession();
  rateResurfaced(makeCtx(getDb()), z.number().int().positive().parse(id), z.enum(["useful", "less"]).parse(rating));
}

export async function askAction(question: string): Promise<AskResult> {
  await assertSession();
  const q = z.string().trim().min(1).max(1000).parse(question);
  return askLibrary(makeCtx(getDb()), q, getLlm());
}
