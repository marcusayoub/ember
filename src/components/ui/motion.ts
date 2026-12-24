/**
 * The one motion setup for the app. The same values are CSS variables in globals.css
 * (`--motion-*`, `--ease-*`, used through the `motion-*` utilities); a unit test keeps the two in step.
 * Under prefers-reduced-motion, CSS animations and transitions are cut to nothing in globals.css,
 * and script driven motion checks `reducedMotion()`.
 */
export const duration = {
  /** Presses, colour and opacity changes. */
  fast: 120,
  /** Most movement: panels, sections, toasts. */
  base: 220,
  /** Larger movement and the habit tick. */
  slow: 360,
  /** The all done moment. */
  celebrate: 900,
} as const;

export const easing = {
  /** Default for anything that moves on screen. */
  standard: "cubic-bezier(0.2, 0, 0, 1)",
  /** Things arriving: they start fast and settle. */
  out: "cubic-bezier(0.16, 1, 0.3, 1)",
} as const;

/**
 * The list format tutorials, timed as in the example the user made. Cards glide with a small overshoot; sparks fly in
 * a soft arc; each step lasts 5.2 seconds.
 */
export const tutorialMotion = {
  glide: 650,
  glideEasing: "cubic-bezier(0.2, 0.9, 0.25, 1.08)",
  /** Each card starts this long after the one before. */
  stagger: 35,
  spark: 650,
  sparkEasing: "cubic-bezier(0.42, 0, 0.58, 1)",
  step: 5200,
} as const;

/** True when the user asked the system for less motion. Safe on the server, where it is false. */
export function reducedMotion(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
