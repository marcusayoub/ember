"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter } from "next/navigation";
import { copy } from "@/copy";
import { Icon } from "@/components/ui/Icon";
import { cx } from "@/components/ui";
import { ReplyBlocks } from "./ReplyBlocks";
import { DraftCard } from "./DraftCard";
import type { DraftStepView } from "@/agent/tools";
import type { DraftChanges } from "@/domain/drafts";
import { ActionCards } from "./ActionCards";
import { cardFromLine, type ActionCard } from "@/domain/actionCards";
import { textToBlocks, type ReplyBlock } from "@/domain/replyBlocks";
import { Ember } from "@/components/ember/Ember";
import { emberState } from "@/domain/ember";
import { clearPendingAudio, loadPendingAudio, savePendingAudio } from "./pendingAudio";
import { reducedMotion } from "@/components/ui/motion";
import { emitEmberReaction, registerEmberChatOpener, saveEmberOrigin, setEmberChatOpen, setEmberChatStatus, setEmberHeatHint, setEmberTalking, type ChatContext } from "./emberChatStore";
import type { EmberStatus } from "@/server/services/habits";
import { DictationPanel } from "@/components/voice/DictationPanel";
import { transcribeWhole, useDictation } from "@/components/voice/useDictation";

/**
 * Saved chats live under this key, and the assistant's messages in them carry role "marco": both come from when the
 * assistant was called Marco and stay as they are, so chats saved before the rename still load.
 */
const STORAGE_KEY = "marco-chat-v1";
/** The full size Ember page, which the round button opens. */
export const EMBER_PAGE = "/ember";
const MAX_STORED = 50;
const HISTORY_TURNS = 20;
const JOURNAL = /^\s*journal\b/i;

interface AgentResult {
  kind: "journal" | "agent" | "failed" | "not_connected" | "empty";
  batchId: number | null;
  saved: string[];
  /** Older servers send only saved. */
  cards?: ActionCard[];
  questions: string[];
  confirms: Array<{ id: number; prompt: string; suggestion?: boolean; draft?: { steps: DraftStepView[] } }>;
  reply: string;
  /** Older servers send only reply. */
  blocks?: ReplyBlock[];
}

type UndoState = "done" | "partial" | "expired";

type Msg =
  | { id: string; role: "user"; text: string; journal?: boolean }
  | {
      id: string;
      role: "marco";
      kind: "reply";
      /** Saved lines. Chats saved before cards have only these, and they show as plain cards. */
      saved: string[];
      cards?: ActionCard[];
      questions: string[];
      /** The reply as plain words. Chats saved before blocks have only this, and it shows as lines. */
      reply: string;
      blocks?: ReplyBlock[];
      batchId: number | null;
      undo?: UndoState;
      skipped?: number;
      calendarKept?: boolean;
    }
  | {
      id: string;
      role: "marco";
      kind: "confirm";
      pendingId: number;
      prompt: string;
      /** A coaching suggestion: Accept and Not now. Older saved chats have no flag. */
      suggestion?: boolean;
      /** A draft plan of steps, with Approve all. */
      draft?: { steps: DraftStepView[] };
      /** What an approved draft saved, one card per step. */
      cards?: ActionCard[];
      status: "open" | "busy" | "done" | "cancelled" | "expired";
      summary?: string;
      card?: ActionCard;
      batchId?: number | null;
      undo?: UndoState;
      skipped?: number;
      calendarKept?: boolean;
    }
  | {
      id: string;
      role: "marco";
      kind: "notice";
      text: string;
      retryText?: string;
      retryAudio?: boolean;
    };

type Phase = "idle" | "transcribing" | "thinking";

const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

function loadMessages(): Msg[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Msg[]) : [];
    // A request in flight when the page closed can be tapped again.
    return Array.isArray(parsed) ? parsed.map((m) => (m.role === "marco" && m.kind === "confirm" && m.status === "busy" ? { ...m, status: "open" } : m)) : [];
  } catch {
    return [];
  }
}

