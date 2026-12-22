import { cx } from "@/components/ui";

export type MarcoMood = "idle" | "thinking" | "done";

/** One frond of a gill, drawn from its root at the origin. */
const FROND = "M0 -14 C -22 -21, -50 -15, -63 0 C -50 15, -22 21, 0 14 Z";
/** The three fronds on the left side; the right side is the same, mirrored. */
const GILLS = ["translate(86 102) rotate(55)", "translate(70 118) rotate(30)", "translate(66 140) rotate(5)"];
const MIRROR = "translate(290 0) scale(-1 1)";

/**
 * Marco the axolotl, drawn inline from the user's artwork in `public/marco-axolotl.svg` (the same shapes and colours)
 * so its gills can move on their own. Over the gills sits a faint turquoise layer that pulses with the glow around
 * the whole axolotl: one breath every 4.5 seconds at rest, quicker while Marco works or when a reply is ready
 * (`marco-idle`, `marco-thinking`, `marco-done` in globals.css). Ids carry a `marco-` prefix; there is one on a page.
 * Decoration only: the button's words name it.
 */
export function MarcoAxolotl({ mood, className }: { mood: MarcoMood; className?: string }) {
  return (
    <svg viewBox="0 0 290 240" width={39} height={32} aria-hidden="true" focusable="false" className={cx("marco-axolotl", `marco-${mood}`, className)}>
      <defs>
        <linearGradient id="marco-frond" x1="0" y1="0" x2="-58" y2="0" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#1E3E38" />
          <stop offset="0.45" stopColor="#44786A" />
          <stop offset="1" stopColor="#8CC2B1" />
        </linearGradient>
        <radialGradient id="marco-head" cx="0.42" cy="0.32" r="0.75">
          <stop offset="0" stopColor="#66A08E" />
          <stop offset="0.5" stopColor="#2A5D5A" />
          <stop offset="1" stopColor="#12292A" />
        </radialGradient>
        <radialGradient id="marco-foot" cx="0.5" cy="0.3" r="0.8">
          <stop offset="0" stopColor="#4C8A7B" />
          <stop offset="1" stopColor="#1C3335" />
        </radialGradient>
        <filter id="marco-soft" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="6" />
        </filter>
        <filter id="marco-softer" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="2.5" />
        </filter>
        <g id="marco-frond-shape">
          <path d="M0 -17 C -22 -26, -54 -19, -68 0 C -54 19, -22 26, 0 17 Z" fill="#8CC2B1" opacity="0.3" filter="url(#marco-softer)" />
          <path d={FROND} fill="#6FA898" opacity="0.25" />
          <path d="M0 -10 C -20 -15, -46 -11, -58 0 C -46 11, -20 15, 0 10 Z" fill="url(#marco-frond)" opacity="0.9" />
          <path d="M-4 0 C -20 -1, -38 -1, -50 0" stroke="#B5DDCF" strokeWidth="1.6" fill="none" strokeLinecap="round" opacity="0.6" />
        </g>
        <g id="marco-gills">
          {GILLS.map((t) => (
            <use key={t} href="#marco-frond-shape" transform={t} />
          ))}
        </g>
        {/* The pulse: each frond's outline in turquoise, softened, over the gill it lights. */}
        <g id="marco-gills-glow">
          {GILLS.map((t) => (
            <path key={t} d={FROND} transform={t} fill="#5FF2D6" filter="url(#marco-softer)" />
          ))}
        </g>
      </defs>

      <ellipse cx="145" cy="212" rx="62" ry="7" fill="#061413" opacity="0.28" filter="url(#marco-soft)" />

      <use href="#marco-gills" />
      <use href="#marco-gills" transform={MIRROR} />
      <g className="marco-gill-pulse">
        <use href="#marco-gills-glow" />
        <use href="#marco-gills-glow" transform={MIRROR} />
      </g>

      <ellipse cx="112" cy="194" rx="15" ry="10" fill="url(#marco-foot)" stroke="#6FA898" strokeWidth="2" strokeOpacity="0.6" />
      <ellipse cx="178" cy="194" rx="15" ry="10" fill="url(#marco-foot)" stroke="#6FA898" strokeWidth="2" strokeOpacity="0.6" />

      <ellipse cx="145" cy="138" rx="84" ry="58" fill="url(#marco-head)" fillOpacity="0.93" />
      <ellipse cx="145" cy="176" rx="56" ry="14" fill="#6FA898" opacity="0.22" filter="url(#marco-soft)" />
      <ellipse cx="145" cy="138" rx="84" ry="58" fill="none" stroke="#8CC2B1" strokeWidth="2.5" strokeOpacity="0.55" />

      <ellipse cx="118" cy="104" rx="36" ry="13" transform="rotate(-14 118 104)" fill="#FFFFFF" opacity="0.14" filter="url(#marco-softer)" />
      <ellipse cx="104" cy="101" rx="11" ry="5" transform="rotate(-14 104 101)" fill="#FFFFFF" opacity="0.4" />

      <ellipse cx="98" cy="152" rx="12" ry="6.5" fill="#8CC2B1" opacity="0.3" filter="url(#marco-softer)" />
      <ellipse cx="192" cy="152" rx="12" ry="6.5" fill="#8CC2B1" opacity="0.3" filter="url(#marco-softer)" />

      <g stroke="#D2F0E6" strokeWidth="4.5" strokeLinecap="round" fill="none">
        <path d="M98 130 q12 -14 24 0" />
        <path d="M168 130 q12 -14 24 0" />
        <path d="M122 156 q23 15 46 0" strokeWidth="3.5" />
      </g>
    </svg>
  );
}
