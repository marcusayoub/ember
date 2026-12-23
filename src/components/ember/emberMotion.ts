/**
 * The pure maths behind Ember's movement, taken line for line from the user's ember-campfire.html example so it can
 * be tested. Coordinates are "Ember units": the body's 1024 px square, origin top left. emberEngine.ts does the drawing.
 */

export const cl = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const sm = (t: number) => ((t = cl(t)), t * t * (3 - 2 * t));

/** The lava pulse: three sines that make the heat shimmer. Zero when still. */
export function lavaNoise(t: number): number {
  return Math.sin(t * 2.1) * 0.5 + Math.sin(t * 3.7 + 1) * 0.3 + Math.sin(t * 7.9 + 2) * 0.2;
}

/** The heat the drawings show this frame: the real heat plus the pulse and any flare. */
export function shownHeat(heat: number, n: number, flare: number): number {
  const e = heat / 100;
  return cl(heat + n * (4 + e * 7) + flare * 28, 0, 112);
}

/** Opacity of each body drawing, sleepy at the bottom always fully shown, the warmer ones fading in over it. */
export function bodyOpacities(hh: number): [number, number, number, number] {
  return [1, cl((hh - 14) / 34), cl((hh - 48) / 30), cl((hh - 78) / 18)];
}

export function glowLook(heat: number, n: number, flare: number): { opacity: number; scale: number } {
  const e = heat / 100;
  return { opacity: cl(0.16 + e * 0.6 + n * 0.07 + flare * 0.35), scale: 0.92 + e * 0.12 + n * 0.02 + flare * 0.12 };
}

/** The hot logs: dull when cold, bright as the heat rises, flickering with the pulse. */
export function hotWoodOpacity(heat: number, n: number, flare: number): number {
  const e = heat / 100;
  return cl(0.12 + e * 0.85 + n * 0.1 * (0.4 + e) + flare * 0.3);
}

/** How much the fire shows: fades in from heat 97 when the target is 100, and dies away over about 0.7 s otherwise. */
export function fireAmount(target: number, heat: number, previous: number, dt: number): number {
  return target >= 100 ? sm((heat - 97) / 2.5) : Math.max(0, previous - dt * 1.4);
}

/** Breathing and sway, before any hop. `sl` is how sleepy Ember is, 1 below heat 24 and 0 above 36. */
export function breath(t: number, heat: number, still: boolean): { sx: number; sy: number; rot: number; br: number } {
  const sl = 1 - sm((heat - 24) / 12);
  const sp = mix(1.9, 1.1, sl);
  const br = still ? 0 : Math.sin(t * sp);
  const amp = mix(0.013, 0.02, sl);
  const rot = still ? 0 : Math.sin(t * 0.8) * mix(1.1, 0.5, sl) + (heat > 90 ? Math.sin(t * 5) * 0.7 : 0);
  return { sx: 1 - br * amp * 0.7, sy: 1 + br * amp, rot, br };
}

/** The hop, `q` seconds after it started: a squash, a jump of 8% and a wobbly landing, over 0.9 s. */
export function hopShape(q: number): { sx: number; sy: number; y: number } {
  if (q < 0 || q >= 0.9) return { sx: 1, sy: 1, y: 0 };
  if (q < 0.12) {
    const k = q / 0.12;
    return { sx: 1 + 0.08 * k, sy: 1 - 0.1 * k, y: 0 };
  }
  if (q < 0.5) {
    const k = (q - 0.12) / 0.38;
    const st = Math.abs(Math.cos(k * Math.PI));
    return { sx: 1 - 0.04 * st, sy: 1 + 0.06 * st, y: -Math.sin(k * Math.PI) * 8 };
  }
  const k = (q - 0.5) / 0.4;
  const w = Math.cos(k * 9) * Math.exp(-k * 4);
  return { sx: 1 + 0.07 * w, sy: 1 - 0.09 * w, y: 0 };
}

/** How open the eyes are `b` seconds into a blink: closing over 70 ms, shut 40 ms, opening over 90 ms. */
export function blinkOpen(b: number): number {
  if (b <= 0) return 1;
  return b < 0.07 ? 1 - b / 0.07 : b < 0.11 ? 0 : b < 0.2 ? (b - 0.11) / 0.09 : 1;
}

/** Face colour: a light glowing face on a dark coal, a dark face once Ember is warm. */
export const faceColour = (heat: number) => (heat < 36 ? "#FFA050" : "#140807");
export const eyeShine = (heat: number) => (heat < 36 ? "#4A1A08" : "#fff");

export const LIDS_JOY = "M399 526Q431 474 463 526M580 526Q612 474 644 526";
export const LIDS_ASLEEP = "M397 510Q431 542 465 510M578 510Q612 542 646 510";

/** The mouth: an open shape when excited, laughing or talking, a smile otherwise (smaller and breathing when asleep). */
export function mouthShape(o: { t: number; heat: number; joy: boolean; asleep: boolean; talk: boolean; still: boolean; br: number }): { filled: boolean; d: string } {
  const cx = 521;
  const cy = 574;
  let gape = o.joy ? 44 : sm((o.heat - 88) / 7) * (40 + (o.still ? 0 : Math.sin(o.t * 3) * 4));
  if (o.talk && !o.asleep) gape = 8 + Math.abs(Math.sin(o.t * 9) * Math.sin(o.t * 4.3 + 1)) * 44;
  if (gape > 5) {
    const w = o.joy || o.heat > 90 ? 40 : 30;
    const low = cy - 4 + gape * 1.35;
    return { filled: true, d: `M${cx - w} ${cy - 8}Q${cx} ${cy - 4} ${cx + w} ${cy - 8}Q${cx + w * 0.8} ${low} ${cx} ${low}Q${cx - w * 0.8} ${low} ${cx - w} ${cy - 8}Z` };
  }
  const w = o.asleep ? 24 : 38;
  const d = o.asleep ? 14 + (o.still ? 0 : o.br * 3) : 42;
  return { filled: false, d: `M${cx - w} ${cy - 6}Q${cx} ${cy - 6 + d} ${cx + w} ${cy - 6}` };
}

/** Ash fades out over Ember's face: 0 on the face, 1 well clear of it. */
export function ashFaceMask(x: number, y: number): number {
  return sm((Math.hypot((x - 521) / 200, (y - 540) / 140) - 0.85) / 0.4);
}

/** Chance per second of a new ambient spark, and of a new ash flake (more heat and fire, more of both). */
export const sparkRate = (heat: number) => 0.4 + (heat / 100) ** 2 * 9;
export const ashRate = (heat: number, fire: number) => 0.8 + (heat / 100) ** 2 * 7 + fire * 9;
