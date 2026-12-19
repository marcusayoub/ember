"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { copy } from "@/copy";
import { Icon } from "@/components/ui/Icon";
import { cx } from "@/components/ui";
import { AgentText } from "./AgentText";
import { clearPendingAudio, loadPendingAudio, savePendingAudio } from "./pendingAudio";

const MAX_SECONDS = 180;
const CARD_MS = 15_000;

interface AgentResult {
  kind: "journal" | "agent" | "failed" | "not_connected" | "empty";
  transcript: string;
  batchId: number | null;
  saved: string[];
  questions: string[];
  reply: string;
}

type Card =
  | { type: "result"; result: AgentResult; undo?: "done" | "partial" | "expired"; skipped?: number }
  | { type: "failed"; transcript: string; noteSaved?: boolean }
  | { type: "audio_failed" }
  | { type: "message"; text: string };

type Phase = "idle" | "recording" | "transcribing" | "thinking";

function pickMime(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  for (const m of ["audio/webm;codecs=opus", "audio/mp4", "audio/webm", "audio/ogg;codecs=opus"]) {
    if (MediaRecorder.isTypeSupported(m)) return m;
  }
  return undefined;
}

export function VoiceDock() {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("idle");
  const [seconds, setSeconds] = useState(0);
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState("");
  const [card, setCard] = useState<Card | null>(null);
  const [pinned, setPinned] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // A recording left over from a failed upload can be retried.
  useEffect(() => {
    loadPendingAudio()
      .then((b) => {
        if (b) setCard({ type: "audio_failed" });
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    if (card?.type === "result" && !pinned) {
      hideTimer.current = setTimeout(() => setCard(null), CARD_MS);
    }
    return () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
    };
  }, [card, pinned]);

  useEffect(() => {
    if (typing) inputRef.current?.focus();
  }, [typing]);

  const showResult = useCallback(
    (result: AgentResult) => {
      if (result.kind === "failed") setCard({ type: "failed", transcript: result.transcript });
      else if (result.kind === "not_connected") setCard({ type: "message", text: copy.agent.agentNotConnected });
      else if (result.kind === "empty") setCard(null);
      else setCard({ type: "result", result });
      if (result.batchId) router.refresh();
    },
    [router],
  );

  const sendText = useCallback(
    async (value: string) => {
      setPhase("thinking");
      setCard(null);
      try {
        const res = await fetch("/api/agent", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: value }) });
        if (!res.ok) throw new Error("agent");
        showResult((await res.json()) as AgentResult);
      } catch {
        setCard({ type: "failed", transcript: value });
      } finally {
        setPhase("idle");
      }
    },
    [showResult],
  );

  const sendAudio = useCallback(
    async (blob: Blob) => {
      setPhase("transcribing");
      setCard(null);
      try {
        const form = new FormData();
        const ext = blob.type.includes("mp4") ? "m4a" : blob.type.includes("ogg") ? "ogg" : "webm";
        form.append("audio", blob, `voice.${ext}`);
        const res = await fetch("/api/agent/voice", { method: "POST", body: form });
        if (res.status === 503) {
          await clearPendingAudio();
          setCard({ type: "message", text: copy.agent.transcriptionNotConnected });
          return;
        }
        if (!res.ok) throw new Error("voice");
        await clearPendingAudio();
        showResult((await res.json()) as AgentResult);
      } catch {
        setCard({ type: "audio_failed" });
      } finally {
        setPhase("idle");
      }
    },
    [showResult],
  );

  const stop = useCallback(() => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    recorder.current?.stop();
  }, []);

  const start = useCallback(async () => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setCard({ type: "message", text: copy.agent.micUnsupported });
      setTyping(true);
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setCard({ type: "message", text: copy.agent.micDenied });
      return;
    }
    const mime = pickMime();
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    chunks.current = [];
    rec.ondataavailable = (e) => {
      if (e.data.size) chunks.current.push(e.data);
    };
    rec.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      const blob = new Blob(chunks.current, { type: rec.mimeType || mime || "audio/webm" });
      chunks.current = [];
      if (blob.size === 0) {
        setPhase("idle");
        return;
      }
      // Kept on this device only until the upload succeeds.
      await savePendingAudio(blob).catch(() => {});
      void sendAudio(blob);
    };
    recorder.current = rec;
    rec.start(1000);
    setCard(null);
    setSeconds(0);
    setPhase("recording");
    const began = Date.now();
    timer.current = setInterval(() => {
      const s = Math.floor((Date.now() - began) / 1000);
      setSeconds(s);
      if (s >= MAX_SECONDS) stop();
    }, 250);
  }, [sendAudio, stop]);

  useEffect(
    () => () => {
      if (timer.current) clearInterval(timer.current);
      if (recorder.current?.state === "recording") recorder.current.stop();
    },
    [],
  );

  const onMic = () => {
    if (phase === "recording") stop();
    else if (phase === "idle") void start();
  };

  const undo = async (batchId: number) => {
    if (card?.type !== "result") return;
    const res = await fetch("/api/undo", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ batchId }) }).catch(() => null);
    const body = (await res?.json().catch(() => null)) as { ok: boolean; reason?: string; skipped: unknown[] } | null;
    if (!body) return;
    setPinned(false);
    if (!body.ok) setCard({ ...card, undo: "expired" });
    else setCard({ ...card, undo: body.skipped.length ? "partial" : "done", skipped: body.skipped.length });
    router.refresh();
  };

  const retryAudio = async () => {
    const blob = await loadPendingAudio().catch(() => null);
    if (blob) void sendAudio(blob);
    else setCard(null);
  };

  const saveNote = async (value: string) => {
    const res = await fetch("/api/agent/note", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: value }) }).catch(() => null);
    if (res?.ok) setCard({ type: "failed", transcript: value, noteSaved: true });
  };

  const busy = phase === "transcribing" || phase === "thinking";

  return (
    <div className="pointer-events-none relative mx-auto max-w-3xl px-4">
      {card && (
        <div className="pointer-events-auto absolute inset-x-4 bottom-full mb-2" onMouseEnter={() => setPinned(true)} onMouseLeave={() => setPinned(false)} onFocus={() => setPinned(true)}>
          <ResultCard
            card={card}
            onClose={() => setCard(null)}
            onUndo={undo}
            onRetryText={(t) => void sendText(t)}
            onSaveNote={(t) => void saveNote(t)}
            onRetryAudio={() => void retryAudio()}
            onDiscardAudio={() => {
              void clearPendingAudio();
              setCard(null);
            }}
          />
        </div>
      )}
      <div className="pointer-events-auto flex h-20 items-center gap-3 bg-bg">
        {typing ? (
          <form
            className="flex flex-1 items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const v = text.trim();
              if (!v || busy) return;
              setText("");
              void sendText(v);
            }}
          >
            <label htmlFor="agent-text" className="sr-only">
              {copy.agent.typeLabel}
            </label>
            <input
              id="agent-text"
              ref={inputRef}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={copy.agent.typePlaceholder}
              maxLength={10000}
              autoComplete="off"
              className="h-12 min-w-0 flex-1 border border-line bg-surface px-3 text-body text-text placeholder:text-muted focus:border-neon"
            />
            <button type="submit" aria-label={copy.agent.send} disabled={busy || !text.trim()} className="flex h-12 w-12 items-center justify-center border border-line bg-surface text-text disabled:opacity-50">
              <Icon name="send" size={20} />
            </button>
            <button type="button" aria-label={copy.agent.voice} onClick={() => setTyping(false)} className="flex h-12 w-12 items-center justify-center border border-line bg-surface text-muted hover:text-text">
              <Icon name="mic" size={20} />
            </button>
          </form>
        ) : (
          <>
            <div className="flex flex-1 justify-end">
              <button type="button" aria-label={copy.agent.type} onClick={() => setTyping(true)} disabled={phase === "recording"} className="flex h-12 w-12 items-center justify-center border border-line bg-surface text-muted hover:text-text disabled:opacity-50">
                <Icon name="keyboard" size={20} />
              </button>
            </div>
            <button
              type="button"
              onClick={onMic}
              disabled={busy}
              aria-label={phase === "recording" ? copy.agent.stop : copy.agent.voice}
              aria-pressed={phase === "recording"}
              className={cx("deco glow flex h-16 w-16 shrink-0 items-center justify-center text-bg disabled:opacity-60", phase === "recording" ? "pulse bg-alert" : "bg-neon")}
            >
              <Icon name={phase === "recording" ? "stop" : "mic"} size={28} />
            </button>
            <div className="flex flex-1 items-center" aria-live="polite">
              {phase === "recording" && <span className="label text-text">{copy.agent.recording(seconds)}</span>}
              {busy && <span className="label sweep text-muted">{phase === "transcribing" ? copy.agent.transcribing : copy.agent.thinking}</span>}
            </div>
          </>
        )}
      </div>
      {typing && busy && (
        <p className="label sweep pointer-events-none absolute inset-x-4 top-0 text-muted" aria-live="polite">
          {copy.agent.thinking}
        </p>
      )}
    </div>
  );
}

