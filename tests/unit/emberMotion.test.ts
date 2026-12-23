import { describe, expect, it } from "vitest";
import {
  ashFaceMask,
  ashRate,
  blinkOpen,
  bodyOpacities,
  breath,
  fireAmount,
  glowLook,
  hopShape,
  hotWoodOpacity,
  mouthShape,
  shownHeat,
  sparkRate,
} from "@/components/ember/emberMotion";

// Expected values are worked out by hand from the formulas in the user's ember-campfire.html.
describe("Ember's motion maths, as in ember-campfire.html", () => {
  it("crossfades the body drawings at 14/34, 48/30 and 78/18", () => {
    expect(bodyOpacities(0)).toEqual([1, 0, 0, 0]);
    expect(bodyOpacities(31)).toEqual([1, 0.5, 0, 0]);
    expect(bodyOpacities(63)).toEqual([1, 1, 0.5, 0]);
    expect(bodyOpacities(87)).toEqual([1, 1, 1, 0.5]);
    expect(bodyOpacities(112)).toEqual([1, 1, 1, 1]);
  });

  it("adds the lava pulse and the flare to the shown heat, capped at 112", () => {
    expect(shownHeat(50, 1, 0)).toBeCloseTo(57.5);
    expect(shownHeat(100, 1, 1)).toBe(112);
    expect(shownHeat(0, -1, 0)).toBe(0);
  });

  it("brightens the glow and the hot logs with the heat", () => {
    expect(glowLook(0, 0, 0)).toEqual({ opacity: 0.16, scale: 0.92 });
    expect(glowLook(100, 0, 0).opacity).toBeCloseTo(0.76);
    expect(glowLook(100, 0, 0).scale).toBeCloseTo(1.04);
    expect(hotWoodOpacity(0, 0, 0)).toBeCloseTo(0.12);
    expect(hotWoodOpacity(100, 0, 0)).toBeCloseTo(0.97);
    expect(hotWoodOpacity(50, 0, 0)).toBeLessThan(hotWoodOpacity(80, 0, 0));
  });

  it("lights the fire from heat 97 when the target is 100, and lets it die away otherwise", () => {
    expect(fireAmount(100, 96, 0, 0.016)).toBe(0);
    expect(fireAmount(100, 98.25, 0, 0.016)).toBeCloseTo(0.5);
    expect(fireAmount(100, 100, 0, 0.016)).toBe(1);
    expect(fireAmount(80, 100, 1, 0.5)).toBeCloseTo(0.3);
    expect(fireAmount(80, 100, 0.1, 0.5)).toBe(0);
  });

  it("breathes slower and deeper when sleepy, and not at all when still", () => {
    const t = Math.PI / 2 / 1.1;
    expect(breath(t, 0, false).sy).toBeCloseTo(1.02);
    expect(breath(Math.PI / 2 / 1.9, 100, false).sy).toBeCloseTo(1.013);
    expect(breath(t, 0, true)).toEqual({ sx: 1, sy: 1, rot: 0, br: 0 });
  });

  it("hops: a squash, a jump of 8% and a wobbly landing over 0.9 s", () => {
    expect(hopShape(-1)).toEqual({ sx: 1, sy: 1, y: 0 });
    const squash = hopShape(0.12 - 1e-9);
    expect(squash.sy).toBeCloseTo(0.9);
    expect(squash.sx).toBeCloseTo(1.08);
    expect(hopShape(0.31).y).toBeCloseTo(-8);
    expect(hopShape(0.5).sy).toBeCloseTo(0.91);
    expect(hopShape(0.9)).toEqual({ sx: 1, sy: 1, y: 0 });
  });

  it("blinks: closes over 70 ms, stays shut 40 ms, opens over 90 ms", () => {
    expect(blinkOpen(0)).toBe(1);
    expect(blinkOpen(0.035)).toBeCloseTo(0.5);
    expect(blinkOpen(0.09)).toBe(0);
    expect(blinkOpen(0.155)).toBeCloseTo(0.5);
    expect(blinkOpen(0.25)).toBe(1);
  });

  it("smiles when warm, opens wide when excited or laughing, and moves when talking", () => {
    const base = { t: 0, heat: 60, joy: false, asleep: false, talk: false, still: true, br: 0 };
    expect(mouthShape(base)).toEqual({ filled: false, d: "M483 568Q521 610 559 568" });
    expect(mouthShape({ ...base, asleep: true }).d).toBe("M497 568Q521 582 545 568");
    expect(mouthShape({ ...base, heat: 100 }).filled).toBe(true);
    expect(mouthShape({ ...base, joy: true }).d).toBe("M481 566Q521 570 561 566Q553 629.4 521 629.4Q489 629.4 481 566Z");
    expect(mouthShape({ ...base, talk: true, t: 0 }).filled).toBe(true);
    expect(mouthShape({ ...base, talk: true, asleep: true }).filled).toBe(false);
  });

  it("keeps ash off the face", () => {
    expect(ashFaceMask(521, 540)).toBe(0);
    expect(ashFaceMask(521, 1000)).toBe(1);
  });

  it("makes more sparks and ash with more heat, and much more ash on fire", () => {
    expect(sparkRate(0)).toBeCloseTo(0.4);
    expect(sparkRate(100)).toBeCloseTo(9.4);
    expect(ashRate(0, 0)).toBeCloseTo(0.8);
    expect(ashRate(100, 0)).toBeCloseTo(7.8);
    expect(ashRate(100, 1)).toBeCloseTo(16.8);
  });
});
