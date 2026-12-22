"use client";

import { type ReactNode, useEffect, useRef } from "react";
import { duration, reducedMotion } from "@/components/ui/motion";

/** An arc from the top, clockwise, as a path: a full turn is drawn as two half arcs. */
function arc(cx: number, cy: number, r: number, f: number): string {
  const t = Math.max(0, Math.min(1, f));
  if (t <= 0) return "";
  const point = (a: number) => `${cx + r * Math.sin(a)} ${cy - r * Math.cos(a)}`;
  if (t >= 1) return `M ${point(0)} A ${r} ${r} 0 1 1 ${point(Math.PI)} A ${r} ${r} 0 1 1 ${point(2 * Math.PI - 1e-4)}`;
  const end = t * 2 * Math.PI;
  return `M ${point(0)} A ${r} ${r} 0 ${t > 0.5 ? 1 : 0} 1 ${point(end)}`;
}

const easeOut = (t: number) => 1 - (1 - t) ** 3;

/**
 * A progress ring in hand written SVG, with square ends. It fills from empty to its value once on load;
 * with reduced motion it shows the value at once. The arc is a path redrawn each frame, so the stroke stays one solid line.
 */
export function Ring({
  value,
  max,
  size,
  thickness,
  label,
  children,
}: {
  /** Null draws only the track. */
  value: number | null;
  max: number;
  size: number;
  thickness: number;
  /** What a screen reader hears, such as "Sleep performance 86%". */
  label: string;
  children?: ReactNode;
}) {
  const path = useRef<SVGPathElement>(null);
  const c = size / 2;
  const r = c - thickness / 2;
  const target = value === null ? 0 : value / max;
  useEffect(() => {
    const el = path.current;
    if (!el) return;
    if (reducedMotion() || target <= 0) {
      el.setAttribute("d", arc(c, c, r, target));
      return;
    }
    const start = performance.now();
    const total = duration.celebrate;
    let frame = requestAnimationFrame(function step(now) {
      const t = Math.min(1, (now - start) / total);
      el.setAttribute("d", arc(c, c, r, target * easeOut(t)));
      if (t < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [c, r, target]);
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" focusable="false" className="block">
        <path d={arc(c, c, r, 1)} fill="none" stroke="var(--health-4)" strokeWidth={thickness} />
        <path ref={path} d="" fill="none" stroke="var(--health-1)" strokeWidth={thickness} strokeLinecap="butt" />
      </svg>
      <div aria-hidden="true" className="absolute inset-0 flex flex-col items-center justify-center text-center">
        {children}
      </div>
    </div>
  );
}
