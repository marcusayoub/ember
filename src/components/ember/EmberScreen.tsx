"use client";

import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { copy } from "@/copy";
import { Icon } from "@/components/ui/Icon";
import { ShinyButton } from "@/components/ui/shiny-button";
import { easing, reducedMotion } from "@/components/ui/motion";
import { Ember } from "@/components/ember/Ember";
import { clearEmberOrigin, type EmberRect, openEmberChat, readEmberOrigin, takeEmberLoadingShown, useEmberChatStatus } from "@/components/agent/emberChatStore";
import { emberState } from "@/domain/ember";
import { dayOfWeek } from "@/domain/dates";
import type { EmberView } from "@/server/services/habits";

const GROW_MS = 520;
const SHRINK_MS = 420;
const FADE_MS = 200;

/** The transform that puts `el` where `origin` is, at its size. */
function toOrigin(el: HTMLElement, origin: EmberRect): string {
  const t = el.getBoundingClientRect();
  const dx = origin.x + origin.w / 2 - (t.left + t.width / 2);
  const dy = origin.y + origin.h / 2 - (t.top + t.height / 2);
  return `translate(${dx}px, ${dy}px) scale(${origin.w / t.width})`;
}

/**
 * Ember full size, over the whole screen. It grows out of the round button and shrinks back into it on close
 * (a plain fade with Reduce Motion, or when the page was opened some other way). Swiping up shows the last 7 days and
 * the habits that would warm Ember today. "Talk to Ember" opens the same chat panel as before, from the app layout.
 * The view comes from the server and refreshes with the layout, so a habit ticked through the chat shows at once.
 */
