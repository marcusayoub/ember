"use client";

import { type ReactNode, useEffect, useId, useRef } from "react";
import { copy } from "@/copy";
import { Icon } from "./Icon";

/**
 * A panel over the page: up from the bottom on a phone, in the middle on wider screens. A native modal dialog,
 * so focus stays inside, the page behind is inert, and Escape closes it. A tap on the dimmed page closes it too.
 * It opens when mounted; the parent unmounts it to close, so each opening starts fresh.
 */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    // The page behind does not scroll under the sheet.
    const html = document.documentElement;
    const was = html.style.overflow;
    html.style.overflow = "hidden";
    return () => {
      html.style.overflow = was;
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      className="sheet-in m-0 mt-auto max-h-[92dvh] w-full max-w-none overflow-y-auto overscroll-contain rounded-t-card border-t border-accent bg-surface p-0 text-text backdrop:bg-black/70 sm:m-auto sm:max-w-lg sm:rounded-card sm:border"
    >
      <div className="flex flex-col gap-4 p-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-between gap-3">
          <h2 id={titleId} className="heading text-heading font-bold">
            {title}
          </h2>
          <button type="button" onClick={onClose} aria-label={copy.app.close} className="-mr-2 flex h-11 w-11 items-center justify-center text-muted hover:text-text">
            <Icon name="close" size={20} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
