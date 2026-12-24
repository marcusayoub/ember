"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { copy } from "@/copy";
import { Button, cx } from "@/components/ui";
import { tutorialMotion } from "@/components/ui/motion";
import { EmberSays } from "./EmberSays";
import { CARD_KEYS, OFF_STAGE, labelId, type CardKey, type CardPos, type Scene, type StageLabel } from "./scenes";

const EMPTY: Scene = { line: "", cards: {}, labels: [] };
const MOTION_QUERY = "(prefers-reduced-motion: reduce)";
const reducedNow = () => window.matchMedia(MOTION_QUERY).matches;
function subscribeMotion(fn: () => void) {
  const m = window.matchMedia(MOTION_QUERY);
  m.addEventListener("change", fn);
  return () => m.removeEventListener("change", fn);
}

/** Labels drawn above the cards; the rest sit behind them. */
const ON_TOP = new Set(["now", "bar", "pill"]);

/**
 * The tutorial player, ported from the user's example. Each step Ember says a line while the cards glide into place;
 * steps advance every 5.2 seconds until the last, where Ember celebrates. The stage is hidden from screen readers:
 * they hear Ember's line and a plain list of what is on screen instead. Reduce Motion stops the auto advance, and
 * cards jump straight to their places.
 */
export function FormatTutorial({
  name,
  scenes: example,
  titles: exampleTitles,
  mine,
}: {
  name: string;
  scenes: Scene[];
  titles: Record<string, string>;
  /** The same scenes with the user's own tasks, for "See it with my tasks". Nothing is saved. */
  mine?: { scenes: Scene[]; titles: Record<string, string> };
}) {
  const [personal, setPersonal] = useState(false);
  const scenes = personal && mine ? mine.scenes : example;
  const titles = personal && mine ? mine.titles : exampleTitles;
  const hasMine = Boolean(mine && Object.keys(mine.titles).length > 0);
  const [step, setStep] = useState(0);
  // Plays on its own unless the system asks for less motion; a tap on Pause or Play then decides.
  const reduced = useSyncExternalStore(subscribeMotion, reducedNow, () => true);
  const [chosen, setChosen] = useState<boolean | null>(null);
  const playing = chosen ?? !reduced;
  const [plays, setPlays] = useState(0);
  const [width, setWidth] = useState(0);
  const stage = useRef<HTMLDivElement>(null);
  const cards = useRef<Partial<Record<CardKey, HTMLDivElement | null>>>({});
  const last = scenes.length - 1;
  const end = step === last;
  const scene = scenes[step] ?? EMPTY;

  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Only counts down while it can be seen: off screen or in a background tab the step waits.
  const [seen, setSeen] = useState(true);
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    let onScreen = true;
    const update = () => setSeen(onScreen && document.visibilityState === "visible");
    const io = new IntersectionObserver(([entry]) => {
      onScreen = entry?.isIntersecting ?? true;
      update();
    });
    io.observe(el);
    document.addEventListener("visibilitychange", update);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, []);

  useEffect(() => {
    if (!playing || end || !seen) return;
    const t = window.setTimeout(() => {
      setStep((s) => Math.min(s + 1, last));
      setPlays((p) => p + 1);
    }, tutorialMotion.step);
    return () => window.clearTimeout(t);
  }, [playing, end, seen, last, step, plays]);

  const go = (s: number) => {
    setStep(s);
    setPlays((p) => p + 1);
  };
  const next = () => go((step + 1) % scenes.length);
  const switchTo = (p: boolean) => {
    setPersonal(p);
    setChosen(null);
    go(0);
  };
  const togglePlay = () => {
    const now = !playing;
    setChosen(now);
    if (now && !end) go(step + 1);
  };

  // The task Ember talks about: the first glowing or ticked card.
  const target = useCallback(() => {
    for (const k of CARD_KEYS) {
      const c = scene.cards[k]?.c ?? [];
      if (c.includes("gone")) continue;
      if (c.includes("hot") || c.includes("done")) return cards.current[k] ?? null;
    }
    return null;
  }, [scene]);

  const label = (l: StageLabel) => (
    <div key={labelId(l)} className="fmt-label-pos" style={{ transform: `translate3d(${l.x * width}px, ${l.y}px, 0)`, width: l.w * width, height: l.h }}>
      <div className={cx("fmt-label", `fmt-${l.kind}`)}>
        {l.kind === "res" ? (
          <>
            <b>{l.head}</b>
            <span>{l.text}</span>
          </>
        ) : (
          l.text
        )}
      </div>
    </div>
  );

  return (
    <section aria-label={copy.formats.tutorialLabel(name)} className="overflow-hidden rounded-3xl border border-line bg-[#0e1214]">
      {personal && (
        <p className="mx-3 mt-3 rounded-pill border border-accent px-3 py-1.5 text-center text-small text-[#ff9a5c]" role="status">
          {copy.formats.previewOnly}
        </p>
      )}
      <div ref={stage} className="fmt-stage m-3" aria-hidden="true">
        {width > 0 && (
          <>
            {scene.labels.filter((l) => !ON_TOP.has(l.kind)).map(label)}
            {CARD_KEYS.filter((k) => titles[k]).map((k, n) => {
              const p: CardPos = scene.cards[k] ?? OFF_STAGE;
              return (
                <div
                  key={k}
                  ref={(el) => {
                    cards.current[k] = el;
                  }}
                  className={cx("fmt-card", ...(p.c ?? []).map((c) => `fmt-${c}`))}
                  style={{ transform: `translate3d(${p.x * width}px, ${p.y}px, 0)`, width: p.w * width, height: p.h, transitionDelay: `${n * tutorialMotion.stagger}ms` }}
                >
                  <i className="fmt-tick" />
                  <span>{titles[k]}</span>
                </div>
              );
            })}
            {scene.labels.filter((l) => ON_TOP.has(l.kind)).map(label)}
          </>
        )}
      </div>

      <ul className="sr-only" aria-label={copy.formats.shows}>
        {describe(scene, titles).map((d, i) => (
          <li key={i}>{d}</li>
        ))}
      </ul>

      <div className="border-t border-line/40 pb-3 pl-1.5 pr-3.5 pt-1">
        <EmberSays line={scene.line} playKey={`${step}-${plays}`} final={end} target={target} size={150} />
      </div>

      <div className="flex items-center gap-1.5 px-3.5 pb-3">
        <div className="flex flex-1 gap-1.5" aria-hidden="true">
          {scenes.map((_, i) => (
            <span key={i} className={cx("h-[5px] flex-1 rounded-[5px]", i <= step ? "bg-accent" : "bg-surface")} />
          ))}
        </div>
        <span className="sr-only">{copy.formats.stepOf(step + 1, scenes.length)}</span>
        {!end && (
          <Button variant="secondary" onClick={togglePlay}>
            {playing ? copy.formats.pause : copy.formats.play}
          </Button>
        )}
        <Button variant="secondary" onClick={next}>
          {end ? copy.formats.replay : copy.formats.next}
        </Button>
      </div>
      {mine && (end || personal) && (
        <div className="flex flex-col gap-2 px-3.5 pb-3.5">
          {personal ? (
            <Button variant="secondary" onClick={() => switchTo(false)}>
              {copy.formats.backToExample}
            </Button>
          ) : hasMine ? (
            <Button variant="primary" onClick={() => switchTo(true)}>
              {copy.formats.seeMine}
            </Button>
          ) : (
            <p className="prewrap text-small text-muted">{copy.formats.seeMineNone}</p>
          )}
        </div>
      )}
    </section>
  );
}

/** What is on screen, top to bottom, for screen readers. */
function describe(scene: Scene, titles: Record<string, string>): string[] {
  const items: { y: number; x: number; text: string }[] = [];
  for (const l of scene.labels) {
    const text = [l.head, l.text].filter(Boolean).join(", ");
    if (text) items.push({ y: l.y, x: l.x, text });
  }
  for (const k of CARD_KEYS) {
    const p = scene.cards[k];
    const title = titles[k];
    if (!p || !title || p.c?.includes("gone")) continue;
    const state = (p.c ?? []).map((c) => copy.formats.cardState[c]).filter(Boolean);
    items.push({ y: p.y, x: p.x, text: [title, ...state].join(", ") });
  }
  return items.sort((a, b) => a.y - b.y || a.x - b.x).map((i) => i.text);
}
