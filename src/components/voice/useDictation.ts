"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { copy } from "@/copy";
import { applyLiveEvent, allFinal, joinStretches, levelFromRms, needsFallback, PauseDetector, type LiveEvent, type Stretch } from "./dictation";
import { setVoiceLevel } from "./voiceLevel";

/** Recording stops by itself after this long, as before. */
export const MAX_SECONDS = 180;
/** How long live transcription has to connect before the recording is left to be transcribed at the end. */
const CONNECT_TIMEOUT_MS = 10_000;
/** How long to wait after stopping for the last words to settle. */
const SETTLE_MS = 2_000;
/** Demo mode plays its sentence back one word at a time, this far apart. */
const FAKE_WORD_MS = 350;
const REALTIME_CALLS = "https://api.openai.com/v1/realtime/calls";

export type DictationStatus = "idle" | "connecting" | "listening" | "finishing";

type LiveSession = { kind: "openai"; value: string; expiresAt: number } | { kind: "fake"; text: string };

export interface DictationHandlers {
  /** The whole recording, as soon as it ends and before any transcription, so the caller can keep it for a retry. */
  onAudio?: (audio: Blob) => void;
  /** The text once you stop. Empty when nothing was said. */
  onDone: (text: string) => void;
  /**
   * Something went wrong. `retry` is true when the recording itself is safe and only its transcription failed, so the
   * caller can offer to try again with the audio it got from onAudio.
   */
  onError: (message: string, retry?: boolean) => void;
}

function pickMime(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  for (const m of ["audio/webm;codecs=opus", "audio/mp4", "audio/webm", "audio/ogg;codecs=opus"]) {
    if (MediaRecorder.isTypeSupported?.(m)) return m;
  }
  return undefined;
}

export function audioFilename(blob: Blob, base = "voice"): string {
  const ext = blob.type.includes("mp4") ? "m4a" : blob.type.includes("ogg") ? "ogg" : "webm";
  return `${base}.${ext}`;
}

/** Sends a whole recording to be transcribed: the fallback when live transcription did not hear all of it. */
export async function transcribeWhole(blob: Blob): Promise<{ ok: true; text: string } | { ok: false; notConnected: boolean }> {
  try {
    const form = new FormData();
    form.append("audio", blob, audioFilename(blob));
    const res = await fetch("/api/voice/transcribe", { method: "POST", body: form });
    if (res.status === 503) return { ok: false, notConnected: true };
    if (!res.ok) return { ok: false, notConnected: false };
    const body = (await res.json()) as { text?: unknown };
    return { ok: true, text: typeof body.text === "string" ? body.text.trim() : "" };
  } catch {
    return { ok: false, notConnected: false };
  }
}

/** Everything one recording holds, kept outside React so stopping and cancelling see the latest values. */
interface Run {
  cancelled: boolean;
  stopping: boolean;
  stream: MediaStream | null;
  audioCtx: AudioContext | null;
  recorder: MediaRecorder | null;
  chunks: Blob[];
  recorded: Promise<Blob> | null;
  pc: RTCPeerConnection | null;
  dc: RTCDataChannel | null;
  /** False once live transcription broke, or never started. */
  liveHealthy: boolean;
  /** True once live transcription is receiving audio. */
  liveOpen: boolean;
  /** Speech was heard before live transcription was ready, so it missed some words. */
  missedStart: boolean;
  stretches: Stretch[];
  detector: PauseDetector;
  raf: number;
  timers: Array<ReturnType<typeof setTimeout>>;
  tick: ReturnType<typeof setInterval> | null;
  offline: (() => void) | null;
  settle: (() => void) | null;
}

function newRun(): Run {
  return {
    cancelled: false,
    stopping: false,
    stream: null,
    audioCtx: null,
    recorder: null,
    chunks: [],
    recorded: null,
    pc: null,
    dc: null,
    liveHealthy: false,
    liveOpen: false,
    missedStart: false,
    stretches: [],
    detector: new PauseDetector(),
    raf: 0,
    timers: [],
    tick: null,
    offline: null,
    settle: null,
  };
}

/** Live transcription stopped working: the recording goes on and is transcribed whole at the end. */
function broke(r: Run) {
  r.liveHealthy = false;
}

function commit(r: Run) {
  if (r.dc?.readyState === "open") r.dc.send(JSON.stringify({ type: "input_audio_buffer.commit" }));
}

/** Reads the voice level every frame for the wave, Ember's glow and pause detection. */
function meter(r: Run, source: MediaStreamAudioSourceNode, ctx: AudioContext) {
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  source.connect(analyser);
  const buf = new Float32Array(analyser.fftSize);
  let shown = 0;
  const frame = () => {
    if (r.cancelled || r.stopping) return;
    analyser.getFloatTimeDomainData(buf);
    let sum = 0;
    for (const v of buf) sum += v * v;
    const level = levelFromRms(Math.sqrt(sum / buf.length));
    // Rises fast and falls gently, so the wave and Ember move with the voice and do not flicker.
    shown = level > shown ? shown + (level - shown) * 0.5 : shown + (level - shown) * 0.12;
    setVoiceLevel(r.detector.isSpeech(level) ? shown : shown * 0.4);
    if (r.detector.feed(level, performance.now()) === "commit") commit(r);
    r.raf = requestAnimationFrame(frame);
  };
  r.raf = requestAnimationFrame(frame);
}

