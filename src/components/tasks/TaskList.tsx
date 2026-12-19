"use client";

import Link from "next/link";
import { useActionState, useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { copy } from "@/copy";
import { Button, Icon, Input, Notice, Tag } from "@/components/ui";
import { TickButton } from "@/components/ui/TickButton";
import { type ActionResult, createTaskAction, setTaskDoneAction } from "@/app/(app)/actions";

export interface TaskItem {
  id: number;
  title: string;
  done: boolean;
  goalTitle: string | null;
  goalId: number | null;
  rolloverCount: number;
}

export function TaskList({ tasks, addDate, milestoneId, showAdd = true }: { tasks: TaskItem[]; addDate?: string; milestoneId?: number; showAdd?: boolean }) {
  const [optimistic, toggle] = useOptimistic(tasks, (items: TaskItem[], change: { id: number; done: boolean }) =>
    items.map((t) => (t.id === change.id ? { ...t, done: change.done } : t)),
  );
  const [, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const setDone = (t: TaskItem, done: boolean) => {
    setError(null);
    startTransition(async () => {
      toggle({ id: t.id, done });
      const res = await setTaskDoneAction(t.id, done).catch(() => ({ error: copy.app.saveFailed }));
      if (res.error) setError(res.error);
    });
  };

  return (
    <div>
      {error && <Notice tone="alert">{error}</Notice>}
      {optimistic.length === 0 && <p className="py-2 text-muted">{copy.home.noTasks}</p>}
      <ul>
        {optimistic.map((t) => (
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
          </li>
        ))}
      </ul>
      {showAdd && <AddTaskForm date={addDate} milestoneId={milestoneId} />}
    </div>
  );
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
