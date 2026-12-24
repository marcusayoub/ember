"use client";

import Image from "next/image";
import { useEffect, useImperativeHandle, useLayoutEffect, useRef } from "react";
import { cx } from "@/components/ui";
import { clampHeat, EMBER_STATES, emberState } from "@/domain/ember";
import { subscribeEmberReactions } from "@/components/agent/emberChatStore";
import { EmberEngine, type EmberReaction, type EmberVariant } from "./emberEngine";

export type { EmberVariant } from "./emberEngine";

/** What a tutorial can ask of Ember directly, without re-rendering it: look somewhere, talk, hop or celebrate. */
export interface EmberControl {
  /** Look towards a direction, x and y from -1 to 1; null lets Ember look around on its own again. */
  gazeAt(dir: [number, number] | null): void;
  talk(on: boolean): void;
  react(kind: EmberReaction): void;
  /** The body's box on screen, for aiming sparks from Ember. */
  box(): DOMRect | null;
}

const REDUCED = "(prefers-reduced-motion: reduce)";

/**
 * Ember, the app's character, ported from the user's ember-campfire.html. Layers, back to front: glow, back flames,
 * back logs, Ember (the body drawings with the face drawn on top so it can move), front flames, front logs, sparks,
 * ash. emberEngine.ts moves them all.
 *
 * - campfire: everything, for the Ember page. The logs and flames reach past the body's box, so a wrapper reserves
 *   room for the whole pile.
 * - button: glow, flames and Ember, for the round button and the chat header. No logs, sparks or ash.
 * - still: glow and Ember drawn once, never moving, for small rows of Embers.
 *
 * `size` is the body's square box, in px or any CSS length (then pass `sizes` for picking image sizes). `onFire`
 * shows heat 100: the blazing body, the excited face and the fire. `live` plays the app's reactions (a habit ticked,
 * all done). It runs only while on screen, the tab is visible and `paused` is false. Reduce Motion holds it still.
 */