function ResultCard({
  card,
  onClose,
  onUndo,
  onRetryText,
  onSaveNote,
  onRetryAudio,
  onDiscardAudio,
}: {
  card: Card;
  onClose: () => void;
  onUndo: (batchId: number) => void;
  onRetryText: (t: string) => void;
  onSaveNote: (t: string) => void;
  onRetryAudio: () => void;
  onDiscardAudio: () => void;
}) {
  const btn = "h-10 border border-line bg-bg px-3 text-label font-semibold uppercase tracking-[0.12em] text-text hover:border-text";
  return (
    <div role="status" className="deco border border-line bg-surface p-4">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1 space-y-2">
          {card.type === "result" && <ResultBody card={card} />}
          {card.type === "failed" && (
            <>
              <p className="whitespace-pre-line text-body text-alert">{card.noteSaved ? copy.agent.savedAsNote : copy.agent.agentFailed}</p>
              <p className="label text-muted">{copy.agent.transcript}</p>
              <p className="whitespace-pre-wrap break-words text-body text-text">{card.transcript}</p>
            </>
          )}
          {card.type === "audio_failed" && <p className="whitespace-pre-line text-body text-alert">{copy.agent.transcriptionFailed}</p>}
          {card.type === "message" && <p className="whitespace-pre-line text-body text-text">{card.text}</p>}
        </div>
        <button type="button" aria-label={copy.agent.dismiss} onClick={onClose} className="flex h-10 w-10 shrink-0 items-center justify-center text-muted hover:text-text">
          <Icon name="close" size={18} />
        </button>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {card.type === "result" && card.result.batchId && !card.undo && (
          <button type="button" className={btn} onClick={() => onUndo(card.result.batchId as number)}>
            <span className="inline-flex items-center gap-2">
              <Icon name="undo" size={16} />
              {copy.agent.undo}
            </span>
          </button>
        )}
        {card.type === "failed" && !card.noteSaved && (
          <>
            <button type="button" className={btn} onClick={() => onRetryText(card.transcript)}>
              {copy.agent.retry}
            </button>
            <button type="button" className={btn} onClick={() => onSaveNote(card.transcript)}>
              {copy.agent.saveAsNote}
            </button>
          </>
        )}
        {card.type === "audio_failed" && (
          <>
            <button type="button" className={btn} onClick={onRetryAudio}>
              {copy.agent.retryRecording}
            </button>
            <button type="button" className={btn} onClick={onDiscardAudio}>
              {copy.agent.discardRecording}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function ResultBody({ card }: { card: Extract<Card, { type: "result" }> }) {
  const r = card.result;
  const showReply = r.reply && (r.saved.length === 0 || r.reply.includes("?")) && r.questions.length === 0;
  return (
    <>
      {card.undo ? (
        <p className="label text-muted">{card.undo === "expired" ? copy.agent.undoExpired : copy.agent.undone}</p>
      ) : (
        <p className="label text-neon">{r.saved.length ? copy.agent.savedTitle : r.questions.length ? copy.agent.question : r.reply ? copy.agent.reply : copy.agent.nothingSaved}</p>
      )}
      {card.undo === "partial" && <p className="text-small text-muted">{copy.agent.undoPartial(card.skipped ?? 0)}</p>}
      {r.saved.length > 0 && (
        <ul className={cx("space-y-1", card.undo && "text-muted line-through")}>
          {r.saved.map((s, i) => (
            <li key={i} className="flex items-start gap-2 whitespace-pre-line text-body">
              <Icon name="check" size={16} className="mt-1 shrink-0 text-neon" />
              <span>{s}</span>
            </li>
          ))}
        </ul>
      )}
      {r.questions.map((q, i) => (
        <p key={i} className="text-body text-text">
          {q}
        </p>
      ))}
      {showReply && <AgentText text={r.reply} />}
    </>
  );
}
