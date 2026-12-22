"use client";

import { useEffect } from "react";
import { copy } from "@/copy";

/** Errors that mean the page came from an older build than the server is running. */
const STALE_BUILD = /ChunkLoadError|Loading (CSS )?chunk|dynamically imported module|Importing a module script failed|Failed to find Server Action|Server Action .* was not found/i;
const RELOAD_KEY = "pp-stale-reload";
const RELOAD_GUARD_MS = 30_000;

export function isStaleBuildError(error: unknown): boolean {
  const text = error instanceof Error ? `${error.name} ${error.message}` : String(error);
  return STALE_BUILD.test(text);
}

/**
 * Fallback for a page that failed. When the cause is an update to the app, the page reloads
 * itself once to pick up the new version; a second failure within 30 seconds shows this screen
 * so a real fault can never cause a reload loop.
 */
export function ErrorScreen({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    if (!isStaleBuildError(error)) return;
    const last = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0);
    if (Date.now() - last < RELOAD_GUARD_MS) return;
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
    window.location.reload();
  }, [error]);

  return (
    <div role="alert" className="mx-auto flex max-w-md flex-col gap-4 px-4 py-10">
      <h1 className="heading text-display font-extrabold">{copy.app.errorTitle}</h1>
      <p className="prewrap text-muted">{copy.app.errorBody}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => retry()} className="molten inline-flex min-h-11 items-center justify-center rounded-pill px-4 text-small font-bold uppercase tracking-wider hover:brightness-110">
          {copy.app.tryAgain}
        </button>
        <button type="button" onClick={() => window.location.reload()} className="inline-flex min-h-11 items-center justify-center rounded-pill border border-line bg-surface px-4 text-small uppercase tracking-wider text-text hover:border-muted">
          {copy.app.reload}
        </button>
      </div>
    </div>
  );
}