/**
 * Live dictation, used everywhere the app takes voice. One microphone stream feeds a recorder that always keeps the
 * whole clip, a level meter for the sound wave, Ember's glow and pause detection, and live transcription (OpenAI over
 * WebRTC, or the demo sentence). Pauses end a stretch of speech, never the recording. If live transcription fails at
 * any point, the recording carries on and is transcribed whole when you stop, so nothing you said is lost.
 */
export function useDictation(handlers: DictationHandlers) {
  const [status, setStatus] = useState<DictationStatus>("idle");
  const [stretches, setStretches] = useState<Stretch[]>([]);
  const [seconds, setSeconds] = useState(0);
  const run = useRef<Run | null>(null);
  const handlersRef = useRef(handlers);
  useEffect(() => {
    handlersRef.current = handlers;
  });

  const update = useCallback((r: Run, ev: LiveEvent) => {
    if (r.cancelled) return;
    r.stretches = applyLiveEvent(r.stretches, ev);
    setStretches(r.stretches);
    if (r.settle && allFinal(r.stretches)) r.settle();
  }, []);

  const teardown = useCallback((r: Run) => {
    cancelAnimationFrame(r.raf);
    r.timers.forEach(clearTimeout);
    r.timers = [];
    if (r.tick) clearInterval(r.tick);
    r.tick = null;
    if (r.offline) window.removeEventListener("offline", r.offline);
    r.offline = null;
    try {
      r.dc?.close();
    } catch {}
    try {
      r.pc?.close();
    } catch {}
    r.dc = null;
    r.pc = null;
    r.stream?.getTracks().forEach((t) => t.stop());
    void r.audioCtx?.close().catch(() => {});
    r.audioCtx = null;
    setVoiceLevel(0);
  }, []);

  const connectOpenAI = useCallback(
    async (r: Run, token: string) => {
      const track = r.stream?.getAudioTracks()[0];
      if (!track) return broke(r);
      const pc = new RTCPeerConnection();
      r.pc = pc;
      pc.addTrack(track, r.stream!);
      const dc = pc.createDataChannel("oai-events");
      r.dc = dc;
      const timeout = setTimeout(() => {
        if (!r.liveOpen) broke(r);
      }, CONNECT_TIMEOUT_MS);
      r.timers.push(timeout);
      dc.onopen = () => {
        if (r.cancelled || r.stopping) return;
        if (r.detector.heard) r.missedStart = true;
        r.liveHealthy = !r.missedStart;
        r.liveOpen = true;
        setStatus("listening");
      };
      dc.onmessage = (e) => {
        try {
          update(r, JSON.parse(String(e.data)) as LiveEvent);
        } catch {}
      };
      dc.onclose = () => {
        if (!r.stopping && !r.cancelled) broke(r);
      };
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === "failed" || pc.connectionState === "disconnected") broke(r);
      };
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      const res = await fetch(REALTIME_CALLS, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/sdp" },
        body: offer.sdp,
      });
      if (!res.ok) throw new Error("realtime");
      if (r.cancelled) return;
      await pc.setRemoteDescription({ type: "answer", sdp: await res.text() });
    },
    [update],
  );

  /** Demo mode: plays the fixed sentence back word by word, then settles it, as the real service would. */
  const playFake = useCallback(
    (r: Run, text: string) => {
      r.liveHealthy = true;
      r.liveOpen = true;
      setStatus("listening");
      const words = text.split(" ");
      words.forEach((w, i) => {
        r.timers.push(
          setTimeout(
            () => update(r, { type: "conversation.item.input_audio_transcription.delta", item_id: "demo", delta: i ? ` ${w}` : w }),
            FAKE_WORD_MS * (i + 1),
          ),
        );
      });
      r.timers.push(
        setTimeout(() => update(r, { type: "conversation.item.input_audio_transcription.completed", item_id: "demo", transcript: text }), FAKE_WORD_MS * (words.length + 1)),
      );
    },
    [update],
  );

  const startLive = useCallback(
    async (r: Run, session: Promise<LiveSession | null>) => {
      try {
        const s = await session;
        if (!s || r.cancelled || r.stopping) return;
        if (s.kind === "fake") return playFake(r, s.text);
        await connectOpenAI(r, s.value);
      } catch {
        broke(r);
      } finally {
        // Without live words the panel still shows it is listening; the text arrives when you stop.
        if (!r.cancelled && !r.stopping && !r.liveOpen) setStatus("listening");
      }
    },
    [connectOpenAI, playFake],
  );

  const finish = useCallback(
    async (r: Run) => {
      if (r.cancelled) return;
      setStatus("finishing");
      const blob = (await r.recorded?.catch(() => null)) ?? null;
      if (r.cancelled) return;
      if (blob?.size) handlersRef.current.onAudio?.(blob);
      // Ends the last stretch, then waits briefly for its final words.
      if (r.liveOpen && r.liveHealthy) {
        if (r.detector.open) commit(r);
        if (!allFinal(r.stretches) || r.detector.open) {
          await new Promise<void>((resolve) => {
            const t = setTimeout(resolve, SETTLE_MS);
            r.settle = () => {
              clearTimeout(t);
              resolve();
            };
          });
        }
      }
      r.settle = null;
      if (r.cancelled) return;
      teardown(r);
      const liveText = joinStretches(r.stretches);
      const fallback = needsFallback({ liveHealthy: r.liveHealthy && !r.missedStart, stretches: r.stretches, heardSpeech: r.detector.heard || !r.audioCtx });
      run.current = null;
      if (!fallback || !blob?.size) {
        setStatus("idle");
        setStretches([]);
        handlersRef.current.onDone(liveText);
        return;
      }
      const result = await transcribeWhole(blob);
      if (r.cancelled) return;
      setStatus("idle");
      setStretches([]);
      if (result.ok && (result.text || !liveText)) return handlersRef.current.onDone(result.text);
      // The end transcription failed: keep whatever live transcription heard.
      if (liveText) return handlersRef.current.onDone(liveText);
      if (!result.ok && result.notConnected) return handlersRef.current.onError(copy.agent.transcriptionNotConnected);
      handlersRef.current.onError(copy.agent.transcriptionFailed, true);
    },
    [teardown],
  );

  const stop = useCallback(() => {
    const r = run.current;
    if (!r || r.stopping || r.cancelled) return;
    r.stopping = true;
    if (r.tick) clearInterval(r.tick);
    r.tick = null;
    cancelAnimationFrame(r.raf);
    setVoiceLevel(0);
    if (r.recorder?.state === "recording") r.recorder.stop();
    void finish(r);
  }, [finish]);

  const cancel = useCallback(() => {
    const r = run.current;
    if (!r) return;
    r.cancelled = true;
    r.settle?.();
    if (r.recorder?.state === "recording") r.recorder.stop();
    teardown(r);
    run.current = null;
    setStatus("idle");
    setStretches([]);
  }, [teardown]);

  /** Call straight from a tap: the audio context has to be created inside the tap on iPhone. */
  const start = useCallback(async () => {
    if (run.current) return;
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      handlersRef.current.onError(copy.agent.micUnsupported);
      return;
    }
    const r = newRun();
    run.current = r;
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    try {
      r.audioCtx = Ctx ? new Ctx() : null;
      void r.audioCtx?.resume().catch(() => {});
    } catch {
      r.audioCtx = null;
    }
    setStretches([]);
    setSeconds(0);
    setStatus("connecting");
    // Asks for the live token while the microphone opens, so words show sooner.
    const session: Promise<LiveSession | null> =
      typeof RTCPeerConnection === "undefined" && typeof window !== "undefined"
        ? Promise.resolve(null)
        : fetch("/api/voice/session", { method: "POST" })
            .then((res) => (res.ok ? (res.json() as Promise<LiveSession>) : null))
            .catch(() => null);
    try {
      r.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      teardown(r);
      run.current = null;
      setStatus("idle");
      handlersRef.current.onError(copy.agent.micDenied);
      return;
    }
    if (r.cancelled) return teardown(r);

    const mime = pickMime();
    const rec = new MediaRecorder(r.stream, mime ? { mimeType: mime } : undefined);
    r.recorder = rec;
    r.recorded = new Promise<Blob>((resolve) => {
      rec.ondataavailable = (e) => {
        if (e.data.size) r.chunks.push(e.data);
      };
      rec.onstop = () => resolve(new Blob(r.chunks, { type: rec.mimeType || mime || "audio/webm" }));
    });
    rec.start(1000);

    if (r.audioCtx) {
      try {
        meter(r, r.audioCtx.createMediaStreamSource(r.stream), r.audioCtx);
      } catch {}
    }
    r.offline = () => broke(r);
    window.addEventListener("offline", r.offline);
    const began = Date.now();
    r.tick = setInterval(() => {
      const s = Math.floor((Date.now() - began) / 1000);
      setSeconds(s);
      if (s >= MAX_SECONDS) stop();
    }, 250);
    void startLive(r, session);
  }, [startLive, stop, teardown]);

  useEffect(
    () => () => {
      const r = run.current;
      if (!r) return;
      r.cancelled = true;
      if (r.recorder?.state === "recording") r.recorder.stop();
      teardown(r);
      run.current = null;
    },
    [teardown],
  );

  return { status, stretches, seconds, start, stop, cancel, active: status !== "idle" };
}
