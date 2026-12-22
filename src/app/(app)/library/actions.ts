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
import { undoable, undoableAsync } from "@/server/actions/undoable";
import { touchFile } from "@/server/files";
import { createLibraryItem, deleteLibraryItem, getLibraryItem, rateResurfaced, updateLibraryItem } from "@/server/services/library";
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
  const type = str(f, "type");
  if (!["note", "highlight", "link", "pdf"].includes(type)) return { error: copy.app.genericError };
  const file = f.get("file");
  if (type === "pdf") {
    if (!(file instanceof File) || file.size === 0) return { error: copy.library.notPdf };
    if (file.size > 25 * 1024 * 1024) return { error: copy.library.tooLarge };
  }
  let id = 0;
  try {
    await undoableAsync(async (ctx, w) => {
      let item;
      if (type === "note") {
        item = createLibraryItem(ctx, { type: "note", title: str(f, "title"), body: str(f, "body"), ...common(f) }, w);
      } else if (type === "highlight") {
        const book = str(f, "source");
        item = createLibraryItem(ctx, { type: "highlight", title: book || str(f, "body").slice(0, 80), body: str(f, "body"), source: book || null, author: opt(f, "author"), comment: opt(f, "comment"), ...common(f) }, w);
      } else if (type === "link") {
        item = await saveLink(ctx, { url: str(f, "url"), reason: str(f, "comment") || undefined, ...common(f) }, w);
      } else {
        const pdf = file as File;
        item = await savePdf(ctx, new Uint8Array(await pdf.arrayBuffer()), { title: str(f, "title") || pdf.name.replace(/\.pdf$/i, ""), course: str(f, "source") || undefined, ...common(f) }, w);
      }
      id = item.id;
      return copy.undo.itemAdded(item.title);
    });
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
    await undoable((c, w) => {
      updateLibraryItem(c, z.number().int().positive().parse(id), input, w);
      return copy.undo.itemSaved(str(f, "title"));
    });
  } catch (e) {
    if (e instanceof z.ZodError) return { error: copy.library.checkFields };
    throw e;
  }
  revalidatePath(`/library/${id}`);
  redirect(`/library/${id}`);
}

export async function deleteItemAction(id: number): Promise<void> {
  await assertSession();
  await undoable((c, w) => {
    // Already gone, say from a double tap: nothing to write, so no batch and no toast.
    const item = getLibraryItem(c, z.number().int().positive().parse(id));
    if (!item) return "";
    // The file stays for the undo window, marked as let go of now; the nightly job removes it after that.
    touchFile(deleteLibraryItem(c, item.id, w), c.now);
    return copy.undo.itemDeleted(item.title);
  });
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
