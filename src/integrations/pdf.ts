export const PDF_MAX_BYTES = 25 * 1024 * 1024;

export function looksLikePdf(buf: Uint8Array): boolean {
  return buf.length > 4 && buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46; // %PDF
}

/** Extracts text per page. Returns an empty list for a PDF without a text layer. */
export async function extractPdfPages(buf: Uint8Array): Promise<Array<{ pageNumber: number; text: string }>> {
  const { extractText, getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(new Uint8Array(buf));
  const { text } = await extractText(pdf, { mergePages: false });
  const pages = (Array.isArray(text) ? text : [text]).map((t, i) => ({ pageNumber: i + 1, text: String(t).replace(/[ \t]+/g, " ").trim() }));
  return pages.some((p) => p.text.length > 0) ? pages : [];
}
