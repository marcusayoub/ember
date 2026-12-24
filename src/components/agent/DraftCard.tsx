"use client";

import { useState } from "react";
import { copy } from "@/copy";
import { cx, Icon, Input } from "@/components/ui";
import type { DraftStepView } from "@/agent/tools";
import type { DraftChanges, EditableField } from "@/domain/drafts";

const d = copy.ember.draft;
type Fields = DraftStepView["fields"];

const INPUT: Record<EditableField, string> = { title: "text", name: "text", date: "date", at: "time", minutes: "number" };

/**
 * A plan Ember offers: the title, then Approve all, Choose and Not now right away, then the steps as short lines.
 * Choose turns the lines into checkboxes, each with a small Edit, and Approve all becomes "Approve 2". The
 * choices go with the Approve tap only, and the server checks every step again before it runs.
 */
export function DraftCard({
  title,
  steps,
  busy,
  onApprove,
  onCancel,
}: {
  title: string;
  steps: DraftStepView[];
  busy: boolean;
  onApprove: (changes: DraftChanges) => void;
  onCancel: () => void;
}) {
  const [choosing, setChoosing] = useState(false);
  const [removed, setRemoved] = useState<Set<number>>(new Set());
  const [edits, setEdits] = useState<Record<string, Fields>>({});
  const [editing, setEditing] = useState<number | null>(null);
  const left = steps.length - removed.size;

  const setField = (i: number, f: EditableField, v: string) => setEdits((e) => ({ ...e, [String(i)]: { ...e[String(i)], [f]: f === "minutes" ? Number(v) : v } }));
  const toggle = (i: number) =>
    setRemoved((r) => {
      const next = new Set(r);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });

  return (
    <div className="w-full space-y-3 rounded-card border border-accent px-3 py-3">
      <div className="space-y-1">
        <p className="text-body font-semibold text-text">{title}</p>
        <p className="prewrap text-small text-muted">{steps.some((s, i) => s.calendar && !removed.has(i)) ? `${d.note}\n${d.calendarNote}` : d.note}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="min-h-11 rounded-pill molten px-4 label disabled:opacity-40"
          disabled={busy || left === 0}
          onClick={() => onApprove({ remove: [...removed], edits: Object.fromEntries(Object.entries(edits).filter(([k]) => !removed.has(Number(k)))) })}
        >
          {left === steps.length ? d.approveAll : d.approveSome(left)}
        </button>
        {!choosing && steps.length > 1 && (
          <button type="button" className="min-h-11 rounded-pill border border-line px-3 label text-text disabled:opacity-40" disabled={busy} onClick={() => setChoosing(true)}>
            {d.choose}
          </button>
        )}
        <button type="button" className="min-h-11 rounded-pill border border-line px-3 label text-text disabled:opacity-40" disabled={busy} onClick={onCancel}>
          {d.cancel}
        </button>
      </div>
      <ul className="flex flex-col">
        {steps.map((s, i) => {
          const gone = removed.has(i);
          const changed = edits[String(i)];
          const values = { ...s.fields, ...changed };
          const text = (
            <span className="min-w-0 flex-1">
              <span className={cx("block text-body", gone ? "text-muted line-through" : "text-text")}>{s.label}</span>
              {changed && !gone && <span className="block text-small text-accent">{Object.values(values).filter((v) => v !== "" && v !== undefined).join(", ")}</span>}
            </span>
          );
          return (
            <li key={i} className="border-t border-line first:border-t-0">
              {choosing ? (
                <div className="flex items-center gap-2">
                  <label className="flex min-h-11 min-w-0 flex-1 items-center gap-3 py-1">
                    <input
                      type="checkbox"
                      checked={!gone}
                      disabled={busy}
                      aria-label={d.include(s.label)}
                      onChange={() => {
                        toggle(i);
                        if (editing === i) setEditing(null);
                      }}
                      className="h-5 w-5 shrink-0 accent-accent"
                    />
                    {text}
                  </label>
                  {!gone && Object.keys(s.fields).length > 0 && (
                    <button
                      type="button"
                      className="flex size-11 shrink-0 items-center justify-center rounded-pill text-muted hover:text-text"
                      aria-label={d.edit(s.label)}
                      aria-expanded={editing === i}
                      disabled={busy}
                      onClick={() => setEditing(editing === i ? null : i)}
                    >
                      <Icon name="edit" size={18} />
                    </button>
                  )}
                </div>
              ) : (
                <div className="flex py-2">{text}</div>
              )}
              {choosing && editing === i && !gone && (
                <div className="mb-2 flex flex-col gap-2">
                  {(Object.keys(s.fields) as EditableField[]).map((f) => (
                    <label key={f} className="flex flex-col gap-1">
                      <span className="label text-muted">{d.fields[f]}</span>
                      <Input
                        type={INPUT[f]}
                        value={String(values[f] ?? "")}
                        min={f === "minutes" ? 10 : undefined}
                        max={f === "minutes" ? 480 : undefined}
                        onChange={(e) => setField(i, f, e.target.value)}
                      />
                    </label>
                  ))}
                  <button type="button" className="min-h-11 self-start rounded-pill border border-line px-3 label text-text" onClick={() => setEditing(null)}>
                    {d.done}
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
