"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { copy } from "@/copy";
import { UNDO_COOKIE, type UndoOffer as Offer } from "@/domain/undoOffer";
import { useToast } from "./Toast";

/**
 * Turns the server's undo offer into a toast with Undo, once. The cookie is cleared as soon as the toast shows,
 * so a reload or the next page does not offer it again. Undo reverses the whole change through /api/undo;
 * after the toast has gone, the same change can still be undone from Activity for 24 hours.
 */
export function UndoOffer({ offer }: { offer: Offer | null }) {
  const toast = useToast();
  const router = useRouter();
  const shown = useRef<number | null>(null);

  useEffect(() => {
    if (!offer || shown.current === offer.id) return;
    shown.current = offer.id;
    document.cookie = `${UNDO_COOKIE}=; Max-Age=0; path=/; SameSite=Lax`;
    const undo = async () => {
      const res = await fetch("/api/undo", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ batchId: offer.id }) }).catch(() => null);
      const body = (await res?.json().catch(() => null)) as { ok: boolean; skipped: unknown[] } | null;
      if (!body) toast({ message: copy.undo.undoFailed, tone: "alert" });
      else if (!body.ok) toast({ message: copy.agent.undoExpired });
      else toast({ message: body.skipped.length ? copy.agent.undoPartial(body.skipped.length) : copy.agent.undone });
      router.refresh();
    };
    toast({ message: offer.message, action: { label: copy.agent.undo, run: () => void undo() } });
  }, [offer, toast, router]);

  return null;
}
