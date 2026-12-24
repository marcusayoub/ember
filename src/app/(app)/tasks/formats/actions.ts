"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { copy } from "@/copy";
import { LIST_FORMATS } from "@/domain/listFormats";
import { undoable } from "@/server/actions/undoable";
import { setListFormat, startTry, stopTry } from "@/server/services/listFormats";
import { assertSession } from "@/server/session";

const formatInput = z.enum(LIST_FORMATS);

export interface FormatActionResult {
  ok?: boolean;
  error?: string;
}

async function run(fn: () => Promise<void>): Promise<FormatActionResult> {
  await assertSession();
  try {
    await fn();
  } catch (e) {
    if (e instanceof z.ZodError) return { error: copy.app.saveFailed };
    throw e;
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Switches the Tasks page to a format, with Undo. Choosing a format on its own ends a running try. */
export async function chooseFormatAction(format: string): Promise<FormatActionResult> {
  return run(async () => {
    const f = formatInput.parse(format);
    await undoable((c, w) => {
      stopTry(c, w);
      setListFormat(c, f, w);
      return copy.undo.formatSwitched(copy.formats.names[f]);
    });
  });
}

/** Starts a 7 day try of a format, which switches to it, with Undo. */
export async function tryFormatAction(format: string): Promise<FormatActionResult> {
  return run(async () => {
    const f = formatInput.parse(format);
    await undoable((c, w) => {
      startTry(c, f, w);
      return copy.undo.tryStarted(copy.formats.names[f]);
    });
  });
}
