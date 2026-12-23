"use client";

import { useSyncExternalStore } from "react";

/**
 * A small link between the chat (EmberChat, in the app layout) and the Ember page, which do not share a parent:
 * the chat publishes what it is doing, and the page asks it to open. Nothing here is saved.
 */
export type EmberChatStatus = "idle" | "thinking" | "done";

let status: EmberChatStatus = "idle";
const listeners = new Set<() => void>();
let opener: ((returnFocusTo: HTMLElement | null) => void) | null = null;

export function setEmberChatStatus(next: EmberChatStatus): void {
  if (next === status) return;
  status = next;
  for (const l of listeners) l();
}

export function useEmberChatStatus(): EmberChatStatus {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => status,
    () => "idle",
  );
}

/** Set by the chat; returns a function that clears it. */
export function registerEmberChatOpener(open: (returnFocusTo: HTMLElement | null) => void): () => void {
  opener = open;
  return () => {
    if (opener === open) opener = null;
  };
}

/** Opens the chat; when it closes, focus goes back to `returnFocusTo`. */
export function openEmberChat(returnFocusTo: HTMLElement | null): void {
  opener?.(returnFocusTo);
}

/** Where the round button's Ember was on screen when it was tapped, so the Ember page can grow out of it and shrink back. */
const FROM_KEY = "ember-from";
export interface EmberRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function saveEmberOrigin(rect: DOMRect): void {
  try {
    sessionStorage.setItem(FROM_KEY, JSON.stringify({ x: rect.left, y: rect.top, w: rect.width, h: rect.height }));
  } catch {
    /* storage blocked: the page fades in instead */
  }
}

export function readEmberOrigin(): EmberRect | null {
  try {
    const raw = sessionStorage.getItem(FROM_KEY);
    const r = raw ? (JSON.parse(raw) as EmberRect) : null;
    return r && [r.x, r.y, r.w, r.h].every(Number.isFinite) && r.w > 0 ? r : null;
  } catch {
    return null;
  }
}

export function clearEmberOrigin(): void {
  try {
    sessionStorage.removeItem(FROM_KEY);
  } catch {
    /* nothing to clear */
  }
}

/**
 * While the Ember page loads, its loading screen holds Ember where the button was, at the button's heat, over a dark
 * background. The page then grows Ember from there without fading the background in a second time.
 */
let heatHint = 0;
let loadingShown = false;

export function setEmberHeatHint(heat: number): void {
  heatHint = heat;
}

export function emberHeatHint(): number {
  return heatHint;
}

export function markEmberLoadingShown(): void {
  loadingShown = true;
}

/** True once after the loading screen showed. */
export function takeEmberLoadingShown(): boolean {
  const shown = loadingShown;
  loadingShown = false;
  return shown;
}