/** What Ember said, as plain text, for the next request's history. */
function emberText(m: Exclude<Msg, { role: "user" }>): string {
  if (m.kind === "reply") return [...m.saved, ...m.questions, m.saved.length || m.questions.length ? "" : m.reply].filter(Boolean).join("\n");
  if (m.kind === "confirm") {
    const outcome = m.status === "done" ? (m.summary ?? copy.ember.confirmed) : m.status === "cancelled" ? (m.suggestion ? copy.ember.suggestionDeclined : copy.ember.cancelled) : m.status === "expired" ? copy.ember.confirmExpired : "";
    return [m.prompt, outcome].filter(Boolean).join("\n");
  }
  return "";
}

/** Earlier turns for the server: plain words only. Journal entries never go back. */
function historyFrom(messages: Msg[]): Array<{ role: "user" | "assistant"; text: string }> {
  const turns: Array<{ role: "user" | "assistant"; text: string }> = [];
  for (const m of messages) {
    if (m.role === "user") {
      if (!m.journal && m.text.trim()) turns.push({ role: "user", text: m.text.slice(0, 4000) });
    } else {
      const t = emberText(m);
      if (t) turns.push({ role: "assistant", text: t.slice(0, 4000) });
    }
  }
  return turns.slice(-HISTORY_TURNS);
}

const post = (url: string, body: unknown) =>
  fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

/**
 * Ember: a small round button showing Ember at today's heat, which opens a chat panel, full screen on a phone and a
 * side panel on wider screens.
 */
