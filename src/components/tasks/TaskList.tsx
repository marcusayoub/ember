"use client";

import Link from "next/link";
import { useActionState, useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { copy } from "@/copy";
import { Button, Icon, Input, Notice, Tag } from "@/components/ui";
import { TickButton } from "@/components/ui/TickButton";
import { type ActionResult, createTaskAction, removeTaskAction, restoreTaskAction, setTaskDoneAction } from "@/app/(app)/actions";

export interface TaskItem {
  id: number;
  title: string;
  done: boolean;
  goalTitle: string | null;
  goalId: number | null;
  rolloverCount: number;
  /** Key of the group the task is listed under, when the list is grouped. */
  group?: string;
}

export interface TaskGroup {
  key: string;
  heading: string;
}

export function TaskList({
  tasks,
  addDate,
  milestoneId,
  showAdd = true,
  groups,
  emptyText = copy.home.noTasks,
}: {
  tasks: TaskItem[];
  addDate?: string;
  milestoneId?: number;
  showAdd?: boolean;
  groups?: TaskGroup[];
  emptyText?: string;
}) {
  const [optimistic, apply] = useOptimistic(tasks, (items: TaskItem[], change: { id: number; done?: boolean; removed?: boolean }) =>
    change.removed ? items.filter((t) => t.id !== change.id) : items.map((t) => (t.id === change.id ? { ...t, done: change.done ?? t.done } : t)),
  );
  const [, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [removed, setRemoved] = useState<TaskItem | null>(null);

  const setDone = (t: TaskItem, done: boolean) => {
    setError(null);
    startTransition(async () => {
      apply({ id: t.id, done });
      const res = await setTaskDoneAction(t.id, done).catch(() => ({
        error: copy.app.saveFailed,
      }));
      if (res.error) setError(res.error);
    });
  };

  const remove = (t: TaskItem) => {
    setError(null);
    startTransition(async () => {
      apply({ id: t.id, removed: true });
      const res = await removeTaskAction(t.id).catch(() => ({
        error: copy.app.saveFailed,
      }));
      if (res.error) setError(res.error);
      else setRemoved(t);
    });
  };

  const undoRemove = (t: TaskItem) => {
    setRemoved(null);
    startTransition(async () => {
      const res = await restoreTaskAction(t.id).catch(() => ({
        error: copy.app.saveFailed,
      }));
      if (res.error) setError(res.error);
    });
  };

  return (
    <div>
      {error && <Notice tone="alert">{error}</Notice>}
      {removed && (
        <div role="status" className="flex h-12 items-center justify-between gap-2 border-b border-line">
          <span className="clip-fade min-w-0 text-muted">{copy.tasks.deletedNamed(removed.title)}</span>
          <Button type="button" variant="ghost" onClick={() => undoRemove(removed)}>
            <Icon name="undo" size={18} />
            {copy.tasks.undo}
          </Button>
        </div>
      )}
      {optimistic.length === 0 && <p className="py-2 text-muted">{emptyText}</p>}
      {groups ? (
        groups.map((g) => {
          const items = optimistic.filter((t) => t.group === g.key);
          if (items.length === 0) return null;
          return (
            <section key={g.key} aria-labelledby={`group-${g.key}`}>
              <h2 id={`group-${g.key}`} className="label py-2 text-muted">
                {g.heading}
              </h2>
              <ul>{items.map(row)}</ul>
            </section>
          );
        })
      ) : (
        <ul>{optimistic.map(row)}</ul>
      )}
      {showAdd && <AddTaskForm date={addDate} milestoneId={milestoneId} />}
    </div>
  );

  function row(t: TaskItem) {
    return (
      <li key={t.id} className="flex h-12 items-center gap-2 border-b border-line">
        <TickButton done={t.done} label={t.done ? copy.tasks.reopen(t.title) : copy.tasks.complete(t.title)} onClick={() => setDone(t, !t.done)} />
        <Link href={`/tasks/${t.id}`} className="flex min-w-0 flex-1 flex-col justify-center leading-tight">
          <span className={`clip-fade ${t.done ? "text-muted line-through decoration-muted" : ""}`}>{t.title}</span>
          {t.goalTitle && <span className="clip-fade text-small text-muted">{copy.tasks.linkedTo(t.goalTitle)}</span>}
        </Link>
        {t.rolloverCount > 0 && (
          <span title={copy.tasks.rolledLong(t.rolloverCount)}>
            <Tag tone={t.rolloverCount >= 3 ? "alert" : "muted"}>{copy.tasks.rolled(t.rolloverCount)}</Tag>
          </span>
        )}
        <button
          type="button"
          onClick={() => remove(t)}
          aria-label={copy.tasks.deleteNamed(t.title)}
          title={copy.tasks.deleteNamed(t.title)}
          className="flex h-12 w-10 shrink-0 items-center justify-center text-muted hover:text-alert focus-visible:text-alert"
        >
          <Icon name="trash" size={18} />
        </button>
      </li>
    );
  }
}

function AddTaskForm({ date, milestoneId }: { date?: string; milestoneId?: number }) {
  const [state, action, pending] = useActionState<ActionResult, FormData>(createTaskAction, {});
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) ref.current?.reset();
  }, [state]);
  return (
    <form ref={ref} action={action} className="mt-2 flex gap-2">
      {date && <input type="hidden" name="scheduledDate" value={date} />}
      {milestoneId && <input type="hidden" name="milestoneId" value={milestoneId} />}
      <label className="sr-only" htmlFor={`new-task-${milestoneId ?? "today"}`}>
        {copy.home.newTaskPlaceholder}
      </label>
      <Input id={`new-task-${milestoneId ?? "today"}`} name="title" placeholder={copy.home.newTaskPlaceholder} required maxLength={300} />
      <Button type="submit" disabled={pending} aria-label={copy.home.addTask}>
        <Icon name="plus" size={18} />
      </Button>
      {state.error && <Notice tone="alert">{state.error}</Notice>}
    </form>
  );
}
