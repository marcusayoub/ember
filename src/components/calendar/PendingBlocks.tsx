"use client";

import { useState, useTransition } from "react";
import { copy } from "@/copy";
import { approveProposalsAction, dismissProposalsAction } from "@/app/(app)/calendar/actions";

export type PendingBlock = { id: number; title: string; when: string };

/**
 * Time blocks waiting for approval, at the top of Tasks: one short line each with a checkbox, all ticked, and
 * one Approve button. Approve is the user's own tap, the only thing that writes them to Google Calendar.
 */
export function PendingBlocks({ blocks }: { blocks: PendingBlock[] }) {
  const [off, setOff] = useState<Set<number>>(new Set());
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const chosen = blocks.filter((b) => !off.has(b.id)).map((b) => b.id);
  const toggle = (id: number) =>
    setOff((o) => {
      const next = new Set(o);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  if (blocks.length === 0)
    return message ? (
      <p role="status" className="prewrap text-small text-accent">
        {message}
      </p>
    ) : null;

  return (
    <section aria-labelledby="pending-heading" className="space-y-3 rounded-card border border-accent px-3 py-3">
      <h2 id="pending-heading" className="text-body font-semibold text-text">
        {copy.calendar.waiting(blocks.length)}
      </h2>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="min-h-11 rounded-pill molten px-4 label disabled:opacity-40"
          disabled={pending || chosen.length === 0}
          onClick={() => start(async () => setMessage((await approveProposalsAction(chosen)).message))}
        >
          {chosen.length === blocks.length ? copy.calendar.approveAll : copy.calendar.approveSome(chosen.length)}
        </button>
        <button
          type="button"
          className="min-h-11 rounded-pill border border-line px-3 label text-text disabled:opacity-40"
          disabled={pending || chosen.length === 0}
          onClick={() =>
            start(async () => {
              await dismissProposalsAction(chosen);
              setMessage(null);
            })
          }
        >
          {copy.calendar.dismiss}
        </button>
      </div>
      <ul className="flex flex-col">
        {blocks.map((b) => (
          <li key={b.id} className="border-t border-line first:border-t-0">
            <label className="flex min-h-11 items-center gap-3 py-1">
              <input
                type="checkbox"
                checked={!off.has(b.id)}
                disabled={pending}
                aria-label={copy.calendar.include(b.title)}
                onChange={() => toggle(b.id)}
                className="h-5 w-5 shrink-0 accent-accent"
              />
              <span className="min-w-0 flex-1">
                <span className="block break-words text-body text-text">{b.title}</span>
                <span className="block text-small text-muted">{b.when}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      {message && (
        <p role="status" className="prewrap text-small text-text">
          {message}
        </p>
      )}
    </section>
  );
}