export function EmberChat({ status }: { status: EmberStatus }) {
  const { heat, onFire } = status;
  const router = useRouter();
  const pathname = usePathname();
  const onEmberPage = pathname === EMBER_PAGE;
  // A format tutorial has its own large Ember talking; a second one would cover its speech bubble.
  const inTutorial = pathname.startsWith("/tasks/formats/");
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [text, setText] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  // The message box holds dictated words not yet sent: they stay neon orange until Send.
  const [voiceDraft, setVoiceDraft] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const emberRef = useRef<HTMLElement>(null);
  // Where focus goes when the panel closes, when something other than the round button opened it.
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const messagesRef = useRef<Msg[]>([]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  // History lives on this device only, and is read the first time the panel opens.
  // The button's done state: held until the panel opens when a reply lands while it is closed,
  // a short flash when the panel is open.
  const [unread, setUnread] = useState(false);
  const [flash, setFlash] = useState(0);
  const openRef = useRef(open);
  useEffect(() => {
    openRef.current = open;
  }, [open]);
  useEffect(() => {
    if (!flash) return;
    const timer = window.setTimeout(() => setFlash(0), 1600);
    return () => window.clearTimeout(timer);
  }, [flash]);
  const replied = useCallback(() => {
    if (openRef.current) setFlash((n) => n + 1);
    else setUnread(true);
  }, []);

  const openPanel = () => {
    setUnread(false);
    if (!loaded) {
      const stored = loadMessages();
      messagesRef.current = stored;
      setMessages(stored);
      setLoaded(true);
    }
    setOpen(true);
  };

  // The Ember page opens the same panel through the shared store.
  const openPanelRef = useRef(openPanel);
  useEffect(() => {
    openPanelRef.current = openPanel;
  });
  useEffect(() => {
    router.prefetch(EMBER_PAGE);
  }, [router]);

  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(messages.slice(-MAX_STORED)));
    } catch {
      /* storage full or blocked: the chat still works for this visit */
    }
  }, [messages, loaded]);

  useEffect(() => {
    if (open) endRef.current?.scrollIntoView({ block: "end", behavior: reducedMotion() ? "auto" : "smooth" });
  }, [messages, phase, open]);

  // Opening moves focus in and locks the page behind; closing returns focus to the button.
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    inputRef.current?.focus();
    const button = returnFocusRef.current ?? buttonRef.current;
    // Escape closes the panel wherever focus is.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
      returnFocusRef.current = null;
      button?.focus();
    };
  }, [open]);

  const add = useCallback((m: Msg) => setMessages((list) => [...list, m]), []);
  const patch = useCallback((id: string, p: Partial<Msg>) => setMessages((list) => list.map((m) => (m.id === id ? ({ ...m, ...p } as Msg) : m))), []);

  const showResult = useCallback(
    (r: AgentResult, retryText?: string) => {
      if (r.kind === "empty") return;
      if (r.kind === "not_connected")
        return add({
          id: newId(),
          role: "marco",
          kind: "notice",
          text: copy.ember.notConnected,
        });
      const failed = r.kind === "failed";
      // Anything saved before a failure still shows, with its Undo.
      if (failed)
        add({
          id: newId(),
          role: "marco",
          kind: "notice",
          text: copy.ember.failed,
          retryText: r.saved.length ? undefined : retryText,
        });
      // A confirm card speaks for itself, so the model's line about it is not repeated.
      const hasContent =
        r.saved.length > 0 || r.questions.length > 0 || (!failed && Boolean(r.reply) && r.confirms.length === 0) || (!failed && (r.blocks ?? []).some((x) => x.type !== "line"));
      if (hasContent || (!failed && r.confirms.length === 0)) {
        add({
          id: newId(),
          role: "marco",
          kind: "reply",
          saved: r.saved,
          cards: r.cards,
          questions: r.questions,
          reply: failed ? "" : r.reply,
          blocks: failed ? undefined : r.blocks,
          batchId: r.batchId,
        });
      }
      for (const c of r.confirms ?? [])
        add({
          id: newId(),
          role: "marco",
          kind: "confirm",
          pendingId: c.id,
          prompt: c.prompt,
          ...(c.suggestion ? { suggestion: true } : {}),
          ...(c.draft ? { draft: c.draft } : {}),
          status: "open",
        });
      if (r.batchId) router.refresh();
    },
    [add, router],
  );

  const send = useCallback(
    async (value: string, source: "text" | "voice" = "text", context?: ChatContext) => {
      const history = historyFrom(messagesRef.current);
      const journal = JOURNAL.test(value);
      // A journal entry's words are not kept in the chat.
      add({
        id: newId(),
        role: "user",
        text: journal ? copy.ember.journalBubble : value,
        journal,
      });
      setPhase("thinking");
      try {
        const res = await post("/api/agent", { text: value, history, source, ...(context ? { context } : {}) });
        if (!res.ok) throw new Error("agent");
        showResult((await res.json()) as AgentResult, journal ? undefined : value);
        replied();
      } catch {
        add({
          id: newId(),
          role: "marco",
          kind: "notice",
          text: copy.ember.failed,
          retryText: journal ? undefined : value,
        });
      } finally {
        setPhase("idle");
      }
    },
    [add, showResult, replied],
  );
  const sendRef = useRef(send);
  useEffect(() => {
    sendRef.current = send;
  });
  useEffect(
    () =>
      registerEmberChatOpener((returnFocusTo, say, context) => {
        returnFocusRef.current = returnFocusTo;
        openPanelRef.current();
        if (say) queueMicrotask(() => void sendRef.current(say, "text", context));
      }),
    [],
  );

  /** Dictated words go into the message box to check and edit; nothing is sent until you tap Send. */
  const takeDictation = useCallback((words: string) => {
    const v = words.trim();
    if (!v) {
      void clearPendingAudio();
      return;
    }
    setText((t) => (t.trim() ? `${t.trim()} ${v}` : v));
    setVoiceDraft(true);
    requestAnimationFrame(() => inputRef.current?.focus());
  }, []);

  const dictation = useDictation({
    // Kept on this device only until the words are sent, so a failed transcription can be retried.
    onAudio: (blob) => void savePendingAudio(blob).catch(() => {}),
    onDone: takeDictation,
    onError: (message, retry) => {
      if (!retry) void clearPendingAudio();
      add({ id: newId(), role: "marco", kind: "notice", text: message, retryAudio: retry || undefined });
    },
  });
  const dictating = dictation.active;
  const stopDictation = dictation.stop;

  // Closing the panel mid sentence keeps your words in the message box.
  useEffect(() => {
    if (!open) stopDictation();
  }, [open, stopDictation]);

  /** Transcribes a saved recording again, after a failure. */
  const transcribeAudio = useCallback(
    async (blob: Blob) => {
      setPhase("transcribing");
      const result = await transcribeWhole(blob);
      setPhase("idle");
      if (result.ok) return takeDictation(result.text);
      if (result.notConnected) {
        await clearPendingAudio();
        return add({ id: newId(), role: "marco", kind: "notice", text: copy.ember.transcriptionNotConnected });
      }
      add({ id: newId(), role: "marco", kind: "notice", text: copy.ember.transcriptionFailed, retryAudio: true });
    },
    [add, takeDictation],
  );

  const retryAudio = async (id: string) => {
    const blob = await loadPendingAudio().catch(() => null);
    setMessages((list) => list.filter((m) => m.id !== id));
    if (blob) void transcribeAudio(blob);
  };

  const discardAudio = (id: string) => {
    void clearPendingAudio();
    setMessages((list) => list.filter((m) => m.id !== id));
  };

  const undo = async (id: string, batchId: number) => {
    const res = await post("/api/undo", { batchId }).catch(() => null);
    const body = (await res?.json().catch(() => null)) as {
      ok: boolean;
      skipped: unknown[];
      calendarKept?: boolean;
    } | null;
    if (!body) return;
    patch(
      id,
      body.ok
        ? {
            undo: body.skipped.length ? "partial" : "done",
            skipped: body.skipped.length,
            ...(body.calendarKept ? { calendarKept: true } : {}),
          }
        : { undo: "expired" },
    );
    router.refresh();
  };

  const decide = async (m: Extract<Msg, { kind: "confirm" }>, action: "confirm" | "cancel", changes?: DraftChanges) => {
    patch(m.id, { status: "busy" });
    const res = await post("/api/agent/confirm", {
      id: m.pendingId,
      action,
      ...(changes ?? {}),
    }).catch(() => null);
    const body = (await res?.json().catch(() => null)) as {
      kind: string;
      batchId?: number | null;
      summary?: string | null;
      card?: ActionCard | null;
      question?: string | null;
      cards?: ActionCard[];
    } | null;
    // The tapped button goes away, so focus returns to the message box.
    inputRef.current?.focus();
    if (action === "cancel") return patch(m.id, { status: "cancelled" });
    if (!body || body.kind === "failed") return patch(m.id, { status: "open" });
    if (body.kind === "expired") return patch(m.id, { status: "expired" });
    patch(m.id, {
      status: "done",
      summary: body.summary ?? body.question ?? copy.ember.confirmed,
      card: body.card ?? undefined,
      ...(body.cards && body.cards.length > 1 ? { cards: body.cards } : {}),
      batchId: body.batchId ?? null,
    });
    router.refresh();
  };

  const submit = () => {
    const v = text.trim();
    if (!v || phase !== "idle" || dictating) return;
    setText("");
    if (voiceDraft) {
      setVoiceDraft(false);
      void clearPendingAudio();
      void send(v, "voice");
    } else void send(v);
    inputRef.current?.focus();
  };

  // Keeps Tab inside the panel while it is open.
  const onPanelKey = (e: React.KeyboardEvent) => {
    if (e.key !== "Tab" || !panelRef.current) return;
    const focusable = [...panelRef.current.querySelectorAll<HTMLElement>("button:not([disabled]), textarea, a[href]")];
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!first || !last) return;
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const busy = phase !== "idle";
  const buttonState: "idle" | "thinking" | "done" = phase === "thinking" || phase === "transcribing" ? "thinking" : unread || flash ? "done" : "idle";
  useEffect(() => setEmberChatStatus(buttonState), [buttonState]);
  useEffect(() => setEmberHeatHint(heat, onFire), [heat, onFire]);
  useEffect(() => setEmberChatOpen(open), [open]);
  // The talking mouth: while Ember writes a reply, and for the moment after one lands.
  const talking = phase === "thinking" || flash > 0;
  useEffect(() => setEmberTalking(talking), [talking]);
  // A habit ticked anywhere refreshes the layout: one more done is the habit reaction, the last one is all done.
  const lastStatus = useRef<EmberStatus | null>(null);
  useEffect(() => {
    const prev = lastStatus.current;
    lastStatus.current = status;
    if (prev && status.done > prev.done) emitEmberReaction(status.onFire && !prev.onFire ? "done" : "habit");
  }, [status]);
  const stateName = onFire ? copy.ember.onFire : copy.ember.states[emberState(heat)];
  // A reply that landed while the chat was closed: straight into the chat. Otherwise the button opens the Ember page,
  // which grows out of the button.
  const onButton = () => {
    if (unread) return openPanel();
    const rect = emberRef.current?.getBoundingClientRect();
    if (rect) saveEmberOrigin(rect);
    router.push(EMBER_PAGE);
  };
  const iconButton = "flex h-11 w-11 shrink-0 items-center justify-center rounded-pill border border-line text-muted hover:border-text hover:text-text disabled:opacity-40";

  return (
    <>
      {/* Hidden on the Ember page, which has its own way in to the chat, and in tutorials. */}
      {!onEmberPage && !inTutorial && (
        <button
          ref={buttonRef}
          type="button"
          onClick={onButton}
          aria-haspopup={unread ? "dialog" : undefined}
          aria-expanded={unread ? open : undefined}
          aria-controls={unread ? "ember-panel" : undefined}
          className={cx(
            "motion-base pointer-events-auto flex h-[68px] w-[68px] items-center justify-center overflow-hidden rounded-pill border border-accent bg-bg transition-[box-shadow,background-color] hover:bg-accent/10",
            // A reply ready: an accent ring around the button rather than a fill, so Ember stays in view.
            buttonState === "done" ? "shadow-[0_0_22px_rgb(var(--accent-rgb)/0.6)] ring-2 ring-accent ring-offset-2 ring-offset-bg" : "shadow-[0_0_14px_rgb(var(--accent-rgb)/0.35)]",
          )}
        >
          {/* Ember is about 90% of its box tall: a 64 px box makes it about 58 px tall inside the 68 px circle. */}
          <Ember ref={emberRef} variant="button" live heat={heat} onFire={onFire} talking={talking} paused={open} size={64} className="pointer-events-none" />
          <span className="sr-only">
            {copy.ember.open}, {stateName}
            {buttonState === "thinking" ? `, ${copy.ember.stateThinking}` : buttonState === "done" ? `, ${copy.ember.stateDone}` : ""}
          </span>
        </button>
      )}

      {/* The panel renders on the body, outside the bottom bar, so it sits above everything and takes taps. */}
      {open &&
        createPortal(
          <div className="fixed inset-0 z-50">
            <div className="fade-in absolute inset-0 hidden bg-black/60 sm:block" onClick={() => setOpen(false)} aria-hidden="true" />
            <div
              id="ember-panel"
              ref={panelRef}
              role="dialog"
              aria-modal="true"
              aria-label={copy.ember.dialogLabel}
              onKeyDown={onPanelKey}
              className="panel-in absolute inset-0 flex flex-col bg-bg pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] sm:left-auto sm:w-[420px] sm:border-l sm:border-line"
            >
              <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line px-3">
                <Ember variant="button" live heat={heat} onFire={onFire} talking={talking} size={40} />
                <h2 className="flex-1 text-heading text-text">{copy.ember.name}</h2>
                <button type="button" onClick={() => setMessages([])} disabled={busy || messages.length === 0} className="h-11 rounded-pill px-3 label text-muted hover:text-text disabled:opacity-40">
                  {copy.ember.newChat}
                </button>
                <button type="button" onClick={() => setOpen(false)} aria-label={copy.ember.close} className={iconButton}>
                  <Icon name="close" size={18} />
                </button>
              </header>

              <div className="flex-1 overflow-y-auto px-3 py-4" role="log" aria-live="polite" aria-label={copy.ember.dialogLabel}>
                {messages.length === 0 && !busy && <EmptyState onPick={(t) => void send(t)} />}
                <ul className="space-y-3">
                  {messages.map((m, i) => (
                    <li key={m.id}>
                      <Message
                        m={m}
                        latest={i === messages.length - 1}
                        onChoice={(t) => void send(t)}
                        onNavigate={() => setOpen(false)}
                        onUndo={undo}
                        onDecide={decide}
                        onRetryText={(id, t) => {
                          setMessages((list) => list.filter((x) => x.id !== id));
                          void send(t);
                        }}
                        onRetryAudio={retryAudio}
                        onDiscardAudio={discardAudio}
                        disabled={busy}
                      />
                    </li>
                  ))}
                </ul>
                {busy && (
                  <div className="mt-3 flex items-center gap-3" role="status">
                    <span className="relative h-1 w-16 overflow-hidden rounded-full bg-line" aria-hidden="true">
                      <span className="sweep absolute inset-y-0 left-0 w-1/3 rounded-full bg-accent" />
                    </span>
                    <span className="label text-muted">{phase === "transcribing" ? copy.ember.transcribing : copy.ember.thinking}</span>
                  </div>
                )}
                <div ref={endRef} />
              </div>

              {dictating ? (
                <div className="shrink-0 border-t border-line p-3">
                  <DictationPanel
                    status={dictation.status}
                    stretches={dictation.stretches}
                    seconds={dictation.seconds}
                    onStop={dictation.stop}
                    onCancel={dictation.cancel}
                  />
                </div>
              ) : (
                <form
                  className="flex shrink-0 items-end gap-2 border-t border-line p-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    submit();
                  }}
                >
                  <label htmlFor="ember-input" className="sr-only">
                    {copy.ember.inputLabel}
                  </label>
                    <textarea
                      id="ember-input"
                      ref={inputRef}
                      rows={1}
                      value={text}
                      onChange={(e) => {
                        setText(e.target.value);
                        if (!e.target.value.trim()) setVoiceDraft(false);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          submit();
                        }
                      }}
                      placeholder={copy.ember.placeholder}
                      maxLength={10000}
                      autoComplete="off"
                      data-voice={voiceDraft ? "true" : undefined}
                      className={cx(
                        "max-h-32 min-h-11 min-w-0 flex-1 resize-none rounded-field border border-line bg-surface px-4 py-2.5 text-body placeholder:text-muted focus:border-accent",
                        voiceDraft ? "voice-glow text-voice" : "text-text",
                      )}
                    />
                  <button
                    type="button"
                    onClick={() => void dictation.start()}
                    disabled={phase === "thinking" || phase === "transcribing"}
                    aria-label={copy.ember.mic}
                    className={iconButton}
                  >
                    <Icon name="mic" size={20} />
                  </button>
                  <button
                    type="submit"
                    aria-label={copy.ember.send}
                    disabled={busy || !text.trim()}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-pill molten disabled:opacity-40"
                  >
                    <Icon name="send" size={20} />
                  </button>
                </form>
              )}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}

