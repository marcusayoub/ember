"use client";

import { type ButtonHTMLAttributes, useState } from "react";

/**
 * Square check control with a 44 px target. Done shows a check mark and glow, never colour alone.
 * Turning done after the first render plays the tick: the box pops, a square ring leaves it and the
 * check draws in. Loading a page that is already done plays nothing.
 */
export function TickButton({ done, label, className = "", ...rest }: { done: boolean; label: string } & ButtonHTMLAttributes<HTMLButtonElement>) {
  const [play, setPlay] = useState(0);
  const [was, setWas] = useState(done);
  // Adjusted during render, so the tick starts on the same frame the box turns done.
  if (done !== was) {
    setWas(done);
    if (done) setPlay(play + 1);
  }
  const playing = play > 0 && done;
  return (
    <button type="button" aria-pressed={done} aria-label={label} className={`flex h-11 w-11 shrink-0 items-center justify-center ${className}`} {...rest}>
      <span className="relative flex h-7 w-7 items-center justify-center">
        {playing && <span key={`ring${play}`} aria-hidden="true" className="tick-ring pointer-events-none absolute inset-0 rounded-check border-2 border-accent" />}
        <span
          key={`box${play}`}
          className={`motion-fast flex h-7 w-7 items-center justify-center rounded-check border-2 transition-colors ${done ? "glow border-accent bg-accent text-bg" : "border-muted text-transparent"} ${playing ? "tick-pop" : ""}`}
        >
          <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" className={playing ? "tick-draw" : undefined}>
            <path d="M4 12l5 5L20 6" />
          </svg>
        </span>
      </span>
    </button>
  );
}
