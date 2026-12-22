"use client";

import { type CSSProperties, type KeyboardEvent, type PointerEvent, useEffect, useLayoutEffect, useRef, useState } from "react";

type Key = number;

/** Where a drag would put the item: the index it started at and the index it would land on. */
export interface DragState {
  id: Key;
  from: number;
  over: number;
  dy: number;
  /** How far the items it passes shift to make room: its height plus the gap between items. */
  space: number;
}

interface Session extends DragState {
  pointerId: number;
  startY: number;
  startClientY: number;
  clientY: number;
  moved: boolean;
  /** Page coordinates of every item when the drag started; items only move by transform until the drop. */
  tops: number[];
  heights: number[];
  frame: number;
}

/** Bands at the top and bottom of the screen where a drag scrolls the page. The bottom one clears the nav bar. */
const EDGE_TOP = 96;
const EDGE_BOTTOM = 176;
const MAX_SCROLL = 16;

/** The index the dragged item lands on: it passes a neighbour once its leading edge crosses that neighbour's middle. */
export function dropIndex(tops: number[], heights: number[], from: number, dy: number): number {
  const top = tops[from]! + dy;
  const bottom = top + heights[from]!;
  let over = from;
  for (let j = from + 1; j < tops.length; j++) {
    if (bottom > tops[j]! + heights[j]! / 2) over = j;
    else break;
  }
  if (over !== from) return over;
  for (let j = from - 1; j >= 0; j--) {
    if (top < tops[j]! + heights[j]! / 2) over = j;
    else break;
  }
  return over;
}

/** Moves one entry of a list, returning a new list. */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  const next = list.slice();
  const [item] = next.splice(from, 1);
  if (item === undefined) return next;
  next.splice(to, 0, item);
  return next;
}

/**
 * Drag to reorder for a vertical list. Each item gets itemProps; each item that can move gets a handle with
 * handleProps. A finger, a mouse or the arrow keys on a focused handle move an item; onMove gets the old and
 * new index once, on the drop. The page scrolls while the item is held near the top or bottom of the screen.
 */
export function useSortable({ ids, onMove }: { ids: Key[]; onMove: (from: number, to: number) => void }) {
  const items = useRef(new Map<Key, HTMLElement>());
  const handles = useRef(new Map<Key, HTMLElement>());
  const session = useRef<Session | null>(null);
  const refocus = useRef<Key | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);

  // A handle moved by the keyboard keeps focus once the list has been put in its new order.
  useLayoutEffect(() => {
    if (refocus.current === null) return;
    handles.current.get(refocus.current)?.focus();
    refocus.current = null;
  });

  useEffect(() => () => cancelAnimationFrame(session.current?.frame ?? 0), []);

  const update = (s: Session) => {
    const dy = s.clientY + window.scrollY - s.startY;
    const n = s.tops.length;
    // The item stays within the list.
    const min = s.tops[0]! - s.tops[s.from]!;
    const max = s.tops[n - 1]! + s.heights[n - 1]! - (s.tops[s.from]! + s.heights[s.from]!);
    s.dy = Math.min(max, Math.max(min, dy));
    s.over = dropIndex(s.tops, s.heights, s.from, s.dy);
    setDrag({ id: s.id, from: s.from, over: s.over, dy: s.dy, space: s.space });
  };

  const scroll = () => {
    const s = session.current;
    if (!s) return;
    if (s.moved) {
      const y = s.clientY;
      const bottom = window.innerHeight - EDGE_BOTTOM;
      // Only the way the finger is heading, so a handle that starts near an edge does not scroll the page away from it.
      const speed = y < EDGE_TOP && y < s.startClientY ? -((EDGE_TOP - y) / EDGE_TOP) : y > bottom && y > s.startClientY ? (y - bottom) / EDGE_BOTTOM : 0;
      if (speed !== 0) {
        const before = window.scrollY;
        window.scrollBy(0, Math.round(Math.max(-1, Math.min(1, speed)) * MAX_SCROLL));
        if (window.scrollY !== before) update(s);
      }
    }
    s.frame = requestAnimationFrame(scroll);
  };

  const finish = (commit: boolean) => {
    const s = session.current;
    if (!s) return;
    cancelAnimationFrame(s.frame);
    session.current = null;
    setDrag(null);
    if (commit && s.over !== s.from) onMove(s.from, s.over);
  };

  const itemProps = (id: Key) => {
    const index = ids.indexOf(id);
    let shift = 0;
    if (drag && id !== drag.id) {
      if (drag.from < drag.over && index > drag.from && index <= drag.over) shift = -drag.space;
      if (drag.over < drag.from && index >= drag.over && index < drag.from) shift = drag.space;
    }
    const lifted = drag?.id === id;
    const style: CSSProperties = {
      transform: lifted ? `translateY(${drag.dy}px)` : shift ? `translateY(${shift}px)` : undefined,
      // Neighbours glide out of the way; the held item follows the finger exactly; the drop itself does not animate.
      transition: drag && !lifted ? "transform var(--motion-base) var(--ease-standard)" : undefined,
      position: "relative",
      zIndex: lifted ? 20 : undefined,
    };
    return {
      ref: (el: HTMLElement | null) => {
        if (el) items.current.set(id, el);
        else items.current.delete(id);
      },
      style,
      lifted,
    };
  };

  const handleProps = (id: Key) => ({
    ref: (el: HTMLElement | null) => {
      if (el) handles.current.set(id, el);
      else handles.current.delete(id);
    },
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if (session.current || (e.pointerType === "mouse" && e.button !== 0)) return;
      const from = ids.indexOf(id);
      const els = ids.map((k) => items.current.get(k));
      if (from < 0 || els.some((el) => !el)) return;
      // Keep the swipe on a task row, text selection and scrolling out of it.
      e.preventDefault();
      e.stopPropagation();
      const rects = els.map((el) => el!.getBoundingClientRect());
      const tops = rects.map((r) => r.top + window.scrollY);
      const heights = rects.map((r) => r.height);
      const gap = rects.length > 1 ? Math.max(0, rects[1]!.top - rects[0]!.bottom) : 0;
      e.currentTarget.setPointerCapture(e.pointerId);
      const space = heights[from]! + gap;
      const s: Session = { id, from, over: from, dy: 0, space, pointerId: e.pointerId, startY: e.clientY + window.scrollY, startClientY: e.clientY, clientY: e.clientY, moved: false, tops, heights, frame: 0 };
      session.current = s;
      s.frame = requestAnimationFrame(scroll);
      setDrag({ id, from, over: from, dy: 0, space });
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      const s = session.current;
      if (!s || s.pointerId !== e.pointerId) return;
      s.clientY = e.clientY;
      if (Math.abs(e.clientY + window.scrollY - s.startY) > 6) s.moved = true;
      update(s);
    },
    onPointerUp: () => finish(true),
    onPointerCancel: () => finish(false),
    onLostPointerCapture: () => finish(true),
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
      if (e.key === "Escape" && session.current) {
        e.preventDefault();
        finish(false);
        return;
      }
      if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
      e.preventDefault();
      const from = ids.indexOf(id);
      const to = e.key === "ArrowUp" ? from - 1 : from + 1;
      if (from < 0 || to < 0 || to >= ids.length) return;
      refocus.current = id;
      onMove(from, to);
    },
  });

  return { drag, itemProps, handleProps };
}
