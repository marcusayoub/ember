"use client";

import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { copy } from "@/copy";
import { Icon } from "./Icon";

export interface ToastInput {
  message: string;
  tone?: "info" | "alert";
  /** One action, such as Undo. Running it closes the toast. */
  action?: { label: string; run: () => void };
}

interface ToastState extends ToastInput {
  id: number;
}

const ToastContext = createContext<(t: ToastInput) => void>(() => {});

/** Shows a toast above the bottom bar. One at a time: a new one replaces the last. */
export function useToast() {
  return useContext(ToastContext);
}

/** How long a toast stays: longer when it offers Undo, so there is time to reach it. */
const STAY_MS = { plain: 4000, action: 7000 };

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastState | null>(null);
  const next = useRef(0);
  const show = useCallback((t: ToastInput) => {
    next.current += 1;
    setToast({ ...t, id: next.current });
  }, []);
  const value = useMemo(() => show, [show]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <ToastSlot toast={toast} onClose={() => setToast(null)} />
    </ToastContext.Provider>
  );
}

/**
 * Fixed above the bottom bar, so a toast never moves the page. The live region is always there,
 * so screen readers hear each new message.
 */
function ToastSlot({ toast, onClose }: { toast: ToastState | null; onClose: () => void }) {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (!toast || held) return;
    const timer = window.setTimeout(onClose, toast.action ? STAY_MS.action : STAY_MS.plain);
    return () => window.clearTimeout(timer);
  }, [toast, held, onClose]);
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(11.5rem+env(safe-area-inset-bottom))] z-40 flex justify-center px-4">
      <div role="status" aria-live="polite" className="w-full max-w-md">
        {toast && (
          <div
            key={toast.id}
            onPointerEnter={() => setHeld(true)}
            onPointerLeave={() => setHeld(false)}
            onFocus={() => setHeld(true)}
            onBlur={() => setHeld(false)}
            className={`rise-in pointer-events-auto flex min-h-12 items-center gap-3 rounded-card border bg-surface py-1 pl-3 pr-1 shadow-[0_8px_24px_rgb(0_0_0/0.6)] ${toast.tone === "alert" ? "border-alert" : "border-line"}`}
          >
            <span className={`prewrap min-w-0 flex-1 py-2 text-small ${toast.tone === "alert" ? "text-alert" : "text-text"}`}>{toast.message}</span>
            {toast.action && (
              <button
                type="button"
                onClick={() => {
                  toast.action?.run();
                  onClose();
                }}
                className="label flex h-11 shrink-0 items-center gap-1 rounded-pill px-3 text-accent hover:bg-accent hover:text-bg"
              >
                <Icon name="undo" size={16} />
                {toast.action.label}
              </button>
            )}
            <button type="button" onClick={onClose} aria-label={copy.app.dismiss} className="flex h-11 w-11 shrink-0 items-center justify-center text-muted hover:text-text">
              <Icon name="close" size={16} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
