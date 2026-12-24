"use client";

import { useEffect, useRef } from "react";
import { cx } from "@/components/ui";
import { reducedMotion, tutorialMotion } from "@/components/ui/motion";
import { Ember, type EmberControl } from "@/components/ember/Ember";

/** Timing from the user's example: words start 0.35 s after a line begins, one every 0.125 s. */
export const WORD_START_MS = 350;
export const WORD_MS = 125;
/** Ember looks at the task it is talking about for the first 2 s of a line, and tosses a spark at it at 0.5 s. */
const LOOK_MS = 2000;
const SPARK_MS = 500;

/** The words of a line, with the line breaks between sentences kept. */
export function lineWords(line: string): string[][] {
  return line.split("\n").map((l) => l.split(" ").filter(Boolean));
}

/** How long Ember talks for a line, from the start of the line. */
export function talkMs(line: string): number {
  return WORD_START_MS + lineWords(line).flat().length * WORD_MS;
}

/**
 * Flies a spark from Ember to a task, as in the example: up and over in an arc, 0.65 s. Nothing under Reduce Motion.
 */
export function tossSpark(from: DOMRect, to: HTMLElement): void {
  if (reducedMotion()) return;
  const b = to.getBoundingClientRect();
  const x = from.left + from.width * 0.45;
  const y = from.top + from.height * 0.3;
  const X = b.left + 14;
  const Y = b.top + b.height / 2;
  const d = document.createElement("div");
  d.className = "ember-spark";
  d.setAttribute("aria-hidden", "true");
  document.body.append(d);
  d.animate(
    [
      { transform: `translate(${x}px, ${y}px) scale(0.4)`, opacity: 0 },
      { transform: `translate(${x + (X - x) * 0.4 + 70}px, ${y + (Y - y) * 0.6}px) scale(1.1)`, opacity: 1, offset: 0.5 },
      { transform: `translate(${X}px, ${Y}px) scale(0.5)`, opacity: 0.9 },
    ],
    { duration: tutorialMotion.spark, easing: tutorialMotion.sparkEasing },
  ).onfinish = () => d.remove();
}

/** The direction from Ember to an element, each part from -1 to 1. */
function directionTo(from: DOMRect, el: HTMLElement): [number, number] {
  const b = el.getBoundingClientRect();
  const dx = b.left + b.width / 2 - (from.left + from.width / 2);
  const dy = b.top + b.height / 2 - (from.top + from.height / 2);
  const len = Math.hypot(dx, dy) || 1;
  return [dx / len, dy / len];
}

/**
 * Ember, large on the left, saying a line in a speech bubble on the right. Each new `playKey` plays the line: the
 * bubble pops, Ember hops and looks at `target` (the task it is talking about) and tosses a spark at it, the words
 * appear one at a time while its mouth moves, then it looks back at you. With `final`, it celebrates as the line
 * ends. Screen readers hear the whole line once; Reduce Motion shows it all at once and keeps Ember still.
 */
export function EmberSays({
  line,
  playKey,
  final = false,
  target,
  heat = 78,
  size = 150,
  className,
}: {
  line: string;
  playKey: string | number;
  final?: boolean;
  target?: () => HTMLElement | null;
  heat?: number;
  size?: number;
  className?: string;
}) {
  const ember = useRef<EmberControl>(null);
  const targetRef = useRef(target);
  useEffect(() => {
    targetRef.current = target;
  });

  useEffect(() => {
    const e = ember.current;
    if (!e) return;
    const timers: number[] = [];
    const at = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, ms));
    const end = talkMs(line);
    if (reducedMotion()) {
      e.talk(false);
      e.gazeAt(null);
      return;
    }
    e.react("hop");
    const lookAtTask = () => {
      const box = e.box();
      const el = targetRef.current?.();
      e.gazeAt(box && el ? directionTo(box, el) : [0.45, -0.85]);
    };
    lookAtTask();
    at(SPARK_MS, () => {
      const box = e.box();
      const el = targetRef.current?.();
      if (box && el) tossSpark(box, el);
    });
    at(WORD_START_MS, () => e.talk(true));
    // After looking at the task, Ember looks at its words in the bubble while it talks, then back at you.
    at(Math.min(LOOK_MS, end), () => e.gazeAt([1, 0]));
    at(end, () => {
      e.talk(false);
      e.gazeAt(null);
      if (final) e.react("done");
    });
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      e.talk(false);
      e.gazeAt(null);
    };
    // playKey restarts the line even when the text repeats, as Replay does.
  }, [line, playKey, final]);

  let i = 0;
  return (
    <div className={cx("flex items-end gap-1", className)}>
      <div className="relative flex-none" style={{ width: size * 0.6, height: size }} aria-hidden="true">
        <div className="absolute" style={{ left: -size * 0.22, bottom: -size * 0.06, width: size, height: size }}>
          <Ember variant="button" heat={heat} size={size} control={ember} />
        </div>
      </div>
      <div key={playKey} data-pop="true" className="ember-bubble mb-4 flex min-h-[74px] flex-1 items-center self-center px-3.5 py-3">
        <p className="prewrap text-body text-text" aria-hidden="true">
          {lineWords(line).map((words, li) => (
            <span key={li} className="block">
              {words.map((w) => {
                const n = i++;
                return (
                  <span key={n}>
                    <span className="ember-word" style={{ animationDelay: `${WORD_START_MS + n * WORD_MS}ms` }}>
                      {w}
                    </span>{" "}
                  </span>
                );
              })}
            </span>
          ))}
        </p>
      </div>
      <p className="sr-only" aria-live="polite">
        {line.replace(/\n/g, " ")}
      </p>
    </div>
  );
}
