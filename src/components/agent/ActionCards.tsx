"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { approveProposalAction, dismissProposalAction } from "@/app/(app)/calendar/actions";
import { copy } from "@/copy";
import { cx } from "@/components/ui";
import { Icon, type IconName } from "@/components/ui/Icon";
import type { ActionCard, CardKind } from "@/domain/actionCards";
import { isAppHref } from "@/domain/replyBlocks";

const ICON: Record<CardKind, IconName> = {
  habit: "habits",
  task: "tasks",
  workout: "train",
  routine: "train",
  exercise: "train",
  goal: "goals",
  milestone: "goals",
  library: "library",
  journal: "journal",
  calendar: "calendar",
  category: "tasks",
  group: "habits",
  checkin: "check",
  memory: "memory",
  health: "heart",
  settings: "settings",
  format: "tasks",
  saved: "check",
};

/**
 * What Ember saved, one card each: the kind's icon, what changed, the item, a detail and Edit. Undone cards are
 * struck through, with no Edit. A time block still waiting for approval also gets Approve and Dismiss, right here.
 */
export function ActionCards({ cards, undone, onNavigate }: { cards: ActionCard[]; undone: boolean; onNavigate: () => void }) {
  return (
    <ul className="space-y-2">
      {cards.map((c, i) => (
        <li key={i} className="space-y-3 rounded-field border border-line bg-surface p-3">
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className={cx("flex h-10 w-10 shrink-0 items-center justify-center rounded-check bg-raised", c.removed || undone ? "text-muted" : "text-accent")}
            >
              <Icon name={c.removed ? "trash" : ICON[c.kind]} size={20} />
            </span>
            <div className={cx("min-w-0 flex-1", undone && "text-muted line-through")}>
              {c.action && <p className="label text-muted">{c.action}</p>}
              <p className={cx("break-words text-body font-semibold", undone ? "text-muted" : "text-text")}>{c.title}</p>
              {c.detail && <p className="break-words text-small text-muted">{c.detail}</p>}
            </div>
            {c.href && !undone && isAppHref(c.href) && (
              <Link
                href={c.href}
                onClick={onNavigate}
                aria-label={copy.ember.cards.editLabel(c.title)}
                className="motion-fast inline-flex min-h-11 shrink-0 items-center gap-2 rounded-pill border border-line px-3 label text-text transition-colors hover:border-text"
              >
                <Icon name="edit" size={14} />
                {copy.ember.cards.edit}
              </Link>
            )}
          </div>
          {c.proposalId !== undefined && !undone && <ProposalButtons id={c.proposalId} />}
        </li>
      ))}
    </ul>
  );
}

/** The user's own tap on a waiting time block. Approve is the only thing that writes it to Google Calendar. */
function ProposalButtons({ id }: { id: number }) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  if (result?.ok)
    return (
      <p role="status" className="prewrap text-small text-accent">
        {result.message}
      </p>
    );
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="min-h-11 rounded-pill molten px-4 label disabled:opacity-40"
          disabled={pending}
          onClick={() => start(async () => setResult(await approveProposalAction(id)))}
        >
          {copy.calendar.approve}
        </button>
        <button
          type="button"
          className="min-h-11 rounded-pill border border-line px-3 label text-text disabled:opacity-40"
          disabled={pending}
          onClick={() =>
            start(async () => {
              await dismissProposalAction(id);
              setResult({ ok: true, message: copy.calendar.dismissed });
            })
          }
        >
          {copy.calendar.dismiss}
        </button>
      </div>
      {result && (
        <p role="status" className="prewrap text-small text-text">
          {result.message}
        </p>
      )}
    </div>
  );
}
