"use client";

import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";
import { copy } from "@/copy";
import { Button, Icon, Input, Tag } from "@/components/ui";
import { TickButton } from "@/components/ui/TickButton";
import { useToast } from "@/components/ui/Toast";
import { clearHabitTodayAction, logHabitAction } from "@/app/(app)/actions";

export interface HabitItem {
  id: number;
  name: string;
  note: string | null;
  /** Null is No group. */
  groupId: number | null;
  kind: "yes_no" | "measured";
  unit: string | null;
  target: number;
  frequency: "daily" | "weekly";
  timesPerWeek: number | null;
  amount: number;
  complete: boolean;
  current: number;
  best: number;
  unitLabel: "days" | "weeks";
  week: { completions: number; required: number } | null;
  /** Due today: in effect, not paused, not archived. */
  due: boolean;
  paused: boolean;
  archived: boolean;
}

export interface GroupItem {
  id: number;
  name: string;
  /** Habits in the group, archived ones too. */
  count: number;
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

/** Habits grouped under their group's heading in the user's order, No group last. Groups with nothing to show are left out. */
export function bySection<T extends { groupId: number | null }>(groups: Array<{ id: number; name: string }>, items: T[]) {
  const sections = groups.map((g) => ({ id: g.id as number | null, name: g.name, items: items.filter((h) => h.groupId === g.id) }));
  const known = new Set(groups.map((g) => g.id));
  sections.push({ id: null, name: copy.habits.noGroup, items: items.filter((h) => h.groupId === null || !known.has(h.groupId)) });
  return sections.filter((s) => s.items.length > 0);
}

/**
 * Today's habits, by group. A tap anywhere on a row ticks it or takes the tick back; a measured habit opens its
 * amount box. Ticks show at once with the count and bar above, and save in the background; a failed save rolls back
 * and a toast names the habit.
 */
export function HabitList({ habits, groups, date, hasHabits, onAdd }: { habits: HabitItem[]; groups: GroupItem[]; date: string; hasHabits: boolean; onAdd?: () => void }) {
  const [optimistic, change] = useOptimistic(habits, apply);
  const [, startTransition] = useTransition();
  const toast = useToast();
  const [open, setOpen] = useState<number | null>(null);

  const send = (h: HabitItem, c: Change, call: () => Promise<{ error?: string }>) =>
    startTransition(async () => {
      change(c);
      const res = await call().catch(() => ({ error: copy.app.saveFailed }));
      if (res.error) toast({ message: res.error === copy.app.saveFailed ? copy.app.saveFailedNamed(h.name) : res.error, tone: "alert" });
    });

  const done = optimistic.filter((h) => h.complete).length;
  const due = optimistic.length;

  // The all done moment plays when the last habit is ticked here, not when a page opens already done.
  const allDone = due > 0 && done === due;
  const [celebrate, setCelebrate] = useState(0);
  const [wasDone, setWasDone] = useState(allDone);
  if (allDone !== wasDone) {
    setWasDone(allDone);
    if (allDone) setCelebrate(celebrate + 1);
  }
  const playing = celebrate > 0 && allDone;
  const sections = bySection(groups, optimistic);

  return (
    <section aria-labelledby="habits-heading" className="flex flex-col gap-1">
      <h2 id="habits-heading" className="label text-muted">
        {date}
      </h2>
      {due > 0 && (
        <>
          <div className="flex items-end justify-between gap-3">
            <p className="heading text-display font-extrabold tabular-nums" aria-hidden="true">
              {copy.habits.count(done, due)}
            </p>
            {allDone && (
              <span key={celebrate} className={`label mb-2 flex items-center gap-1 text-accent ${playing ? "stamp-in" : ""}`}>
                <Icon name="check" size={14} strokeWidth={3} />
                {copy.habits.allDone}
              </span>
            )}
          </div>
          <p className="sr-only">{copy.habits.countLong(done, due)}</p>
          <div
            role="progressbar"
            aria-label={copy.habits.progressLabel}
            aria-valuemin={0}
            aria-valuemax={due}
            aria-valuenow={done}
            aria-valuetext={copy.habits.countLong(done, due)}
            className="relative h-1.5 overflow-hidden rounded-pill bg-line"
          >
            <span className={`motion-base absolute inset-y-0 left-0 rounded-pill bg-accent transition-[width] ${allDone ? "glow" : ""}`} style={{ width: `${(done / due) * 100}%` }} />
            {/* A light runs across the bar as the day completes. */}
            {playing && (
              <span key={celebrate} aria-hidden="true" className="pointer-events-none absolute inset-0">
                <span className="run-across block h-full w-full bg-text" />
              </span>
            )}
          </div>
        </>
      )}
      <p className="sr-only" role="status">
        {allDone ? copy.habits.allDoneLong(due) : ""}
      </p>

      {due === 0 &&
        (hasHabits ? (
          <p className="py-3 text-muted">{copy.habits.noneDue}</p>
        ) : (
          <div className="flex items-center justify-between gap-3 py-3 text-muted">
            <span>{copy.home.noHabits}</span>
            {onAdd ? (
              <button type="button" onClick={onAdd} className="label flex h-11 items-center text-text underline underline-offset-4">
                {copy.home.addHabit}
              </button>
            ) : (
              <Link href="/habits/new" className="label text-text underline underline-offset-4">
                {copy.home.addHabit}
              </Link>
            )}
          </div>
        ))}

      {sections.map((s, si) => (
        <div key={s.id ?? "none"} className="pt-4">
          <h3 className="label pb-1 text-muted">{s.name}</h3>
          <ul className="border-t border-line">
            {s.items.map((h, i) => (
              <li key={h.id} className={`border-b border-line ${playing ? "row-flash" : ""}`} style={playing ? { animationDelay: `${180 + (si * 3 + i) * 60}ms` } : undefined}>
                {/* The tick's hit area stretches over the whole row, so a tap anywhere on it counts. */}
                <div className="relative flex min-h-12 items-center gap-2 py-1">
                  <TickButton
                    done={h.complete}
                    className="before:absolute before:inset-0 before:content-['']"
                    label={h.complete ? copy.habits.undoToday(h.name) : h.kind === "measured" ? copy.habits.addAmount(h.name) : copy.habits.complete(h.name)}
                    onClick={() => {
                      if (h.complete) send(h, { id: h.id, clear: true }, () => clearHabitTodayAction(h.id));
                      else if (h.kind === "measured") setOpen(open === h.id ? null : h.id);
                      else send(h, { id: h.id }, () => logHabitAction(h.id));
                    }}
                  />
                  <span className="flex min-w-0 flex-1 flex-col break-words">
                    <span className={`motion-base transition-colors ${h.complete ? "text-muted" : "text-text"}`}>{h.name}</span>
                    {h.note && <span className="text-small text-muted">{h.note}</span>}
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1 text-right text-small leading-tight">
                    {h.kind === "measured" && !h.complete && <span>{copy.habits.progress(h.amount, h.target, h.unit ?? "")}</span>}
                    {h.kind !== "measured" && h.week && <span>{copy.habits.weekProgress(h.week.completions, h.week.required)}</span>}
                    {h.current >= 2 && (
                      <Tag tone="accent">
                        <span className="sr-only">{copy.habits.streakWord} </span>
                        {copy.habits.streakShort(h.current, h.unitLabel)}
                      </Tag>
                    )}
                  </span>
                </div>
                {open === h.id && (
                  <form
                    className="rise-in flex items-end gap-2 pb-3 pl-12"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const value = Number(new FormData(e.currentTarget).get("amount"));
                      if (!(value > 0)) return;
                      setOpen(null);
                      send(h, { id: h.id, amount: value }, () => logHabitAction(h.id, value));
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
      ))}
    </section>
  );
}
