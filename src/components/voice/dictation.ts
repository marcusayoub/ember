/**
 * The pure parts of live dictation: turning transcription events into text, finding pauses in the voice level, and
 * deciding when the whole recording has to be transcribed at the end instead.
 */

/** A stretch of speech between two pauses. Tentative while words still arrive, final once the service is sure. */
export interface Stretch {
  id: string;
  text: string;
  final: boolean;
  failed?: boolean;
}

/** The events from OpenAI's Realtime transcription that matter here. Anything else is ignored. */
export interface LiveEvent {
  type: string;
  item_id?: string;
  delta?: string;
  transcript?: string;
}

const DELTA = "conversation.item.input_audio_transcription.delta";
const COMPLETED = "conversation.item.input_audio_transcription.completed";
const FAILED = "conversation.item.input_audio_transcription.failed";

/** Applies one event and returns the new list. Stretches keep the order in which they were first heard. */
export function applyLiveEvent(stretches: Stretch[], ev: LiveEvent): Stretch[] {
  if (ev.type !== DELTA && ev.type !== COMPLETED && ev.type !== FAILED) return stretches;
  const id = ev.item_id || "current";
  const at = stretches.findIndex((s) => s.id === id);
  const old: Stretch = stretches[at] ?? { id, text: "", final: false };
  let next: Stretch;
  if (ev.type === DELTA) {
    if (old.final || typeof ev.delta !== "string") return stretches;
    next = { ...old, text: old.text + ev.delta };
  } else if (ev.type === COMPLETED) {
    next = { id, text: typeof ev.transcript === "string" ? ev.transcript.trim() : old.text, final: true };
  } else {
    next = { ...old, failed: true };
  }
  return at >= 0 ? stretches.map((s, i) => (i === at ? next : s)) : [...stretches, next];
}

/** The whole text so far, one space between stretches. */
export function joinStretches(stretches: Stretch[]): string {
  return stretches
    .map((s) => s.text.trim())
    .filter(Boolean)
    .join(" ");
}

/** True when every stretch heard has its final text. */
export function allFinal(stretches: Stretch[]): boolean {
  return stretches.every((s) => s.final || s.failed);
}

/**
 * Whether the recording has to be transcribed whole when you stop. That happens when live transcription broke or
 * started after you began speaking (some words never reached it), a stretch failed or never settled, or speech was
 * heard and no words came back. The live text is kept if the end transcription fails too.
 */
export function needsFallback(input: { liveHealthy: boolean; stretches: Stretch[]; heardSpeech: boolean }): boolean {
  if (!input.liveHealthy) return true;
  if (input.stretches.some((s) => s.failed || !s.final)) return true;
  return input.heardSpeech && !joinStretches(input.stretches);
}

/** Maps a root mean square sample level to 0 to 1 on a decibel scale: about minus 60 dB is 0, minus 10 dB is 1. */
export function levelFromRms(rms: number): number {
  if (!(rms > 0)) return 0;
  const db = 20 * Math.log10(rms);
  return Math.min(1, Math.max(0, (db + 60) / 50));
}

export interface PauseOptions {
  /** How far above the room's noise counts as speech. */
  margin?: number;
  /** How long a quiet spell must last to end a stretch. */
  pauseMs?: number;
  /** A stretch this long is ended anyway, so its words settle while you keep talking. */
  maxStretchMs?: number;
}

/**
 * Watches the voice level and says when to end a stretch of speech. It learns the room's noise level as it goes, so a
 * quiet room and a noisy one both work. Pauses end a stretch, never the recording.
 */
export class PauseDetector {
  private floor = 0.3;
  private speaking = false;
  private stretchStart = 0;
  private quietSince: number | null = null;
  /** True once any speech has been heard. */
  heard = false;
  private readonly margin: number;
  private readonly pauseMs: number;
  private readonly maxStretchMs: number;

  constructor(opts: PauseOptions = {}) {
    this.margin = opts.margin ?? 0.12;
    this.pauseMs = opts.pauseMs ?? 600;
    this.maxStretchMs = opts.maxStretchMs ?? 15_000;
  }

  /** Whether the latest level counts as speech. */
  isSpeech(level: number): boolean {
    return level > this.floor + this.margin;
  }

  /** Feed one level reading. Returns "commit" when a stretch of speech just ended. */
  feed(level: number, now: number): "commit" | null {
    // The floor drops quickly to quiet and rises slowly, so speech itself does not raise it much.
    this.floor = level < this.floor ? this.floor * 0.8 + level * 0.2 : this.floor + (level - this.floor) * 0.002;
    const speech = this.isSpeech(level);
    if (speech) {
      this.heard = true;
      this.quietSince = null;
      if (!this.speaking) {
        this.speaking = true;
        this.stretchStart = now;
      } else if (now - this.stretchStart >= this.maxStretchMs) {
        this.stretchStart = now;
        return "commit";
      }
      return null;
    }
    if (!this.speaking) return null;
    if (this.quietSince === null) this.quietSince = now;
    if (now - this.quietSince >= this.pauseMs) {
      this.speaking = false;
      this.quietSince = null;
      return "commit";
    }
    return null;
  }

  /** True while a stretch of speech is open and not yet ended by a pause. */
  get open(): boolean {
    return this.speaking;
  }
}
