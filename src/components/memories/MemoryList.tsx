"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { copy } from "@/copy";
import { Button, Icon, Notice, Panel, Select, Tag, Textarea } from "@/components/ui";
import { createMemoryAction, deleteMemoryAction, updateMemoryAction, type MemoryResult } from "@/app/(app)/memories/actions";
import type { MemoryTopic } from "@/server/db/schema";

type Memory = { id: number; text: string; topic: MemoryTopic; source: "ember" | "user" };
const t = copy.memories;
const TOPICS = Object.keys(t.topics) as MemoryTopic[];

function MemoryRow({ m }: { m: Memory }) {
  const [state, save, saving] = useActionState<MemoryResult, FormData>(updateMemoryAction.bind(null, m.id), {});
  // The field follows the saved text, so an Undo or an edit by Ember shows here too.
  const [value, setValue] = useState(m.text);
  const [saved, setSaved] = useState(m.text);
  if (m.text !== saved) {
    setSaved(m.text);
    setValue(m.text);
  }
  const dirty = value.trim() !== m.text && value.trim().length >= 3;
  const [confirming, setConfirming] = useState(false);
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const remove = () =>
    start(async () => {
      const res = await deleteMemoryAction(m.id).catch(() => ({ error: copy.app.saveFailed }));
      setError(res.error ?? null);
    });

  return (
    <div className="flex flex-col gap-2 py-3">
      <div className="flex items-center gap-2">
        <Tag>{t.topics[m.topic]}</Tag>
        {m.source === "user" && <span className="text-small text-muted">{t.byYou}</span>}
      </div>
      <div className="flex items-start gap-1">
        <form action={save} className="flex min-w-0 flex-1 flex-col gap-2">
          <label className="sr-only" htmlFor={`memory-${m.id}`}>
            {t.editLabel(m.text)}
          </label>
          <Textarea id={`memory-${m.id}`} name="text" value={value} onChange={(e) => setValue(e.target.value)} rows={2} required minLength={3} maxLength={200} className="min-h-20!" />
          {dirty && (
            <Button type="submit" disabled={saving} className="self-start">
              {t.save}
            </Button>
          )}
        </form>
        <Button type="button" variant="ghost" className="w-10 shrink-0 px-0 text-muted hover:text-alert" aria-label={t.deleteNamed(m.text)} aria-expanded={confirming} onClick={() => setConfirming(true)}>
          <Icon name="trash" size={18} />
        </Button>
      </div>
      {state.error && <Notice tone="alert">{state.error}</Notice>}
      {state.ok && !dirty && (
        <p role="status" className="text-small text-accent">
          {t.saved}
        </p>
      )}
      {error && <Notice tone="alert">{error}</Notice>}
      {confirming && (
        <Panel inner="flex flex-col gap-3">
          <p role="alert" className="prewrap">
            {t.confirmDelete(m.text)}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="danger" disabled={busy} onClick={remove}>
              {t.confirm}
            </Button>
            <Button type="button" onClick={() => setConfirming(false)}>
              {t.cancel}
            </Button>
          </div>
        </Panel>
      )}
    </div>
  );
}

function NewMemory() {
  const [state, formAction, pending] = useActionState<MemoryResult, FormData>(createMemoryAction, {});
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) ref.current?.reset();
  }, [state]);
  return (
    <form ref={ref} action={formAction} className="flex flex-col gap-2">
      <label htmlFor="new-memory" className="label text-muted">
        {t.newLabel}
      </label>
      <Textarea id="new-memory" name="text" rows={2} required minLength={3} maxLength={200} className="min-h-20!" />
      <div className="flex flex-col gap-2">
        <label className="sr-only" htmlFor="new-memory-topic">
          {t.topicLabel}
        </label>
        <Select id="new-memory-topic" name="topic" defaultValue="other">
          {TOPICS.map((k) => (
            <option key={k} value={k}>
              {t.topics[k]}
            </option>
          ))}
        </Select>
        {/* On the left, clear of the Ember button in the bottom corner. */}
        <Button type="submit" variant="primary" disabled={pending} className="self-start whitespace-nowrap">
          <Icon name="plus" size={18} />
          {t.add}
        </Button>
      </div>
      {state.error && <Notice tone="alert">{state.error}</Notice>}
    </form>
  );
}

/** What Ember knows: every memory, editable in place, with delete behind a confirmation, and a form to add one. */
export function MemoryList({ memories }: { memories: Memory[] }) {
  return (
    <div className="flex flex-col gap-4">
      {memories.length === 0 && <p className="prewrap text-muted">{t.empty}</p>}
      <ul className="flex flex-col">
        {memories.map((m) => (
          <li key={m.id} className="border-b border-line">
            <MemoryRow m={m} />
          </li>
        ))}
      </ul>
      <NewMemory />
    </div>
  );
}
