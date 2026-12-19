"use client";

import { useState, useTransition } from "react";
import { copy } from "@/copy";
import { formatShortDate } from "@/domain/dates";
import { Button, Input, Notice } from "@/components/ui";
import { TickButton } from "@/components/ui/TickButton";
import { archiveHabitAction, pauseHabitAction, setHabitDayAction } from "@/app/(app)/actions";

export function PauseArchive({ habitId, paused, archived }: { habitId: number; paused: boolean; archived: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const call = (fn: () => Promise<{ error?: string }>) =>
    start(async () => {
      const r = await fn();
      setError(r.error ?? null);
    });
  return (
    <div className="flex flex-wrap gap-2">
      <Button disabled={pending} onClick={() => call(() => pauseHabitAction(habitId, !paused))}>
        {paused ? copy.habits.resume : copy.habits.pause}
      </Button>
      <Button disabled={pending} onClick={() => call(() => archiveHabitAction(habitId, !archived))}>
        {archived ? copy.habits.resume : copy.habits.archive}
      </Button>
      {error && <Notice tone="alert">{error}</Notice>}
    </div>
  );
}

export interface PastDay {
  date: string;
  amount: number;
  complete: boolean;
}

/** Edit the last 7 days. Yes/no days toggle; measured days take an exact total. */
export function PastDays({ habitId, days, kind, unit }: { habitId: number; days: PastDay[]; kind: "yes_no" | "measured"; unit: string | null }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const save = (date: string, amount: number) =>
    start(async () => {
      const r = await setHabitDayAction(habitId, date, amount);
      setError(r.error ?? null);
    });
  return (
    <div className="flex flex-col gap-2">
      {error && <Notice tone="alert">{error}</Notice>}
      <ul className="grid grid-cols-1 gap-px bg-line sm:grid-cols-7">
        {days.map((d) => (
          <li key={d.date} className="flex items-center justify-between gap-2 bg-surface px-2 py-1 sm:flex-col sm:py-2">
            <span className="label text-muted">{formatShortDate(d.date)}</span>
            {kind === "yes_no" ? (
              <TickButton
                done={d.complete}
                disabled={pending}
                label={d.complete ? copy.habits.doneOn(formatShortDate(d.date)) : copy.habits.notDoneOn(formatShortDate(d.date))}
                onClick={() => save(d.date, d.complete ? 0 : 1)}
              />
            ) : (
              <form
                className="flex items-center gap-1"
                onSubmit={(e) => {
                  e.preventDefault();
                  save(d.date, Number(new FormData(e.currentTarget).get("amount") || 0));
                }}
              >
                <label className="sr-only" htmlFor={`amt-${d.date}`}>{`${copy.habits.amountLabel} ${unit ?? ""} ${formatShortDate(d.date)}`}</label>
                <Input id={`amt-${d.date}`} name="amount" type="number" min="0" step="any" defaultValue={d.amount || ""} className="w-20" />
                <Button type="submit" disabled={pending} className="px-2">
                  {copy.app.save}
                </Button>
              </form>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
