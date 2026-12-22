import { z } from "zod";
import { LinkFetchError, readableFromHtml, safeFetch } from "@/integrations/linkFetch";
import { extractPdfPages, looksLikePdf, PDF_MAX_BYTES } from "@/integrations/pdf";
import type { Ctx } from "../clock";
import { LIFE_AREAS } from "../db/schema";
import { directWriter, type Writer } from "../actions/writer";
import { removeFile, saveFile } from "../files";
import { createLibraryItem, type LibraryItemRow } from "./library";

const common = z.object({
  tags: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  area: z.enum(LIFE_AREAS).nullable().optional(),
  goalId: z.number().int().positive().nullable().optional(),
});

export const linkInput = common.extend({ url: z.string().trim().url().max(2000), reason: z.string().trim().max(5000).optional(), title: z.string().trim().max(300).optional() });

export class IngestError extends Error {
  constructor(public code: "too_large" | "not_pdf") {
    super(code);
  }
}

/**
 * Saves a link. The page is fetched on the server; if it cannot be read the item is still kept,
 * marked unreadable with the reason, never failing silently.
 */
export async function saveLink(ctx: Ctx, input: z.input<typeof linkInput>, w: Writer = directWriter(ctx.db), fetcher = safeFetch): Promise<LibraryItemRow> {
  const d = linkInput.parse(input);
  const base = { type: "link" as const, url: d.url, comment: d.reason ?? null, tags: d.tags, area: d.area ?? null, goalId: d.goalId ?? null };
  try {
    const res = await fetcher(d.url);
    if (res.contentType.includes("application/pdf") || looksLikePdf(res.body)) {
      const pages = await extractPdfPages(res.body).catch(() => []);
      return createLibraryItem(
        ctx,
        { ...base, title: d.title || new URL(res.finalUrl).pathname.split("/").pop() || d.url, pages, status: pages.length ? "ok" : "no_text", statusDetail: pages.length ? null : "no_text" },
        w,
      );
    }
    if (!/html|text\/plain/.test(res.contentType)) throw new LinkFetchError("http");
    const text = res.body.toString("utf8");
    const page = res.contentType.includes("html") ? await readableFromHtml(text, res.finalUrl) : { title: d.url, text, siteName: null };
    if (!page.text.trim()) throw new LinkFetchError("http");
    return createLibraryItem(ctx, { ...base, title: d.title || page.title, body: page.text, source: page.siteName, status: "ok" }, w);
  } catch (e) {
    const reason = e instanceof LinkFetchError ? e.reason : "network";
    return createLibraryItem(ctx, { ...base, title: d.title || d.url.replace(/^https?:\/\//, "").slice(0, 300), status: "unreadable", statusDetail: reason }, w);
  }
}

export const pdfInput = common.extend({ title: z.string().trim().min(1).max(300), course: z.string().trim().max(300).optional() });

/** Saves a PDF up to 25 MB with its text by page. A PDF with no text layer is kept and marked. */
export async function savePdf(ctx: Ctx, file: Uint8Array, input: z.input<typeof pdfInput>, w: Writer = directWriter(ctx.db)): Promise<LibraryItemRow> {
  const d = pdfInput.parse(input);
  if (file.byteLength > PDF_MAX_BYTES) throw new IngestError("too_large");
  if (!looksLikePdf(file)) throw new IngestError("not_pdf");
  const name = saveFile(file, "pdf");
  try {
    const pages = await extractPdfPages(file).catch(() => []);
    return createLibraryItem(ctx, {
      type: "pdf",
      title: d.title,
      source: d.course ?? null,
      filePath: name,
      pages,
      status: pages.length ? "ok" : "no_text",
      statusDetail: pages.length ? null : "no_text",
      tags: d.tags,
      area: d.area ?? null,
      goalId: d.goalId ?? null,
    }, w);
  } catch (e) {
    removeFile(name);
    throw e;
  }
}
