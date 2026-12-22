"use client";

import { useOptimistic, useTransition } from "react";
import { copy } from "@/copy";
import { formatShortDate } from "@/domain/dates";
import { Button, Input } from "@/components/ui";
import { useToast } from "@/components/ui/Toast";
import { TickButton } from "@/components/ui/TickButton";
import { archiveHabitAction, pauseHabitAction, setHabitDayAction } from "@/app/(app)/actions";

/** Pause and archive switch at once and save in the background; a failed save rolls back with a toast. */
export function PauseArchive({ habitId, paused, archived }: { habitId: number; paused: boolean; archived: boolean }) {
  const [state, set] = useOptimistic({ paused, archived }, (s, patch: Partial<{ paused: boolean; archived: boolean }>) => ({ ...s, ...patch }));
  const [, start] = useTransition();
  const toast = useToast();
  const call = (patch: Partial<{ paused: boolean; archived: boolean }>, fn: () => Promise<{ error?: string }>) =>
    start(async () => {
      set(patch);
      const r = await fn().catch(() => ({ error: copy.app.saveFailed }));
      if (r.error) toast({ message: r.error, tone: "alert" });
    });
  return (
    <div className="flex flex-wrap gap-2">
      <Button onClick={() => call({ paused: !state.paused }, () => pauseHabitAction(habitId, !state.paused))}>{state.paused ? copy.habits.resume : copy.habits.pause}</Button>
      <Button onClick={() => call({ archived: !state.archived }, () => archiveHabitAction(habitId, !state.archived))}>{state.archived ? copy.habits.resume : copy.habits.archive}</Button>
    </div>
  );
}

export interface PastDay {
  date: string;
  amount: number;
  complete: boolean;
}

/** Edit the last 7 days. Yes/no days toggle; measured days take an exact total. */
export function PastDays({ habitId, days: given, kind, unit }: { habitId: number; days: PastDay[]; kind: "yes_no" | "measured"; unit: string | null }) {
  // Yes or no days switch at once; a failed save rolls back with a toast naming the day.
  const [days, set] = useOptimistic(given, (list, c: { date: string; amount: number }) => list.map((d) => (d.date === c.date ? { ...d, amount: c.amount, complete: c.amount > 0 } : d)));
  const [pending, start] = useTransition();
  const toast = useToast();
  const save = (date: string, amount: number) =>
    start(async () => {
      if (kind === "yes_no") set({ date, amount });
      const r = await setHabitDayAction(habitId, date, amount).catch(() => ({ error: copy.app.saveFailed }));
      if (r.error) toast({ message: r.error === copy.app.saveFailed ? copy.app.saveFailedNamed(formatShortDate(date)) : r.error, tone: "alert" });
    });
  return (
    <div className="flex flex-col gap-2">
      <ul className="grid grid-cols-1 gap-px bg-line sm:grid-cols-7">
        {days.map((d) => (
          <li key={d.date} className="flex items-center justify-between gap-2 rounded-check bg-surface px-2 py-1 sm:flex-col sm:py-2">
            <span className="label text-muted">{formatShortDate(d.date)}</span>
            {kind === "yes_no" ? (
              <TickButton
                done={d.complete}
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