export function EmberScreen({ view }: { view: EmberView }) {
  const router = useRouter();
  const status = useEmberChatStatus();
  const rootRef = useRef<HTMLDivElement>(null);
  const emberRef = useRef<HTMLSpanElement>(null);
  const weekRef = useRef<HTMLElement>(null);
  const originRef = useRef<EmberRect | null>(null);
  const closing = useRef(false);
  const state = emberState(view.heat);

  const fading = () => Array.from(rootRef.current?.querySelectorAll<HTMLElement>("[data-ember-fade]") ?? []);
  const backdrop = () => Array.from(rootRef.current?.querySelectorAll<HTMLElement>("[data-ember-bg]") ?? []);

  // Opening: read where the button was once, then forget it, so a reload of this page fades in instead. When the loading
  // screen has already darkened the background (and held Ember at the button), only Ember and the words still arrive.
  useLayoutEffect(() => {
    originRef.current ??= readEmberOrigin();
    clearEmberOrigin();
    const afterLoading = takeEmberLoadingShown();
    const root = rootRef.current;
    const ember = emberRef.current;
    const origin = originRef.current;
    if (!root) return;
    const fadeIn = (el: HTMLElement, duration: number, delay = 0) =>
      el.animate([{ opacity: 0 }, { opacity: 1 }], { duration, delay, easing: easing.out, fill: "backwards" });
    const behind = backdrop().filter((el) => !(afterLoading && el.dataset.emberBg === "solid"));
    if (reducedMotion() || !origin || !ember) {
      if (!afterLoading) fadeIn(root, FADE_MS);
      else for (const el of [...behind, ...fading(), ...(ember ? [ember] : [])]) fadeIn(el, FADE_MS);
      return;
    }
    ember.animate([{ transform: toOrigin(ember, origin) }, { transform: "none" }], { duration: GROW_MS, easing: easing.standard });
    for (const el of behind) fadeIn(el, 360);
    for (const el of fading()) fadeIn(el, 260, GROW_MS - 220);
  }, []);

  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    const origin = originRef.current;
    const leave = () => (origin ? router.back() : router.push("/"));
    const root = rootRef.current;
    const ember = emberRef.current;
    if (!root) return leave();
    if (reducedMotion() || !origin || !ember) {
      root
        .animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: FADE_MS,
          easing: easing.standard,
          fill: "forwards",
        })
        .finished.then(leave, leave);
      return;
    }
    for (const el of fading())
      el.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 160,
        fill: "forwards",
      });
    for (const el of backdrop())
      el.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: SHRINK_MS,
        easing: easing.standard,
        fill: "forwards",
      });
    ember
      .animate([{ transform: "none" }, { transform: toOrigin(ember, origin) }], { duration: SHRINK_MS, easing: easing.standard, fill: "forwards" })
      .finished.then(leave, leave);
  }, [router]);

  // The page sits over the app: the app behind stops scrolling, Escape closes (unless the chat is open on top),
  // and coming back to the tab fetches the latest heat.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.getElementById("ember-talk")?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.getElementById("ember-panel")) {
        e.preventDefault();
        close();
      }
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("visibilitychange", onVisible);
      document.body.style.overflow = prev;
    };
  }, [close, router]);

  // The glow behind Ember grows with the heat, and never goes fully dark.
  const glow = 0.2 + (0.6 * view.heat) / 100;

  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="ember-title"
      className="fixed inset-0 z-[35] snap-y snap-mandatory overflow-y-auto overscroll-contain"
    >
      <div data-ember-bg="solid" className="fixed inset-0 -z-10 bg-bg" aria-hidden="true" />

      <button
        type="button"
        onClick={close}
        aria-label={copy.emberPage.close}
        data-ember-fade
        className="fixed right-4 top-[calc(env(safe-area-inset-top)+0.75rem)] z-10 flex h-11 w-11 items-center justify-center rounded-pill border border-line bg-bg/70 text-muted hover:border-text hover:text-text"
      >
        <Icon name="close" />
      </button>

      <section className="relative flex min-h-[100dvh] snap-start flex-col items-center justify-center gap-3 px-4 pt-[calc(env(safe-area-inset-top)+0.5rem)] pb-[calc(env(safe-area-inset-bottom)+0.5rem)]">
        <h1 id="ember-title" className="sr-only">
          {copy.emberPage.title}
        </h1>
        <div
          data-ember-bg
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-[40%] h-[90dvh] w-[90dvh] -translate-x-1/2 -translate-y-1/2 rounded-full transition-opacity motion-slow"
          style={{
            background: "radial-gradient(circle, rgb(var(--accent-rgb) / 0.55) 0%, rgb(var(--accent-rgb) / 0.12) 40%, transparent 68%)",
            opacity: glow,
          }}
        />
        {/* Ember's drawing is about 90% of its square tall and half as wide, so the square may be wider than a phone: clip the sides only. */}
        <div className="relative flex w-full justify-center overflow-x-clip">
          <Ember ref={emberRef} heat={view.heat} size="min(66dvh, calc(100dvh - 15rem), 170vw)" sizes="66vh" busy={status === "thinking"} />
        </div>
        <div data-ember-fade className="relative flex flex-col items-center gap-1 text-center">
          <p className="text-display">{copy.ember.states[state]}</p>
          <p className="text-body text-muted">{copy.emberPage.leftToday(view.leftToday, view.dueToday)}</p>
        </div>
        <div data-ember-fade className="relative flex flex-col items-center gap-2">
          <ShinyButton id="ember-talk" onClick={() => openEmberChat(document.getElementById("ember-talk"))}>
            {copy.emberPage.talk}
          </ShinyButton>
          <p className="min-h-5 text-small text-muted" aria-live="polite">
            {status === "thinking" ? copy.emberPage.working : status === "done" ? copy.emberPage.replyReady : ""}
          </p>
        </div>
        <button
          type="button"
          data-ember-fade
          onClick={() =>
            weekRef.current?.scrollIntoView({
              behavior: reducedMotion() ? "auto" : "smooth",
            })
          }
          className="relative flex h-11 items-center gap-1 px-3 text-small text-muted hover:text-text"
        >
          <Icon name="up" className="h-4 w-4" />
          {copy.emberPage.more}
        </button>
      </section>

      <section
        ref={weekRef}
        data-ember-fade
        aria-labelledby="ember-week"
        className="mx-auto flex min-h-[100dvh] w-full max-w-md snap-start flex-col gap-8 px-4 pt-[calc(env(safe-area-inset-top)+4.5rem)] pb-[calc(env(safe-area-inset-bottom)+2rem)]"
      >
        <div className="flex flex-col gap-3">
          <h2 id="ember-week" className="text-heading">
            {copy.emberPage.weekTitle}
          </h2>
          <ol className="grid grid-cols-7 gap-1">
            {view.week.map((d, i) => {
              const day = copy.emberPage.day(dayOfWeek(d.date));
              const isToday = i === view.week.length - 1;
              return (
                <li key={d.date} className="flex flex-col items-center gap-1">
                  {d.heat === null ? (
                    <span className="flex h-11 w-11 items-center justify-center" aria-hidden="true">
                      <span className="h-3 w-3 border border-line" />
                    </span>
                  ) : (
                    <Ember heat={d.heat} size={44} />
                  )}
                  <span aria-hidden="true" className={isToday ? "text-small font-semibold text-text" : "text-small text-muted"}>
                    {day}
                  </span>
                  <span className="sr-only">
                    {copy.emberPage.dayLabel(day, d.heat === null ? copy.emberPage.notTracked : copy.ember.states[emberState(d.heat)])}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>

        <div className="flex flex-col gap-3">
          <h2 className="text-heading">{copy.emberPage.warmTitle}</h2>
          {view.warming.length ? (
            <>
              <ul className="flex flex-col gap-2">
                {view.warming.map((h) => (
                  <li key={h.id} className="break-words rounded-field border border-line px-3 py-3 text-body">
                    {h.name}
                  </li>
                ))}
              </ul>
              <p className="text-small text-muted">{copy.emberPage.gain(view.gain)}</p>
            </>
          ) : (
            <p className="text-body text-muted">{copy.emberPage.allWarm}</p>
          )}
        </div>
      </section>
    </div>
  );
}