function EmptyState({ onPick }: { onPick: (t: string) => void }) {
  return (
    <div className="mb-4 space-y-4">
      <div className="space-y-1">
        <p className="text-heading text-text">{copy.ember.emptyTitle}</p>
        <p className="prewrap text-body text-muted">{copy.ember.emptyBody}</p>
      </div>
      <ul className="flex flex-wrap gap-2">
        {copy.ember.examples.map((ex) => (
          <li key={ex}>
            <button type="button" onClick={() => onPick(ex)} className="min-h-11 rounded-pill border border-line px-4 py-2 text-left text-small text-text hover:border-accent">
              {ex}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

const smallButton = "min-h-11 rounded-pill border border-line px-3 label text-text hover:border-text disabled:opacity-40";

/** One Undo for the whole message: "Undo all" when it saved more than one thing. */
function UndoButton({ onClick, disabled, all }: { onClick: () => void; disabled?: boolean; all?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className={smallButton}>
      <span className="inline-flex items-center gap-2">
        <Icon name="undo" size={16} />
        {all ? copy.ember.cards.undoAll : copy.ember.undo}
      </span>
    </button>
  );
}

function UndoNote({ undo, skipped, calendarKept }: { undo?: UndoState; skipped?: number; calendarKept?: boolean }) {
  if (!undo) return null;
  return (
    <div className="space-y-1">
      <p className="label text-muted">{undo === "expired" ? copy.ember.undoExpired : copy.ember.undone}</p>
      {undo === "partial" && <p className="text-small text-muted">{copy.ember.undoPartial(skipped ?? 0)}</p>}
      {calendarKept && <p className="prewrap text-small text-alert">{copy.ember.calendarKept}</p>}
    </div>
  );
}

function Message({
  m,
  latest,
  onChoice,
  onNavigate,
  onUndo,
  onDecide,
  onRetryText,
  onRetryAudio,
  onDiscardAudio,
  disabled,
}: {
  m: Msg;
  /** The newest message: only its quick replies can be tapped. */
  latest: boolean;
  onChoice: (text: string) => void;
  onNavigate: () => void;
  onUndo: (id: string, batchId: number) => void;
  onDecide: (m: Extract<Msg, { kind: "confirm" }>, action: "confirm" | "cancel", changes?: DraftChanges) => void;
  onRetryText: (id: string, text: string) => void;
  onRetryAudio: (id: string) => void;
  onDiscardAudio: (id: string) => void;
  disabled: boolean;
}) {
  if (m.role === "user") {
    return (
      <div className="flex justify-end">
        <p className={cx("max-w-[85%] whitespace-pre-wrap break-words rounded-card rounded-br-md bg-surface px-3 py-2 text-body text-text", m.journal && "text-muted")}>
          <span className="sr-only">{copy.ember.you}: </span>
          {m.text}
        </p>
      </div>
    );
  }
  const bubble = "max-w-[92%] space-y-2 rounded-card rounded-bl-md border border-line px-3 py-2";
  if (m.kind === "notice") {
    return (
      <div className={bubble}>
        <p className="prewrap text-body text-alert">{m.text}</p>
        {(m.retryText || m.retryAudio) && (
          <div className="flex flex-wrap gap-2">
            {m.retryText && (
              <button type="button" className={smallButton} disabled={disabled} onClick={() => onRetryText(m.id, m.retryText as string)}>
                {copy.ember.retry}
              </button>
            )}
            {m.retryAudio && (
              <>
                <button type="button" className={smallButton} disabled={disabled} onClick={() => onRetryAudio(m.id)}>
                  {copy.ember.retryRecording}
                </button>
                <button type="button" className={smallButton} onClick={() => onDiscardAudio(m.id)}>
                  {copy.ember.discardRecording}
                </button>
              </>
            )}
          </div>
        )}
      </div>
    );
  }
  if (m.kind === "confirm" && m.draft) {
    const settled = m.status === "done" || m.status === "cancelled" || m.status === "expired";
    return (
      <div className="w-full space-y-2">
        {!settled && <DraftCard title={m.prompt} steps={m.draft.steps} busy={m.status === "busy"} onApprove={(c) => onDecide(m, "confirm", c)} onCancel={() => onDecide(m, "cancel")} />}
        {settled && <p className="text-body font-semibold text-text">{m.prompt}</p>}
        {m.status === "done" && (m.cards ?? (m.card ? [m.card] : [])).length > 0 && (
          <ActionCards cards={m.cards ?? (m.card ? [m.card] : [])} undone={Boolean(m.undo)} onNavigate={onNavigate} />
        )}
        {m.status === "done" && !m.card && !m.cards && m.summary && <p className="prewrap text-small text-muted">{m.summary}</p>}
        {m.status === "cancelled" && <p className="text-small text-muted">{copy.ember.draft.cancelled}</p>}
        {m.status === "expired" && <p className="prewrap text-small text-muted">{copy.ember.confirmExpired}</p>}
        <UndoNote undo={m.undo} skipped={m.skipped} calendarKept={m.calendarKept} />
        {m.status === "done" && m.batchId && !m.undo && <UndoButton all={(m.cards?.length ?? 1) > 1} onClick={() => onUndo(m.id, m.batchId as number)} />}
      </div>
    );
  }
  if (m.kind === "confirm") {
    const settled = m.status === "done" || m.status === "cancelled" || m.status === "expired";
    return (
      <div className={cx(bubble, !settled && "border-accent")}>
        <p className="prewrap text-body text-text">{m.prompt}</p>
        {!settled && (
          <div className="flex flex-wrap gap-2">
            <button type="button" className="min-h-11 rounded-pill molten px-4 label disabled:opacity-40" disabled={m.status === "busy"} onClick={() => onDecide(m, "confirm")}>
              {m.suggestion ? copy.ember.acceptButton : copy.ember.confirmButton}
            </button>
            <button type="button" className={smallButton} disabled={m.status === "busy"} onClick={() => onDecide(m, "cancel")}>
              {m.suggestion ? copy.ember.notNowButton : copy.ember.cancelButton}
            </button>
          </div>
        )}
        {m.status === "done" && <ActionCards cards={[m.card ?? cardFromLine(m.summary ?? copy.ember.confirmed)]} undone={Boolean(m.undo)} onNavigate={onNavigate} />}
        {m.status === "cancelled" && <p className="text-small text-muted">{m.suggestion ? copy.ember.suggestionDeclined : copy.ember.cancelled}</p>}
        {m.status === "expired" && <p className="prewrap text-small text-muted">{copy.ember.confirmExpired}</p>}
        <UndoNote undo={m.undo} skipped={m.skipped} calendarKept={m.calendarKept} />
        {m.status === "done" && m.batchId && !m.undo && <UndoButton onClick={() => onUndo(m.id, m.batchId as number)} />}
      </div>
    );
  }
  // After a save or a question, Ember's lines repeat what the saved lines already say, so only its other blocks show.
  const showLines = Boolean(m.reply) && ((m.saved.length === 0 && m.questions.length === 0) || (m.questions.length === 0 && m.reply.includes("?")));
  const blocks = (m.blocks ?? textToBlocks(m.reply)).filter((x) => x.type !== "line" || showLines);
  const empty = !m.saved.length && !m.questions.length && !blocks.length;
  // Tiles, rows and plans are cards of their own, so a reply holding them goes full width with no bubble around it.
  const cards = m.cards ?? m.saved.map(cardFromLine);
  const rich = cards.length > 0 || blocks.some((x) => x.type === "stats" || x.type === "rows" || x.type === "plan");
  return (
    <div className={rich ? "space-y-2" : bubble}>
      <span className="sr-only">{copy.ember.name}: </span>
      {cards.length > 0 && <ActionCards cards={cards} undone={Boolean(m.undo)} onNavigate={onNavigate} />}
      {m.questions.map((q, i) => (
        <p key={i} className="prewrap text-body text-text">
          {q}
        </p>
      ))}
      {blocks.length > 0 && <ReplyBlocks blocks={blocks} choicesActive={latest && !disabled} onChoice={onChoice} onNavigate={onNavigate} />}
      {empty && <p className="text-body text-muted">{copy.agent.nothingSaved}</p>}
      <UndoNote undo={m.undo} skipped={m.skipped} calendarKept={m.calendarKept} />
      {m.batchId && m.saved.length > 0 && !m.undo && <UndoButton all={cards.length > 1} onClick={() => onUndo(m.id, m.batchId as number)} />}
    </div>
  );
}
