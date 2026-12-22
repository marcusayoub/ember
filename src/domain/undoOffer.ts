/**
 * After the user changes something, the server leaves a short lived cookie naming the batch that can undo it,
 * and the page offers Undo in a toast. A cookie works for every action, including ones that redirect,
 * and stays on the device that made the change.
 */
export const UNDO_COOKIE = "pp_undo";

/** Long enough to survive a redirect; the page clears it as soon as it shows the toast. */
export const UNDO_COOKIE_SECONDS = 120;

export interface UndoOffer {
  id: number;
  message: string;
}

export function encodeUndoOffer(offer: UndoOffer): string {
  return encodeURIComponent(JSON.stringify(offer));
}

export function parseUndoOffer(raw: string | undefined | null): UndoOffer | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(decodeURIComponent(raw)) as unknown;
    if (v && typeof v === "object" && Number.isInteger((v as UndoOffer).id) && (v as UndoOffer).id > 0 && typeof (v as UndoOffer).message === "string") {
      return { id: (v as UndoOffer).id, message: (v as UndoOffer).message.slice(0, 300) };
    }
  } catch {
    // A damaged cookie is ignored.
  }
  return null;
}
