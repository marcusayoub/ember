"use client";

import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";
import { copy } from "@/copy";
import { Button, Icon, Input, Notice } from "@/components/ui";
import { TickButton } from "@/components/ui/TickButton";
import { clearHabitTodayAction, logHabitAction } from "@/app/(app)/actions";

export interface HabitItem {
  id: number;
  name: string;
  kind: "yes_no" | "measured";
  unit: string | null;
  target: number;
  amount: number;
  complete: boolean;
  current: number;
  best: number;
  unitLabel: "days" | "weeks";
  week: { completions: number; required: number } | null;
}

type Change = { id: number; amount?: number; clear?: boolean };

function apply(items: HabitItem[], c: Change): HabitItem[] {
  return items.map((h) => {
    if (h.id !== c.id) return h;
    if (c.clear) return { ...h, amount: 0, complete: false, current: h.complete ? Math.max(0, h.current - 1) : h.current };
    const amount = h.kind === "yes_no" ? 1 : h.amount + (c.amount ?? 0);
    const complete = amount >= h.target;
    return { ...h, amount, complete, current: complete && !h.complete ? h.current + 1 : h.current };
  });
}

export function HabitList({ habits }: { habits: HabitItem[] }) {
  const [optimistic, change] = useOptimistic(habits, apply);
  const [, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<number | null>(null);

  const send = (c: Change, call: () => Promise<{ error?: string }>) => {
    setError(null);
    startTransition(async () => {
      change(c);
      const res = await call().catch(() => ({ error: copy.app.saveFailed }));
      if (res.error) setError(res.error);
    });
  };

  if (optimistic.length === 0) {
    return (
      <div className="flex items-center justify-between gap-3 py-2 text-muted">
        <span>{copy.home.noHabits}</span>
        <Link href="/habits/new" className="label text-text underline underline-offset-4">
          {copy.home.addHabit}
        </Link>
      </div>
    );
  }

  return (
    <div>
      {error && <Notice tone="alert">{error}</Notice>}
      <ul>
        {optimistic.map((h) => (
          <li key={h.id} className="border-b border-line">
            <div className="flex h-12 items-center gap-2">
              <TickButton
                done={h.complete}
                label={h.complete ? copy.habits.undoToday(h.name) : h.kind === "measured" ? copy.habits.addAmount(h.name) : copy.habits.complete(h.name)}
                onClick={() => {
                  if (h.complete) send({ id: h.id, clear: true }, () => clearHabitTodayAction(h.id));
                  else if (h.kind === "measured") setOpen(open === h.id ? null : h.id);
                  else send({ id: h.id }, () => logHabitAction(h.id));
                }}
              />
              <Link href={`/habits/${h.id}`} className={`clip-fade min-w-0 flex-1 ${h.complete ? "text-muted" : "text-text"}`}>
                {h.name}
              </Link>
              <span className="flex shrink-0 flex-col items-end text-right text-small leading-tight text-muted">
                {h.kind === "measured" && !h.complete && <span className="text-text">{copy.habits.progress(h.amount, h.target, h.unit ?? "")}</span>}
                {h.kind !== "measured" && h.week && <span className="text-text">{copy.habits.weekProgress(h.week.completions, h.week.required)}</span>}
                <span>{copy.habits.streak(h.current, h.best, h.unitLabel)}</span>
              </span>
            </div>
            {open === h.id && (
              <form
                className="flex items-end gap-2 pb-3 pl-12"
                onSubmit={(e) => {
                  e.preventDefault();
                  const value = Number(new FormData(e.currentTarget).get("amount"));
                  if (!(value > 0)) return;
                  setOpen(null);
                  send({ id: h.id, amount: value }, () => logHabitAction(h.id, value));
                }}
              >
                <label className="flex flex-1 flex-col gap-1">
                  <span className="label text-muted">{`${copy.habits.amountLabel} ${h.unit ?? ""}`}</span>
                  <Input name="amount" type="number" inputMode="decimal" min="0" step="any" autoFocus required />
                </label>
                <Button type="submit" variant="primary" aria-label={copy.habits.addAmount(h.name)}>
                  <Icon name="plus" size={18} />
                  {copy.app.add}
                </Button>
              </form>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
