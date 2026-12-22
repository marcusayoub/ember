"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { copy, formatWeekdays } from "@/copy";
import { dayOfWeek, formatDate } from "@/domain/dates";
import { MUSCLE_GROUPS } from "@/domain/training";
import { createExerciseAction, deleteWorkoutAction, lastSessionAction, saveWorkoutAction } from "@/app/(app)/train/actions";
import { Button, cx, Field, Icon, Input, Notice, Panel, Select, Textarea } from "@/components/ui";
import { ShinyButton } from "@/components/ui/shiny-button";

export interface ExerciseOption {
  id: number;
  name: string;
  muscleGroup: string;
  isBodyweight: boolean;
}

interface SetRow {
  reps: string;
  weight: string;
  isWarmup: boolean;
}

interface ExerciseBlock {
  key: number;
  exercise: ExerciseOption;
  sets: SetRow[];
  last?: { date: string; sets: Array<{ reps: number; weight: number; isWarmup: boolean }> } | null;
}

export interface RoutineOption {
  id: number;
  name: string;
  details: string;
  days: number[];
}

let keySeq = 0;

/** The saved workout usually done on a date's weekday, if exactly one is. */
function plannedFor(routines: RoutineOption[], date: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const day = dayOfWeek(date);
  const on = routines.filter((r) => r.days.includes(day));
  return on.length === 1 ? on[0]!.id : null;
}