export function Ember({
  heat,
  onFire = false,
  talking = false,
  variant = "still",
  size,
  sizes,
  paused = false,
  live = false,
  onTap,
  tapLabel,
  className,
  ref,
  control,
}: {
  heat: number;
  onFire?: boolean;
  talking?: boolean;
  variant?: EmberVariant;
  size: number | string;
  sizes?: string;
  paused?: boolean;
  live?: boolean;
  /** Campfire only: Ember becomes a button that plays the tap reaction and calls this. */
  onTap?: () => void;
  tapLabel?: string;
  className?: string;
  ref?: React.Ref<HTMLElement>;
  /** For tutorials: lets the caller steer Ember's eyes, mouth and reactions. */
  control?: React.Ref<EmberControl>;
}) {
  const rootRef = useRef<HTMLElement | null>(null);
  const glowRef = useRef<HTMLSpanElement>(null);
  const bodyRef = useRef<HTMLSpanElement>(null);
  const faceRef = useRef<SVGGElement>(null);
  const eyeL = useRef<SVGGElement>(null);
  const eyeR = useRef<SVGGElement>(null);
  const lidsRef = useRef<SVGPathElement>(null);
  const mouthRef = useRef<SVGPathElement>(null);
  const fireBack = useRef<HTMLCanvasElement>(null);
  const fireFront = useRef<HTMLCanvasElement>(null);
  const sparks = useRef<HTMLCanvasElement>(null);
  const ash = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<EmberEngine | null>(null);
  const pausedRef = useRef(paused);
  const updateRef = useRef<() => void>(() => {});
  const target = onFire ? 100 : clampHeat(heat);
  const campfire = variant === "campfire";
  const fire = variant !== "still";

  const setRoot = (el: HTMLElement | null) => {
    rootRef.current = el;
    if (typeof ref === "function") ref(el);
    else if (ref) (ref as React.RefObject<HTMLElement | null>).current = el;
  };

  // Build the engine before the first paint, so the first frame is already Ember's look.
  useLayoutEffect(() => {
    const root = rootRef.current!;
    const engine = new EmberEngine(
      {
        root,
        glow: glowRef.current!,
        body: bodyRef.current!,
        imgs: Array.from(bodyRef.current!.querySelectorAll<HTMLElement>("img")),
        face: faceRef.current!,
        eyes: [eyeL.current!, eyeR.current!],
        lids: lidsRef.current!,
        mouth: mouthRef.current!,
        fireBack: fireBack.current,
        fireFront: fireFront.current,
        hots: Array.from(root.querySelectorAll<HTMLElement>(".ember-hot")),
        sparks: sparks.current,
        ash: ash.current,
      },
      variant,
      target,
    );
    engineRef.current = engine;
    const media = window.matchMedia(REDUCED);
    engine.setReduced(media.matches);
    engine.resize(root.getBoundingClientRect().width);

    let onScreen = true;
    const update = () => engine.setActive(onScreen && document.visibilityState === "visible" && !pausedRef.current);
    const io = new IntersectionObserver(([entry]) => {
      onScreen = entry?.isIntersecting ?? true;
      update();
    });
    io.observe(root);
    const ro = new ResizeObserver(() => engine.resize(root.getBoundingClientRect().width));
    ro.observe(root);
    const onMotion = () => engine.setReduced(media.matches);
    media.addEventListener("change", onMotion);
    document.addEventListener("visibilitychange", update);
    update();
    updateRef.current = update;
    return () => {
      io.disconnect();
      ro.disconnect();
      media.removeEventListener("change", onMotion);
      document.removeEventListener("visibilitychange", update);
      engine.destroy();
      engineRef.current = null;
    };
    // The engine lives as long as this Ember; its inputs arrive through the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useImperativeHandle(
    control,
    () => ({
      gazeAt: (dir) => engineRef.current?.gazeAt(dir),
      talk: (on) => engineRef.current?.setTalking(on),
      react: (kind) => engineRef.current?.react(kind),
      box: () => bodyRef.current?.getBoundingClientRect() ?? null,
    }),
    [],
  );
  useEffect(() => engineRef.current?.setTarget(target), [target]);
  useEffect(() => engineRef.current?.setTalking(talking), [talking]);
  useEffect(() => {
    pausedRef.current = paused;
    updateRef.current();
  }, [paused]);
  useEffect(() => (live ? subscribeEmberReactions((kind) => engineRef.current?.react(kind)) : undefined), [live]);

  const bodySizes = sizes ?? (typeof size === "number" ? `${size}px` : "100vw");
  const woodSizes = typeof size === "number" ? `${Math.ceil(size * 1.57)}px` : "100vw";
  const wood = (which: "back" | "front") => (
    <span className="ember-wood" aria-hidden="true">
      <Image src={`/images/ember-wood-${which}-cold.webp`} alt="" width={1604} height={580} sizes={woodSizes} loading="eager" draggable={false} />
      <Image src={`/images/ember-wood-${which}-hot.webp`} alt="" width={1604} height={580} sizes={woodSizes} loading="eager" draggable={false} className="ember-hot" />
    </span>
  );

  const layers = (
    <>
      <span ref={glowRef} className="ember-glow" aria-hidden="true" />
      {fire && <canvas ref={fireBack} className="ember-fire" width={768} height={768} aria-hidden="true" />}
      {campfire && wood("back")}
      <span ref={bodyRef} className="ember-body" aria-hidden="true">
        {EMBER_STATES.map((s) => (
          <Image key={s} src={`/images/ember-body-${s}.webp`} alt="" width={1024} height={1024} sizes={bodySizes} loading="eager" draggable={false} />
        ))}
        <svg viewBox="0 0 1024 1024" aria-hidden="true">
          <g ref={faceRef}>
            <g ref={eyeL}>
              <ellipse rx={33} ry={39} />
              <circle cx={11} cy={-16} r={11} fill="#fff" />
            </g>
            <g ref={eyeR}>
              <ellipse rx={33} ry={39} />
              <circle cx={11} cy={-16} r={11} fill="#fff" />
            </g>
            <path ref={lidsRef} fill="none" strokeWidth={15} strokeLinecap="round" />
            <path ref={mouthRef} strokeWidth={15} strokeLinecap="round" strokeLinejoin="round" />
          </g>
        </svg>
      </span>
      {fire && <canvas ref={fireFront} className="ember-fire" width={768} height={768} aria-hidden="true" />}
      {campfire && wood("front")}
      {campfire && <canvas ref={sparks} className="ember-sparks" width={1024} height={1024} aria-hidden="true" />}
      {campfire && <canvas ref={ash} className="ember-fire" width={768} height={768} aria-hidden="true" />}
    </>
  );

  const shared = {
    "data-variant": variant,
    "data-state": emberState(heat),
    "data-fire": String(onFire),
    "data-talking": String(talking),
    style: { width: size, height: size },
  };

  const root =
    campfire && onTap ? (
      <button
        ref={setRoot}
        type="button"
        aria-label={tapLabel}
        onClick={() => {
          engineRef.current?.react("tap");
          onTap();
        }}
        className={cx("ember ember-tap", !campfire && className)}
        {...shared}
      >
        {layers}
      </button>
    ) : (
      <span ref={setRoot} aria-hidden="true" className={cx("ember", !campfire && className)} {...shared}>
        {layers}
      </span>
    );

  if (!campfire) return root;
  // Room for the whole pile around the body's box: flames 25% above, logs 28.3% to each side and 28.9% below.
  const w = typeof size === "number" ? `${size}px` : size;
  return (
    <span className={cx("ember-campfire", className)} style={{ padding: `calc(${w} * 0.25) calc(${w} * 0.2832) calc(${w} * 0.29)` }}>
      {root}
    </span>
  );
}
