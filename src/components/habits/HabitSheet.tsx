"use client";

import Link from "next/link";
import { useActionState, useEffect, useId, useRef, useState, useTransition } from "react";
import { copy } from "@/copy";
import { Button, Field, Icon, Input, Notice, Select } from "@/components/ui";
import { Sheet } from "@/components/ui/Sheet";
import { useToast } from "@/components/ui/Toast";
import { type ActionResult, addHabitAction, archiveHabitAction, pauseHabitAction, updateHabitAction } from "@/app/(app)/actions";
import type { GroupItem, HabitItem } from "./HabitList";

const s = copy.habits.sheet;
const SUGGEST_AFTER_MS = 500;
const SUGGEST_MIN_CHARS = 3;

/**
 * Add or change a habit. Only the name is needed: a new habit is daily, yes or no, unless More options says
 * otherwise. While a new name is typed, Ember's model suggests one of the user's groups and it shows already
 * picked; a tap on another chip changes it, and a slow or failed suggestion just leaves none picked. Saving never
 * waits for it. Editing adds Pause, Archive and the past days page.
 */
export function HabitSheet({ habit, groups, onClose }: { habit?: HabitItem; groups: GroupItem[]; onClose: () => void }) {
  const editing = Boolean(habit);
  const action = habit ? updateHabitAction.bind(null, habit.id) : addHabitAction;
  const [state, formAction, pending] = useActionState<ActionResult, FormData>(action, {});
  const [name, setName] = useState(habit?.name ?? "");
  const [group, setGroup] = useState<number | null>(habit ? habit.groupId : null);
  // Once the user picks a chip, a suggestion never overrides it.
  const [picked, setPicked] = useState(editing);
  const [suggested, setSuggested] = useState<number | null>(null);
  const [more, setMore] = useState(Boolean(habit && (habit.note || habit.kind === "measured" || habit.frequency === "weekly")));
  const [kind, setKind] = useState(habit?.kind ?? "yes_no");
  const [frequency, setFrequency] = useState(habit?.frequency ?? "daily");
  const ids = { name: useId(), group: useId(), more: useId() };
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    if (state.ok) close.current();
  }, [state]);

  // Ask for a group a moment after typing stops; a newer name cancels the older question.
  useEffect(() => {
    const q = name.trim();
    if (editing || picked || q.length < SUGGEST_MIN_CHARS) return;
    const ask = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch("/api/habits/suggest-group", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ name: q }),
          signal: ask.signal,
        });
        if (!res.ok) return;
        const data = (await res.json()) as { group?: string | null };
        const match = groups.find((g) => g.name === data.group) ?? null;
        setSuggested(match?.id ?? null);
        setGroup(match?.id ?? null);
      } catch {
        // No suggestion: nothing is picked, and saving still works.
      }
    }, SUGGEST_AFTER_MS);
    return () => {
      clearTimeout(timer);
      ask.abort();
    };
  }, [name, editing, picked, groups]);

  const suggestedName = suggested !== null && suggested === group && !picked ? groups.find((g) => g.id === suggested)?.name : undefined;

  return (
    <Sheet title={editing ? s.editTitle : s.addTitle} onClose={onClose}>
      <form action={formAction} className="flex flex-col gap-4">
        <Field label={copy.habits.name} htmlFor={ids.name}>
          <Input
            id={ids.name}
            name="name"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              // A suggestion for a name that is gone goes with it.
              if (!picked && e.target.value.trim().length < SUGGEST_MIN_CHARS) {
                setGroup(null);
                setSuggested(null);
              }
            }}
            required
            maxLength={80}
            autoFocus={!editing}
            autoComplete="off"
          />
        </Field>

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-3">
            <span id={ids.group} className="label text-muted">
              {copy.habits.group}
            </span>
            {suggestedName && <span className="label text-accent">{s.suggested}</span>}
          </div>
          <div role="group" aria-labelledby={ids.group} className="flex flex-wrap gap-2">
            {groups.map((g) => {
              const on = group === g.id;
              return (
                <button
                  key={g.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    setPicked(true);
                    setGroup(on ? null : g.id);
                  }}
                  className={`motion-fast flex h-11 items-center rounded-pill border px-4 transition-colors ${on ? "border-transparent molten font-semibold" : "border-line text-text hover:border-muted"}`}
                >
                  {g.name}
                </button>
              );
            })}
          </div>
          <p className="text-small text-muted">{s.groupHint}</p>
          {/* Read out when a suggestion lands. */}
          <p aria-live="polite" className="sr-only">
            {suggestedName ? s.suggestedLong(suggestedName) : ""}
          </p>
          {/* Empty means No group. */}
          <input type="hidden" name="groupId" value={group ?? ""} />
        </div>

        <button type="button" aria-expanded={more} aria-controls={ids.more} onClick={() => setMore(!more)} className="label flex h-11 w-fit items-center gap-2 text-muted hover:text-text">
          <Icon name="forward" size={16} className={`motion-base transition-transform ${more ? "rotate-90" : ""}`} />
          {s.more}
        </button>
        {/* Hidden, not removed, so a closed section still sends the habit's current type and schedule. */}
        <div id={ids.more} hidden={!more} className="flex flex-col gap-4">
          <Field label={copy.habits.note} htmlFor={`${ids.more}-note`} hint={copy.habits.noteHint}>
            <Input id={`${ids.more}-note`} name="note" defaultValue={habit?.note ?? ""} maxLength={140} autoComplete="off" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={copy.habits.kind} htmlFor={`${ids.more}-kind`}>
              <Select id={`${ids.more}-kind`} name="kind" value={kind} onChange={(e) => setKind(e.target.value as "yes_no" | "measured")}>
                <option value="yes_no">{copy.habits.yesNo}</option>
                <option value="measured">{copy.habits.measured}</option>
              </Select>
            </Field>
            <Field label={copy.habits.frequency} htmlFor={`${ids.more}-frequency`}>
              <Select id={`${ids.more}-frequency`} name="frequency" value={frequency} onChange={(e) => setFrequency(e.target.value as "daily" | "weekly")}>
                <option value="daily">{copy.habits.daily}</option>
                <option value="weekly">{copy.habits.timesPerWeek}</option>
              </Select>
            </Field>
            {kind === "measured" && (
              <>
                <Field label={copy.habits.target} htmlFor={`${ids.more}-target`}>
                  <Input id={`${ids.more}-target`} name="target" type="number" inputMode="decimal" min="0.1" step="any" defaultValue={habit?.kind === "measured" ? habit.target : ""} required />
                </Field>
                <Field label={copy.habits.unit} htmlFor={`${ids.more}-unit`}>
                  <Input id={`${ids.more}-unit`} name="unit" defaultValue={habit?.unit ?? ""} required maxLength={30} />
                </Field>
              </>
            )}
            {frequency === "weekly" && (
              <Field label={copy.habits.timesPerWeek} htmlFor={`${ids.more}-times`}>
                <Select id={`${ids.more}-times`} name="timesPerWeek" defaultValue={String(habit?.timesPerWeek ?? 3)}>
                  {[1, 2, 3, 4, 5, 6].map((n) => (
                    <option key={n} value={n}>
                      {copy.habits.perWeek(n)}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
          </div>
          {editing && <Notice>{copy.habits.versionNote}</Notice>}
        </div>

        {state.error && <Notice tone="alert">{state.error}</Notice>}
        <Button type="submit" variant="primary" disabled={pending} className="w-full">
          {pending ? copy.app.saving : editing ? s.save : s.add}
        </Button>
      </form>

      {habit && <HabitExtras habit={habit} onDone={onClose} />}
    </Sheet>
  );
}

/** Pause or resume, archive, and the page for the past 7 days. Archiving closes the sheet: the habit leaves the list. */
function HabitExtras({ habit, onDone }: { habit: HabitItem; onDone: () => void }) {
  const [busy, start] = useTransition();
  const [paused, setPaused] = useState(habit.paused);
  const toast = useToast();
  const call = (fn: () => Promise<ActionResult>, after?: () => void) =>
    start(async () => {
      const res = await fn().catch(() => ({ error: copy.app.saveFailed }));
      if (res.error) toast({ message: res.error, tone: "alert" });
      else after?.();
    });
  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
      <Button type="button" disabled={busy} onClick={() => call(() => pauseHabitAction(habit.id, !paused), () => setPaused(!paused))}>
        {paused ? copy.habits.resume : copy.habits.pause}
      </Button>
      <Button type="button" disabled={busy} onClick={() => call(() => archiveHabitAction(habit.id, true), onDone)}>
        {copy.habits.archive}
      </Button>
      <Link href={`/habits/${habit.id}`} className="label ml-auto flex h-11 items-center text-muted underline underline-offset-4 hover:text-text">
        {s.pastDays}
      </Link>
    </div>
  );
}
