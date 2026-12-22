"use client";

/**
 * Meniscus, a liquid bottom navigation bar: a free piece by Code and Chill.
 * Full component: https://codeandchill.store/components/meniscus?utm_source=21st&utm_medium=code
 *
 * Changes for this app: items may carry an href, and then each tab is a real page link (aria-current marks the
 * page) inside the app's navigation landmark; value may be -1 when no tab owns the page, which flattens the
 * surface and hides the bead; select always springs the bead to the chosen slot; the styles live in globals.css
 * and the colours in theme.css; the demo's default items are not included.
 */
import Link from "next/link";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";

/* Meniscus: a liquid bottom tab bar.
   The bar's top edge is a liquid surface: the selected tab is a bead the
   surface dips beneath. The dip is one parametric socket cut into a single
   SVG path, so it leans into the direction of travel and stretches with
   speed. One critically damped spring drives it (no overshoot, no wobble).
   You can also drag the bead along the bar. */

export type MeniscusItem = {
  label: string;
  /** 24 by 24 stroke icon */
  icon: ReactNode;
  /** Tab colour while this tab is selected: its label and focus ring */
  accent: string;
  /** With an href the tab is a link to that page. */
  href?: string;
};

/* Colours come from theme.css so the whole app keeps one palette. */
const PALETTE = {
  dark: {
    plateHi: "var(--color-nav-plate-hi)",
    plateLo: "var(--color-nav-plate-lo)",
    rim: "var(--color-nav-rim)",
    rimHi: 0.35,
    rimLo: 0.05,
    iconOff: "var(--color-nav-icon-off)",
    iconOn: "var(--color-nav-icon-on)",
    shadow: "rgba(0,0,0,.5)",
    cast: "rgba(0,0,0,.74)",
  },
  light: {
    plateHi: "#ffffff",
    plateLo: "#f1edf6",
    rim: "#ffffff",
    rimHi: 1,
    rimLo: 0.4,
    iconOff: "#6b6478",
    iconOn: "#1a1420",
    shadow: "rgba(40,24,60,.18)",
    cast: "rgba(40,24,60,.28)",
  },
} as const;

export type MeniscusTabBarProps = {
  items: MeniscusItem[];
  /** Selected index (controlled), or -1 for none. Leave out to let the bar manage it. */
  value?: number;
  defaultValue?: number;
  /** Called when a key or a drag picks a tab. A tap on a link tab simply follows the link. */
  onChange?: (index: number) => void;
  theme?: "dark" | "light";
  /** Spring stiffness for a tap; lower is slower */
  stiffness?: number;
  /** How much the surface leans and stretches with speed, 0 to 1.5 */
  liquid?: number;
  /** Bar height in px */
  height?: number;
  ariaLabel?: string;
  className?: string;
};

type Geo = { W: number; H: number; R: number; D: number; RB: number; S: number; slots: number[]; span: number };

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const smooth = (t: number) => t * t * (3 - 2 * t);
const at = (list: number[], i: number) => list[i] ?? 0;
// Half width of a socket built from a shoulder of radius s tangent to the top
// edge and a bowl of radius rb centred at (x, by): external tangency.
const reach = (s: number, rb: number, by: number) => Math.sqrt(Math.max((s + rb) ** 2 - (s - by) ** 2, 1));

/* One closed path. Along the top edge the flat run is interrupted by a socket
   of three tangent arcs: a convex shoulder down, a concave bowl that wraps the
   bead, and a shoulder back up. The two shoulder radii are independent; that
   is where the liquid lives. */