export function WorkoutForm({
  workoutId,
  initial,
  catalog: initialCatalog,
  routines,
  unit,
}: {
  workoutId: number | null;
  initial: { date: string; notes: string; routineId: number | null; exercises: Array<{ exercise: ExerciseOption; sets: Array<{ reps: number; weight: number; isWarmup: boolean }> }> };
  catalog: ExerciseOption[];
  routines: RoutineOption[];
  unit: "kg" | "lb";
}) {
  const router = useRouter();
  const [catalog, setCatalog] = useState(initialCatalog);
  const [date, setDate] = useState(initial.date);
  const [notes, setNotes] = useState(initial.notes);
  // A new workout starts on the day's planned saved workout and follows the date until one is picked.
  const [routineId, setRoutineId] = useState<number | null>(workoutId ? initial.routineId : (initial.routineId ?? plannedFor(routines, initial.date)));
  const [picked, setPicked] = useState(workoutId !== null || initial.routineId !== null);
  const routine = routines.find((r) => r.id === routineId) ?? null;
  const [blocks, setBlocks] = useState<ExerciseBlock[]>(() =>
    initial.exercises.map((e) => ({ key: ++keySeq, exercise: e.exercise, sets: e.sets.map((s) => ({ reps: String(s.reps), weight: String(s.weight), isWarmup: s.isWarmup })) })),
  );
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [newGroup, setNewGroup] = useState<string>(MUSCLE_GROUPS[0]);
  const [newBodyweight, setNewBodyweight] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return catalog.filter((c) => c.name.toLowerCase().includes(q)).slice(0, 6);
  }, [catalog, query]);

  const addExercise = async (ex: ExerciseOption) => {
    const key = ++keySeq;
    setBlocks((b) => [...b, { key, exercise: ex, sets: [{ reps: "", weight: ex.isBodyweight ? "0" : "", isWarmup: false }] }]);
    setQuery("");
    setCreating(false);
    const last = await lastSessionAction(ex.id, date, workoutId).catch(() => null);
    setBlocks((b) =>
      b.map((x) => {
        if (x.key !== key) return x;
        // Start from the last session's first working set, so a repeat takes one tap.
        const firstWorking = last?.sets.find((s) => !s.isWarmup);
        const sets = firstWorking && x.sets.length === 1 && !x.sets[0]?.reps ? [{ reps: String(firstWorking.reps), weight: String(firstWorking.weight), isWarmup: false }] : x.sets;
        return { ...x, last, sets };
      }),
    );
  };

  const createAndAdd = async () => {
    const name = query.trim();
    if (!name) return;
    const res = await createExerciseAction(name, newGroup, newBodyweight);
    if ("exercise" in res && res.exercise) {
      setCatalog((c) => [...c, res.exercise]);
      void addExercise(res.exercise);
    }
  };

  const updateSet = (key: number, i: number, patch: Partial<SetRow>) =>
    setBlocks((b) => b.map((x) => (x.key === key ? { ...x, sets: x.sets.map((s, j) => (j === i ? { ...s, ...patch } : s)) } : x)));

  const addSet = (key: number) =>
    setBlocks((b) =>
      b.map((x) => {
        if (x.key !== key) return x;
        const prev = x.sets[x.sets.length - 1] ?? { reps: "", weight: "", isWarmup: false };
        return { ...x, sets: [...x.sets, { ...prev, isWarmup: false }] };
      }),
    );

  const removeSet = (key: number, i: number) =>
    setBlocks((b) => b.map((x) => (x.key === key ? { ...x, sets: x.sets.filter((_, j) => j !== i) } : x)).filter((x) => x.sets.length > 0));

  const save = () => {
    const exercises = blocks
      .map((b) => ({
        exerciseId: b.exercise.id,
        sets: b.sets
          .filter((s) => s.reps.trim() !== "")
          .map((s) => ({ reps: Math.max(0, Math.round(Number(s.reps))), weight: Math.max(0, Number(s.weight || 0)), isWarmup: s.isWarmup })),
      }))
      .filter((e) => e.sets.length > 0 && e.sets.every((s) => Number.isFinite(s.reps) && Number.isFinite(s.weight)));
    if (routineId === null && exercises.length === 0 && !notes.trim()) {
      setError(copy.train.needSomething);
      return;
    }
    setError(null);
    start(async () => {
      const res = await saveWorkoutAction(workoutId, { date, notes, routineId, exercises });
      if (res.error || !res.id) {
        setError(res.empty ? copy.train.needSomething : copy.app.saveFailed);
        return;
      }
      router.push("/train");
      router.refresh();
    });
  };

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Field label={copy.train.workout} htmlFor="w-routine">
          <Select
            id="w-routine"
            value={routineId === null ? "" : String(routineId)}
            onChange={(e) => {
              setPicked(true);
              setRoutineId(e.target.value ? Number(e.target.value) : null);
            }}
          >
            {routines.map((r) => (
              <option key={r.id} value={r.id}>
                {r.days.length ? `${r.name}, ${formatWeekdays(r.days)}` : r.name}
              </option>
            ))}
            <option value="">{copy.train.otherWorkout}</option>
          </Select>
        </Field>
        {routine?.details.trim() && <p className="prewrap border-l-2 border-line pl-3 text-small text-muted">{routine.details.trim()}</p>}
        <Link href="/train/routines" className="label inline-flex h-11 items-center text-muted underline underline-offset-4 hover:text-text">
          {routines.length ? copy.train.editSaved : copy.train.newSaved}
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label={copy.train.date} htmlFor="w-date">
          <Input
            id="w-date"
            type="date"
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              if (!picked) setRoutineId(plannedFor(routines, e.target.value));
            }}
          />
        </Field>
        <Field label={copy.train.notes} htmlFor="w-notes">
          <Textarea id="w-notes" rows={1} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </div>

      <p className="label text-muted">{copy.train.setsOptional}</p>
      {blocks.length === 0 && routineId === null && <p className="text-body text-muted">{copy.train.noExercises}</p>}

      {blocks.map((b) => (
        <Panel key={b.key} inner="p-3 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h2 className="heading text-h3">{b.exercise.name}</h2>
              <p className="text-small text-muted">
                {b.last ? `${copy.train.lastSession(formatDate(b.last.date))}: ${b.last.sets.filter((s) => !s.isWarmup).map((s) => (b.exercise.isBodyweight && s.weight === 0 ? copy.train.bodyweightSummary(s.reps) : copy.train.setsSummary(s.reps, String(s.weight), unit))).join(", ")}` : b.last === null ? copy.train.noLastSession : ""}
              </p>
            </div>
            <button type="button" aria-label={copy.train.removeExercise(b.exercise.name)} onClick={() => setBlocks((x) => x.filter((y) => y.key !== b.key))} className="flex h-11 w-11 shrink-0 items-center justify-center text-muted hover:text-alert">
              <Icon name="close" size={18} />
            </button>
          </div>
          <div aria-hidden="true" className="grid grid-cols-[3rem_minmax(0,1fr)_minmax(0,1fr)_5.5rem_2.75rem] gap-2">
            <span />
            <span className="label text-muted">{copy.train.reps}</span>
            <span className="label text-muted">{copy.train.weight(unit)}</span>
          </div>
          <ol className="space-y-2">
            {b.sets.map((s, i) => (
              <li key={i} className="grid grid-cols-[3rem_minmax(0,1fr)_minmax(0,1fr)_5.5rem_2.75rem] items-center gap-2">
                <span className="label text-muted">{copy.train.set(i + 1)}</span>
                <Input type="number" inputMode="numeric" min={0} aria-label={`${copy.train.reps}, ${copy.train.set(i + 1)}`} placeholder={copy.train.reps} value={s.reps} onChange={(e) => updateSet(b.key, i, { reps: e.target.value })} />
                <Input type="number" inputMode="decimal" min={0} step="any" aria-label={`${copy.train.weight(unit)}, ${copy.train.set(i + 1)}`} placeholder={copy.train.weight(unit)} value={s.weight} onChange={(e) => updateSet(b.key, i, { weight: e.target.value })} />
                <button
                  type="button"
                  aria-pressed={s.isWarmup}
                  onClick={() => updateSet(b.key, i, { isWarmup: !s.isWarmup })}
                  className={cx("label h-11 rounded-pill border px-3", s.isWarmup ? "border-text text-text" : "border-line text-muted")}
                >
                  {copy.train.warmup}
                </button>
                <button type="button" aria-label={copy.train.removeSet(i + 1)} onClick={() => removeSet(b.key, i)} className="flex h-11 w-11 items-center justify-center text-muted hover:text-alert">
                  <Icon name="close" size={16} />
                </button>
              </li>
            ))}
          </ol>
          <Button onClick={() => addSet(b.key)}>
            <Icon name="plus" size={16} />
            {copy.train.addSet}
          </Button>
        </Panel>
      ))}

      <Panel inner="p-3 space-y-2">
        <Field label={copy.train.addExercise} htmlFor="ex-search">
          <Input id="ex-search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={copy.train.searchExercises} autoComplete="off" />
        </Field>
        {matches.length > 0 && (
          <ul className="divide-y divide-line overflow-hidden rounded-field border border-line">
            {matches.map((m) => (
              <li key={m.id}>
                <button type="button" onClick={() => void addExercise(m)} className="flex h-11 w-full items-center justify-between px-3 text-left text-body hover:bg-bg">
                  <span>{m.name}</span>
                  <span className="text-small text-muted">{copy.muscles[m.muscleGroup as keyof typeof copy.muscles]}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {query.trim() && matches.length === 0 && !creating && (
          <div className="flex items-center justify-between gap-2">
            <p className="text-small text-muted">{copy.train.noMatch}</p>
            <Button onClick={() => setCreating(true)}>{copy.train.newExercise}</Button>
          </div>
        )}
        {creating && (
          <div className="flex flex-wrap items-end gap-2">
            <Field label={copy.train.muscleGroup} htmlFor="ex-group">
              <Select id="ex-group" value={newGroup} onChange={(e) => setNewGroup(e.target.value)}>
                {MUSCLE_GROUPS.map((g) => (
                  <option key={g} value={g}>
                    {copy.muscles[g]}
                  </option>
                ))}
              </Select>
            </Field>
            <label className="flex h-11 items-center gap-2 text-body">
              <input type="checkbox" checked={newBodyweight} onChange={(e) => setNewBodyweight(e.target.checked)} className="h-5 w-5 accent-accent" />
              {copy.train.bodyweight}
            </label>
            <Button onClick={() => void createAndAdd()}>{copy.train.createExercise}</Button>
          </div>
        )}
      </Panel>

      {error && <Notice tone="alert">{error}</Notice>}
      <div className="flex flex-wrap gap-2">
        <ShinyButton disabled={pending} onClick={save}>
          {copy.train.saveWorkout}
        </ShinyButton>
        {workoutId && (
          <Button
            variant="danger"
            disabled={pending}
            onClick={() =>
              start(async () => {
                await deleteWorkoutAction(workoutId);
                router.push("/train");
              })
            }
          >
            {copy.train.delete}
          </Button>
        )}
      </div>
    </div>
  );
}
