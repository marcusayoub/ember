"use client";

import { useEffect, useRef } from "react";
import { copy } from "@/copy";
import { cx } from "@/components/ui";
import { Icon } from "@/components/ui/Icon";
import { reducedMotion } from "@/components/ui/motion";
import type { Stretch } from "./dictation";
import type { DictationStatus } from "./useDictation";
import { getVoiceLevel } from "./voiceLevel";

/** How much each bar of the wave moves with the voice: the middle most, the ends least. */
const BARS = [0.45, 0.75, 1, 0.75, 0.45];

/** A small orange sound wave that moves with the voice. Still under Reduce Motion. */
function VoiceWave({ live }: { live: boolean }) {
  const bars = useRef<Array<HTMLSpanElement | null>>([]);
  useEffect(() => {
    if (!live || reducedMotion()) return;
    let raf = 0;
    const frame = (t: number) => {
      const v = getVoiceLevel();
      BARS.forEach((w, i) => {
        const el = bars.current[i];
        if (!el) return;
        // A slight sway per bar so the wave reads as sound, scaled by the voice level.
        const sway = 0.75 + 0.25 * Math.sin(t / 110 + i * 1.3);
        el.style.transform = `scaleY(${(0.18 + v * w * sway * 0.82).toFixed(3)})`;
      });
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [live]);
  return (
    <span role="img" aria-label={copy.voice.wave} data-testid="voice-wave" className="flex h-6 items-center gap-1">
      {BARS.map((w, i) => (
        <span
          key={i}
          ref={(el) => {
            bars.current[i] = el;
          }}
          className="block h-6 w-1 rounded-pill bg-voice"
          style={{ transform: `scaleY(${live ? 0.18 + w * 0.3 : 0.18})` }}
        />
      ))}
    </span>
  );
}

/**
 * The live transcription view, the same wherever you speak: your words in a large text area that follows the latest
 * line, a sound wave, and Stop and Cancel. Settled words are neon orange with a soft glow; words still being worked
 * out are a dimmer orange until they settle.
 */
export function DictationPanel({
  status,
  stretches,
  seconds,
  onStop,
  onCancel,
  className,
}: {
  status: DictationStatus;
  stretches: Stretch[];
  seconds: number;
  onStop: () => void;
  onCancel: () => void;
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const shown = stretches.filter((s) => s.text.trim());
  const length = shown.reduce((n, s) => n + s.text.length, 0);
  useEffect(() => {
    const el = box.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [length, shown.length]);

  const finishing = status === "finishing";
  const label = status === "connecting" ? copy.voice.connecting : finishing ? copy.voice.finishing : copy.voice.listeningFor(seconds);

  return (
    <section aria-label={copy.voice.panel} data-testid="dictation" data-status={status} className={cx("flex flex-col gap-3 rounded-field border border-line bg-surface p-3", className)}>
      <div
        ref={box}
        data-testid="dictation-text"
        aria-live="polite"
        className="max-h-[40dvh] min-h-24 overflow-y-auto overscroll-contain text-[1.375rem] leading-snug font-medium break-words"
      >
        {shown.length === 0 ? (
          <span className="text-muted">{copy.voice.startTalking}</span>
        ) : (
          shown.map((s, i) => (
            <span key={s.id} data-final={s.final ? "true" : "false"} className={s.final ? "voice-glow text-voice" : "text-voice-tentative"}>
              {i ? " " : ""}
              {s.text.trim()}
            </span>
          ))
        )}
      </div>
      <div className="flex items-center gap-3">
        <VoiceWave live={!finishing && status !== "connecting"} />
        <span className={cx("label min-w-0 flex-1 text-muted", finishing && "sweep")} aria-live="polite">
          {label}
        </span>
        <button
          type="button"
          onClick={onCancel}
          aria-label={copy.voice.cancelLabel}
          className="flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-pill border border-line px-4 text-body text-text"
        >
          <Icon name="close" size={18} />
          {copy.voice.cancel}
        </button>
        <button
          type="button"
          onClick={onStop}
          disabled={finishing}
          aria-label={copy.voice.stopLabel}
          className="flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-pill bg-voice px-4 text-body font-medium text-bg disabled:opacity-40"
        >
          <Icon name="stop" size={18} />
          {copy.voice.stop}
        </button>
      </div>
    </section>
  );
}