function socketPath(g: Geo, bx: number, rb: number, sL: number, sR: number) {
  const { W, H, R } = g;
  const by = 0;
  const wing = (s: number, side: number) => {
    const L = s + rb;
    const sx = bx + side * reach(s, rb, by);
    return { sx, tx: sx + ((bx - sx) / L) * s, ty: s + ((by - s) / L) * s };
  };
  const A = wing(sL, -1);
  const B = wing(sR, 1);
  const a0 = Math.atan2(A.ty - by, A.tx - bx);
  const a1 = Math.atan2(B.ty - by, B.tx - bx);
  let sweep = ((a0 - a1) * 180) / Math.PI;
  while (sweep < 0) sweep += 360;
  const large = sweep > 180 ? 1 : 0;
  const n = (v: number) => v.toFixed(2);
  return (
    `M0 ${n(R)}A${n(R)} ${n(R)} 0 0 1 ${n(R)} 0` +
    `L${n(clamp(A.sx, R, W - R))} 0` +
    `A${n(sL)} ${n(sL)} 0 0 1 ${n(A.tx)} ${n(A.ty)}` +
    `A${n(rb)} ${n(rb)} 0 ${large} 0 ${n(B.tx)} ${n(B.ty)}` +
    `A${n(sR)} ${n(sR)} 0 0 1 ${n(clamp(B.sx, R, W - R))} 0` +
    `L${n(W - R)} 0A${n(R)} ${n(R)} 0 0 1 ${n(W)} ${n(R)}` +
    `L${n(W)} ${n(H - R)}A${n(R)} ${n(R)} 0 0 1 ${n(W - R)} ${n(H)}` +
    `L${n(R)} ${n(H)}A${n(R)} ${n(R)} 0 0 1 0 ${n(H - R)}Z`
  );
}

/* The plate with no socket, for a page that belongs to no tab. */
function flatPath(g: Geo) {
  const { W, H, R } = g;
  const n = (v: number) => v.toFixed(2);
  return (
    `M0 ${n(R)}A${n(R)} ${n(R)} 0 0 1 ${n(R)} 0L${n(W - R)} 0A${n(R)} ${n(R)} 0 0 1 ${n(W)} ${n(R)}` +
    `L${n(W)} ${n(H - R)}A${n(R)} ${n(R)} 0 0 1 ${n(W - R)} ${n(H)}L${n(R)} ${n(H)}A${n(R)} ${n(R)} 0 0 1 0 ${n(H - R)}Z`
  );
}

