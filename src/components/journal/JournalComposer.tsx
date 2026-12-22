"use client";

import { useRef, useState, useTransition } from "react";
import { copy } from "@/copy";
import { saveJournalAction } from "@/app/(app)/journal/actions";
import { Button, cx, Icon, Notice, Textarea } from "@/components/ui";
import { ShinyButton } from "@/components/ui/shiny-button";

const MAX_SECONDS = 180;

/** Record, check the transcript, correct it and save. The text box can also be typed in directly. */
export function JournalComposer() {
  const [text, setText] = useState("");
  const [phase, setPhase] = useState<"idle" | "recording" | "transcribing">("idle");
  const [seconds, setSeconds] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  const rec = useRef<MediaRecorder | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const stop = () => {
    if (timer.current) clearInterval(timer.current);
    rec.current?.stop();
  };

  const record = async () => {
    setMessage(null);
    setSaved(false);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setMessage(copy.agent.micUnsupported);
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setMessage(copy.agent.micDenied);
      return;
    }
    const chunks: Blob[] = [];
    const r = new MediaRecorder(stream);
    r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    r.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      const blob = new Blob(chunks, { type: r.mimeType || "audio/webm" });
      setPhase("transcribing");
      try {
        const form = new FormData();
        form.append("audio", blob, blob.type.includes("mp4") ? "journal.m4a" : "journal.webm");
        const res = await fetch("/api/journal/transcribe", { method: "POST", body: form });
        if (res.status === 503) setMessage(copy.agent.transcriptionNotConnected);
        else if (!res.ok) setMessage(copy.journal.transcriptionFailed);
        else {
          const body = (await res.json()) as { text: string };
          setText((t) => (t.trim() ? `${t.trim()}\n${body.text}` : body.text));
        }
      } catch {
        setMessage(copy.journal.transcriptionFailed);
      } finally {
        setPhase("idle");
      }
    };
    rec.current = r;
    r.start(1000);
    setSeconds(0);
    setPhase("recording");
    const began = Date.now();
    timer.current = setInterval(() => {
      const s = Math.floor((Date.now() - began) / 1000);
      setSeconds(s);
      if (s >= MAX_SECONDS) stop();
    }, 250);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <ShinyButton
          onClick={phase === "recording" ? stop : () => void record()}
          disabled={phase === "transcribing"}
          aria-pressed={phase === "recording"}
          icon={<Icon name={phase === "recording" ? "stop" : "mic"} size={18} />}
          accentColor={phase === "recording" ? "var(--color-alert)" : undefined}
        >
          {phase === "recording" ? copy.journal.stop : copy.journal.record}
        </ShinyButton>
        <span aria-live="polite" className={cx("label", phase === "transcribing" ? "sweep text-muted" : "text-text")}>
          {phase === "recording" ? copy.agent.recording(seconds) : phase === "transcribing" ? copy.agent.transcribing : ""}
        </span>
      </div>
      <label htmlFor="journal-text" className="label block text-muted">
        {text ? copy.journal.review : copy.journal.text}
      </label>
      <Textarea id="journal-text" rows={5} value={text} onChange={(e) => setText(e.target.value)} />
      {message && <Notice tone="alert">{message}</Notice>}
      {saved && <p className="text-small text-text">{copy.journal.savedPrivate}</p>}
      <Button
        disabled={pending || !text.trim() || phase !== "idle"}
        onClick={() =>
          start(async () => {
            const r = await saveJournalAction(text);
            if (r.ok) {
              setText("");
              setSaved(true);
            } else setMessage(copy.app.saveFailed);
          })
        }
      >
        {copy.journal.save}
      </Button>
    </div>
  );
}
