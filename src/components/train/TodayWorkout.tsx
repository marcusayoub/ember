"use client";

import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";
import { copy } from "@/copy";
import { logRoutineAction, unlogRoutineAction } from "@/app/(app)/train/actions";
import { Button, Icon, Notice } from "@/components/ui";

export interface TodayRoutine {
  id: number;
  name: string;
  details: string;
  logged: boolean;
  /** Changed for today by a plan, so all of it shows. */
  changed?: boolean;
}

/** A workout planned for today on its own, not from a saved workout. */
export interface OwnPlan {
  id: number;
  details: string;
}

function ChangedDetails({ details }: { details: string }) {
  return (
    <>
      <p className="label text-accent">{copy.train.changedForToday}</p>
      <p className="prewrap text-small text-muted">{details.trim()}</p>
    </>
  );
}

/**
 * Today's planned saved workouts, each logged with one tap and no sets. Tapping Logged takes it back off
 * today; either way the toast offers Undo.
 */
export function TodayWorkout({ routines, ownPlans = [], hasSaved }: { routines: TodayRoutine[]; ownPlans?: OwnPlan[]; hasSaved: boolean }) {
  const [items, mark] = useOptimistic(routines, (list, change: { id: number; logged: boolean }) => list.map((r) => (r.id === change.id ? { ...r, logged: change.logged } : r)));
  const [, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const toggle = (id: number, logged: boolean) => {
    setError(null);
    start(async () => {
      mark({ id, logged });
      const res = await (logged ? logRoutineAction(id) : unlogRoutineAction(id)).catch(() => ({ error: copy.app.saveFailed }));
      if (res.error) setError(res.error);
    });
  };

  const own =
    ownPlans.length > 0 ? (
      <ul>
        {ownPlans.map((p) => (
          <li key={p.id} className="border-b border-line py-2">
            <p className="text-body text-text">{copy.train.plannedWorkout}</p>
            <ChangedDetails details={p.details} />
          </li>
        ))}
      </ul>
    ) : null;

  if (!hasSaved) {
    return (
      <div className="space-y-2">
        {own}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="prewrap text-small text-muted">{copy.train.noSaved}</p>
          <Link href="/train/routines/new" className="label inline-flex h-11 items-center text-text underline underline-offset-4">
            {copy.train.newSaved}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {error && <Notice tone="alert">{error}</Notice>}
      {items.length === 0 && ownPlans.length === 0 && <p className="text-body text-muted">{copy.train.restDay}</p>}
      {own}
      <ul>
        {items.map((r) => (
          <li key={r.id} className="flex items-center justify-between gap-3 border-b border-line py-2">
            <div className="min-w-0">
              <p className="text-body text-text">{r.name}</p>
              {r.changed ? <ChangedDetails details={r.details} /> : r.details.trim() && <p className="clip-fade text-small text-muted">{r.details.trim().split("\n")[0]}</p>}
            </div>
            {r.logged ? (
              <Button variant="done" aria-label={copy.train.unlogLabel(r.name)} onClick={() => toggle(r.id, false)} className="shrink-0">
                <Icon name="check" size={16} strokeWidth={3} />
                {copy.train.loggedToday}
              </Button>
            ) : (
              <Button variant="primary" aria-label={copy.train.logItLabel(r.name)} onClick={() => toggle(r.id, true)} className="shrink-0">
                {copy.train.logIt}
              </Button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