export default function MeniscusTabBar({
  items,
  value,
  defaultValue = 0,
  onChange,
  theme = "light",
  stiffness = 140,
  liquid = 1,
  height = 78,
  ariaLabel,
  className = "",
}: MeniscusTabBarProps) {
  const pal = PALETTE[theme];
  const uid = useId().replace(/:/g, "");
  const [inner, setInner] = useState(defaultValue);
  const none = value !== undefined && value < 0;
  const current = none ? -1 : clamp(value ?? inner, 0, items.length - 1);
  const [ready, setReady] = useState(false);
  const [dragging, setDragging] = useState(false);

  const dockRef = useRef<HTMLDivElement>(null);
  const pathRef = useRef<SVGPathElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const beadRef = useRef<HTMLSpanElement>(null);
  const tabRefs = useRef<(HTMLElement | null)[]>([]);

  // Mutable animation state lives in refs: the spring runs outside React.
  const geo = useRef<Geo>({ W: 0, H: 0, R: 17, D: 56, RB: 34, S: 12, slots: [], span: 80 });
  const sim = useRef({ x: 0, v: 0, target: 0, dragging: false, raf: 0, last: 0 });
  const drag = useRef({ pid: -1, startX: 0, suppress: false });
  const opts = useRef({ stiffness, liquid });
  const noneRef = useRef(none);
  useLayoutEffect(() => {
    opts.current = { stiffness, liquid };
  }, [stiffness, liquid]);

  const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const paint = useCallback(() => {
    const g = geo.current;
    const s = sim.current;
    const path = pathRef.current;
    const bead = beadRef.current;
    const dock = dockRef.current;
    if (!path || !bead || !dock || !g.slots.length) return;

    // No tab owns this page, and nothing is being dragged: a flat surface and resting icons.
    if (noneRef.current && !s.dragging) {
      path.setAttribute("d", flatPath(g));
      tabRefs.current.forEach((t) => t?.style.setProperty("--mn-t", "0"));
      return;
    }

    // q = signed speed, from -1 to 1. The trailing shoulder draws out long, the
    // leading one tightens, so the socket smears behind the weight in it.
    const q = clamp(s.v / 1100, -1, 1) * (s.dragging ? 0.5 : 1) * opts.current.liquid;
    const mag = Math.abs(q);
    const sL = clamp(g.S * (1 + 0.06 * mag + 0.4 * q), g.S * 0.55, g.S * 2.1);
    const sR = clamp(g.S * (1 + 0.06 * mag - 0.4 * q), g.S * 0.55, g.S * 2.1);
    path.setAttribute("d", socketPath(g, s.x, g.RB, sL, sR));

    // Volume preserving squash along the travel.
    const sx = 1 + 0.06 * Math.min(mag, 1);
    bead.style.transform = `translate3d(${s.x.toFixed(2)}px,0,0) scale(${sx.toFixed(3)},${(1 / sx).toFixed(3)})`;

    // Icons rise into the bead as it passes over them.
    g.slots.forEach((slot, i) => {
      const dx = Math.abs(s.x - slot);
      tabRefs.current[i]?.style.setProperty("--mn-t", smooth(clamp(1 - dx / (g.span * 0.55), 0, 1)).toFixed(3));
    });
  }, []);

  const loopRef = useRef<FrameRequestCallback>(() => {});
  const loop = useCallback(
    (now: number) => {
      const s = sim.current;
      s.raf = 0;
      const dt = Math.min((now - s.last) / 1000, 1 / 30);
      s.last = now;
      // Critically damped (zeta = 1): it arrives without overshoot or wobble.
      const K = s.dragging ? 900 : opts.current.stiffness;
      const C = 2 * Math.sqrt(K);
      let step = dt;
      while (step > 0) {
        const h = Math.min(step, 1 / 240);
        s.v += (-K * (s.x - s.target) - C * s.v) * h;
        s.x += s.v * h;
        step -= h;
      }
      if (Math.abs(s.x - s.target) > 0.05 || Math.abs(s.v) > 0.6 || s.dragging) {
        paint();
        s.raf = requestAnimationFrame(loopRef.current);
      } else {
        s.x = s.target;
        s.v = 0;
        paint();
      }
    },
    [paint],
  );

  useLayoutEffect(() => {
    loopRef.current = loop;
  }, [loop]);

  const run = useCallback(() => {
    const s = sim.current;
    if (s.raf) return;
    s.last = performance.now();
    s.raf = requestAnimationFrame(loop);
  }, [loop]);

  const jumpTo = useCallback(
    (to: number, animate: boolean) => {
      const s = sim.current;
      s.target = to;
      if (!animate || (reduced() && !s.dragging)) {
        s.x = to;
        s.v = 0;
        paint();
        return;
      }
      run();
    },
    [paint, run],
  );

  // Every dimension is derived from the measured bar.
  const measure = useCallback(() => {
    const dock = dockRef.current;
    if (!dock) return false;
    const r = dock.getBoundingClientRect();
    const W = Math.round(r.width);
    const H = Math.round(r.height);
    if (W < 40 || H < 30) return false;
    const g = geo.current;
    g.slots = tabRefs.current.map((t) => {
      if (!t) return 0;
      const b = t.getBoundingClientRect();
      return b.left - r.left + b.width / 2;
    });
    g.span = g.slots.length > 1 ? at(g.slots, 1) - at(g.slots, 0) : W;
    g.W = W;
    g.H = H;
    g.R = clamp(H * 0.2, 13, 20);
    let D = Math.min(H * 0.68, g.span * 0.78);
    const room = at(g.slots, 0) - g.R - 6;
    for (let i = 0; i < 3; i++) {
      const hw = reach(D * 0.22, D / 2 + 6, 0);
      if (hw <= room) break;
      D *= room / hw;
    }
    g.D = Math.max(Math.round(D), 30);
    g.S = g.D * 0.22;
    g.RB = g.D / 2 + 6;
    svgRef.current?.setAttribute("viewBox", `0 0 ${W} ${H}`);
    dock.style.setProperty("--mn-bead", `${g.D}px`);
    dock.style.setProperty("--mn-rise", `${(H / 2).toFixed(1)}px`);
    dock.style.setProperty("--mn-r", `${g.R.toFixed(1)}px`);
    return true;
  }, []);

  const currentRef = useRef(current);
  useLayoutEffect(() => {
    currentRef.current = current;
    noneRef.current = none;
  }, [current, none]);

  useLayoutEffect(() => {
    const dock = dockRef.current;
    if (!dock) return;
    const sims = sim.current;
    const layout = () => {
      if (!measure()) return;
      if (sims.raf) cancelAnimationFrame(sims.raf);
      sims.raf = 0;
      sims.x = sims.target = at(geo.current.slots, Math.max(currentRef.current, 0));
      sims.v = 0;
      paint();
      setReady(true);
    };
    layout();
    const ro = new ResizeObserver(layout);
    ro.observe(dock);
    return () => {
      ro.disconnect();
      cancelAnimationFrame(sims.raf);
      sims.raf = 0;
    };
  }, [measure, paint, items.length]);

  // Follow the selected index (internal or controlled) with the spring.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (current < 0) {
      paint();
      return;
    }
    const slot = at(geo.current.slots, current);
    if (slot !== undefined) jumpTo(slot, true);
  }, [current, jumpTo, paint]);

  const select = (i: number, focus = false) => {
    const n = (i + items.length) % items.length;
    if (value === undefined) setInner(n);
    onChange?.(n);
    noneRef.current = false;
    jumpTo(at(geo.current.slots, n), true);
    if (focus) tabRefs.current[n]?.focus();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const step = ({ ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>)[e.key];
    let next: number | null = null;
    const from = current < 0 ? 0 : current;
    if (step) next = current < 0 ? (step > 0 ? 0 : items.length - 1) : from + step;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = items.length - 1;
    if (next === null) return;
    e.preventDefault();
    select(next, true);
  };

  // Drag the bead: the surface follows the finger and snaps on release.
  const onPointerDown = (e: ReactPointerEvent) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    drag.current = { pid: e.pointerId, startX: e.clientX, suppress: false };
  };
  const onPointerMove = (e: ReactPointerEvent) => {
    const d = drag.current;
    const s = sim.current;
    const dock = dockRef.current;
    if (e.pointerId !== d.pid || !dock) return;
    if (!s.dragging && Math.abs(e.clientX - d.startX) < 7) return;
    if (!s.dragging) {
      s.dragging = true;
      d.suppress = true;
      dock.dataset.dragging = "";
      dock.setPointerCapture(d.pid);
      setDragging(true);
      // From a page with no tab, the bead appears under the finger.
      if (noneRef.current) s.x = clamp(e.clientX - dock.getBoundingClientRect().left, at(geo.current.slots, 0), at(geo.current.slots, geo.current.slots.length - 1));
    }
    e.preventDefault();
    const g = geo.current;
    s.target = clamp(e.clientX - dock.getBoundingClientRect().left, at(g.slots, 0), at(g.slots, g.slots.length - 1));
    run();
  };
  const release = (e: ReactPointerEvent) => {
    const d = drag.current;
    const s = sim.current;
    if (e.pointerId !== d.pid) return;
    d.pid = -1;
    if (!s.dragging) return;
    s.dragging = false;
    delete dockRef.current?.dataset.dragging;
    setDragging(false);
    let near = 0;
    let nd = Infinity;
    geo.current.slots.forEach((slot, i) => {
      const dist = Math.abs(s.target - slot);
      if (dist < nd) {
        nd = dist;
        near = i;
      }
    });
    select(near);
    setTimeout(() => {
      drag.current.suppress = false;
    }, 0);
  };

  const showBead = ready && (!none || dragging);

  return (
    <div
      ref={dockRef}
      className={`mn-dock relative w-full max-w-[460px] select-none ${className}`}
      style={{ height, touchAction: "pan-y", WebkitTapHighlightColor: "transparent" }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={release}
      onPointerCancel={release}
    >
      {/* Ground shadow, kept under the bar's lower half so the socket never shows it */}
      <span
        aria-hidden
        className="absolute rounded-full"
        style={{
          inset: "46% 7% 6% 7%",
          background: pal.plateLo,
          boxShadow: `0 10px 22px -8px ${pal.cast}, 0 32px 56px -20px ${pal.cast}`,
        }}
      />

      <svg
        ref={svgRef}
        aria-hidden
        focusable="false"
        preserveAspectRatio="none"
        className="absolute inset-0 h-full w-full overflow-visible"
        style={{ filter: `drop-shadow(0 6px 14px ${pal.shadow})` }}
      >
        <defs>
          <linearGradient id={`mn-plate-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" style={{ stopColor: pal.plateHi }} />
            <stop offset="1" style={{ stopColor: pal.plateLo }} />
          </linearGradient>
          <linearGradient id={`mn-rim-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" style={{ stopColor: pal.rim, stopOpacity: pal.rimHi }} />
            <stop offset="1" style={{ stopColor: pal.rim, stopOpacity: pal.rimLo }} />
          </linearGradient>
        </defs>
        <path ref={pathRef} fill={`url(#mn-plate-${uid})`} stroke={`url(#mn-rim-${uid})`} strokeWidth={1} />
      </svg>

      <span
        ref={beadRef}
        aria-hidden
        className="mn-bead pointer-events-none absolute left-0 top-0 rounded-full"
        style={{
          width: "var(--mn-bead)",
          height: "var(--mn-bead)",
          margin: "calc(var(--mn-bead) / -2) 0 0 calc(var(--mn-bead) / -2)",
          opacity: showBead ? 1 : 0,
          transition: "opacity .3s ease",
          willChange: "transform",
        }}
      />

      <div
        role={items[0]?.href ? undefined : "tablist"}
        aria-label={items[0]?.href ? undefined : ariaLabel}
        onKeyDown={onKeyDown}
        className="absolute inset-0 flex"
        style={{ paddingInline: "clamp(26px, 10.5%, 54px)" }}
      >
        {items.map((it, i) => {
          const selected = i === current;
          const tabIndex = selected || (current < 0 && i === 0) ? 0 : -1;
          const className =
            "mn-tab relative block h-full flex-1 cursor-pointer rounded-[14px] border-0 bg-transparent p-0 outline-none focus-visible:ring-2 focus-visible:ring-inset";
          const style = { ["--tw-ring-color" as string]: it.accent };
          const ref = (el: HTMLElement | null) => {
            tabRefs.current[i] = el;
          };
          const body = (
            <>
              <svg
                aria-hidden
                viewBox="0 0 24 24"
                className="mn-icon absolute left-1/2 top-1/2 h-6 w-6"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.8}
                strokeLinecap="round"
                strokeLinejoin="round"
                style={{ color: `color-mix(in srgb, ${pal.iconOff} calc((1 - var(--mn-t)) * 100%), ${pal.iconOn})` }}
              >
                {it.icon}
              </svg>
              <span
                className="mn-label pointer-events-none absolute inset-x-0 bottom-[14%] whitespace-nowrap pl-[.06em] text-center text-[11px] font-semibold tracking-[.06em]"
                style={{ color: theme === "dark" ? it.accent : pal.iconOn }}
              >
                {it.label}
              </span>
            </>
          );
          if (it.href) {
            return (
              <Link
                key={it.label}
                ref={ref}
                href={it.href}
                aria-current={selected ? "page" : undefined}
                data-selected={selected ? "true" : undefined}
                tabIndex={tabIndex}
                onClick={(e: ReactMouseEvent) => {
                  // A drag that ends on a tab is not a tap: the release already picked the page.
                  if (drag.current.suppress) {
                    e.preventDefault();
                    return;
                  }
                  noneRef.current = false;
                  jumpTo(at(geo.current.slots, i), true);
                }}
                className={className}
                style={style}
              >
                {body}
              </Link>
            );
          }
          return (
            <button
              key={it.label}
              ref={ref}
              type="button"
              role="tab"
              aria-selected={selected}
              data-selected={selected ? "true" : undefined}
              tabIndex={tabIndex}
              onClick={() => {
                if (!drag.current.suppress) select(i);
              }}
              className={className}
              style={style}
            >
              {body}
            </button>
          );
        })}
      </div>
    </div>
  );
}
