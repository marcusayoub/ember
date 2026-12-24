"use client";

import Link from "next/link";
import { type CSSProperties, type ReactNode, type Ref, useId, useOptimistic, useRef, useState, useTransition } from "react";
import { copy } from "@/copy";
import { Button, DragHandle, Icon, Input, Tag } from "@/components/ui";
import { TickButton } from "@/components/ui/TickButton";
import { useToast } from "@/components/ui/Toast";
import { moveItem, useSortable } from "@/components/ui/useSortable";
import { createTaskAction, removeTaskAction, reorderTasksAction, restoreTaskAction, setTaskDoneAction } from "@/app/(app)/actions";

export interface TaskItem {
  id: number;
  title: string;
  done: boolean;
  goalTitle: string | null;
  goalId: number | null;
  rolloverCount: number;
  /** Shown on the row only where the list mixes categories, such as Upcoming. */
  categoryName?: string | null;
  /** Key of the group the task is listed under, when the list is grouped. */
  group?: string;
  /** Shown at once while the server saves it; it has no page to open yet. */
  saving?: boolean;
}

export interface TaskGroup {
  key: string;
  heading: string;
}

type Change =
  | { kind: "done"; id: number; done: boolean }
  | { kind: "remove"; id: number }
  | { kind: "add"; task: TaskItem }
  | { kind: "order"; ids: number[] };

function reduce(items: TaskItem[], c: Change): TaskItem[] {
  if (c.kind === "add") return [...items, c.task];
  if (c.kind === "order") {
    const place = new Map(c.ids.map((id, i) => [id, i]));
    return items.slice().sort((a, b) => (place.get(a.id) ?? Infinity) - (place.get(b.id) ?? Infinity));
  }
  if (c.kind === "remove") return items.filter((t) => t.id !== c.id);
  return items.map((t) => (t.id === c.id ? { ...t, done: c.done } : t));
}

/** Where new tasks from a list go. */
export interface AddTarget {
  date?: string;
  milestoneId?: number;
  category?: { id: number; name: string };
}

let tempId = 0;

/**
 * A task list's state and actions. Every change shows at once and saves in the background; when a save
 * fails, the change rolls back and a toast names the task. A category section holds this itself, so its
 * header counts the same tasks the rows show.
 */
export function useTaskActions(tasks: TaskItem[]) {
  const [items, apply] = useOptimistic(tasks, reduce);
  const [, startTransition] = useTransition();
  const toast = useToast();

  const failed = (message: string) => toast({ message, tone: "alert" });

  const setDone = (t: TaskItem, done: boolean) =>
    startTransition(async () => {
      apply({ kind: "done", id: t.id, done });
      const res = await setTaskDoneAction(t.id, done).catch(() => ({ error: copy.app.saveFailed }));
      if (res.error) failed(copy.app.saveFailedNamed(t.title));
    });

  const restore = (t: TaskItem) =>
    startTransition(async () => {
      apply({ kind: "add", task: t });
      const res = await restoreTaskAction(t.id).catch(() => ({ error: copy.app.saveFailed }));
      if (res.error) failed(copy.app.saveFailedNamed(t.title));
    });

  const remove = (t: TaskItem) =>
    startTransition(async () => {
      apply({ kind: "remove", id: t.id });
      const res = await removeTaskAction(t.id).catch(() => ({ error: copy.app.saveFailed }));
      if (res.error) failed(copy.app.saveFailedNamed(t.title));
      else toast({ message: copy.tasks.deletedNamed(t.title), action: { label: copy.tasks.undo, run: () => restore(t) } });
    });

  /** Resolves false when the save failed, so the caller can put the title back. */
  const add = (title: string, target: AddTarget) =>
    new Promise<boolean>((resolve) => {
      const form = new FormData();
      form.set("title", title);
      if (target.date) form.set("scheduledDate", target.date);
      if (target.milestoneId) form.set("milestoneId", String(target.milestoneId));
      if (target.category) form.set("categoryId", String(target.category.id));
      tempId -= 1;
      const task: TaskItem = { id: tempId, title, done: false, goalTitle: null, goalId: null, rolloverCount: 0, saving: true };
      startTransition(async () => {
        apply({ kind: "add", task });
        const res = await createTaskAction({}, form).catch(() => ({ error: copy.app.saveFailed }));
        if (res.error) {
          // A rule the server enforces, such as a blank title, says what was wrong; anything else names the task.
          failed(res.error === copy.app.saveFailed ? copy.tasks.addFailed(title) : res.error);
          resolve(false);
        } else resolve(true);
      });
    });

  /** Moves a task within this list and saves the list's new order. */
  const move = (from: number, to: number) =>
    startTransition(async () => {
      const next = moveItem(items, from, to);
      apply({ kind: "order", ids: next.map((t) => t.id) });
      const res = await reorderTasksAction(next.filter((t) => !t.saving).map((t) => t.id)).catch(() => ({ error: copy.app.saveFailed }));
      if (res.error) failed(copy.tasks.reorderFailed);
    });

  return { items, setDone, remove, add, move };
}

export type TaskActions = ReturnType<typeof useTaskActions>;

export function TaskList({
  tasks,
  actions,
  addDate,
  milestoneId,
  category,
  showAdd = true,
  sortable = false,
  groups,
  emptyText = copy.home.noTasks,
  rowExtra,
}: {
  tasks: TaskItem[];
  /** Pass when the parent shows counts from the same tasks; otherwise the list keeps its own. */
  actions?: TaskActions;
  addDate?: string;
  milestoneId?: number;
  /** New tasks go into this category. */
  category?: { id: number; name: string };
  showAdd?: boolean;
  /** Open tasks get a handle to drag them into the user's own order. Not for grouped lists. */
  sortable?: boolean;
  groups?: TaskGroup[];
  emptyText?: string;
  /** An extra control at the end of each row, such as Move in a list format. */
  rowExtra?: (t: TaskItem) => ReactNode;
}) {
  const own = useTaskActions(tasks);
  const list = actions ?? own;
  const { items } = list;
  const [status, setStatus] = useState("");
  const sort = useSortable({
    ids: items.map((t) => t.id),
    onMove: (from, to) => {
      setStatus(copy.tasks.movedTo(items[from]?.title ?? "", to + 1, items.length));
      list.move(from, to);
    },
  });
  const hintId = useId();

  return (
    <div>
      {items.length === 0 && <p className="py-2 text-muted">{emptyText}</p>}
      {groups ? (
        groups.map((g) => {
          const inGroup = items.filter((t) => t.group === g.key);
          if (inGroup.length === 0) return null;
          return (
            <section key={g.key} aria-labelledby={`group-${g.key}`}>
              <h2 id={`group-${g.key}`} className="label py-2 text-muted">
                {g.heading}
              </h2>
              <ul>
                {inGroup.map((t) => (
                  <TaskRow key={t.id} t={t} list={list} />
                ))}
              </ul>
            </section>
          );
        })
      ) : (
        <ul>
          {items.map((t) => {
            if (!sortable) return <TaskRow key={t.id} t={t} list={list} extra={rowExtra?.(t)} />;
            const { ref, style, lifted } = sort.itemProps(t.id);
            const handle = !t.done && !t.saving && <DragHandle label={copy.tasks.reorder(t.title)} describedBy={hintId} {...sort.handleProps(t.id)} />;
            return <TaskRow key={t.id} t={t} list={list} item={{ ref, style, lifted }} handle={handle} />;
          })}
        </ul>
      )}
      {sortable && (
        <>
          <p id={hintId} hidden>
            {copy.tasks.reorderHint}
          </p>
          {/* Announces a move; not a status role, which is kept for the one toast. */}
          <p aria-live="polite" className="sr-only">
            {status}
          </p>
        </>
      )}
      {showAdd && <AddTaskForm list={list} target={{ date: addDate, milestoneId, category }} />}
    </div>
  );
}

/** Placement from useSortable for a row in a list the user can reorder. */
interface SortItem {
  ref: Ref<HTMLLIElement>;
  style: CSSProperties;
  lifted: boolean;
}

function TaskRow({ t, list, item, handle, extra }: { t: TaskItem; list: TaskActions; item?: SortItem; handle?: ReactNode; extra?: ReactNode }) {
  const title = <span className={`clip-fade motion-base transition-colors ${t.done ? "text-muted line-through decoration-muted" : ""}`}>{t.title}</span>;
  const detail = (t.categoryName || t.goalTitle) && (
    <span className="clip-fade text-small text-muted">{[t.categoryName, t.goalTitle && copy.tasks.linkedTo(t.goalTitle)].filter(Boolean).join(", ")}</span>
  );
  return (
    <SwipeRow disabled={t.saving} done={t.done} onSwipe={() => list.setDone(t, !t.done)} item={item}>
      <TickButton done={t.done} disabled={t.saving} label={t.done ? copy.tasks.reopen(t.title) : copy.tasks.complete(t.title)} onClick={() => list.setDone(t, !t.done)} />
      {t.saving ? (
        <span className="flex min-w-0 flex-1 flex-col justify-center leading-tight">
          {title}
          {detail}
        </span>
      ) : (
        <Link href={`/tasks/${t.id}`} className="flex min-w-0 flex-1 flex-col justify-center leading-tight">
          {title}
          {detail}
        </Link>
      )}
      {t.rolloverCount > 0 && (
        <span title={copy.tasks.rolledLong(t.rolloverCount)}>
          <Tag tone={t.rolloverCount >= 3 ? "alert" : "muted"}>{copy.tasks.rolled(t.rolloverCount)}</Tag>
        </span>
      )}
      {extra}
      <button
        type="button"
        onClick={() => list.remove(t)}
        disabled={t.saving}
        aria-label={copy.tasks.deleteNamed(t.title)}
        title={copy.tasks.deleteNamed(t.title)}
        className="flex h-12 w-10 shrink-0 items-center justify-center text-muted hover:text-alert focus-visible:text-alert disabled:opacity-0"
      >
        <Icon name="trash" size={18} />
      </button>
      {handle}
    </SwipeRow>
  );
}

/** Distance a finger must drag a row to the right to complete it, in pixels. */
const SWIPE_AT = 72;
const SWIPE_MAX = 112;

/**
 * Swipe right with a finger to complete a task, or to reopen a done one. Only touch drags count, and only
 * mostly sideways ones, so scrolling the page is untouched. The tick button does the same for everyone else.
 */
function SwipeRow({ children, onSwipe, done, disabled, item }: { children: ReactNode; onSwipe: () => void; done: boolean; disabled?: boolean; item?: SortItem }) {
  const [dx, setDx] = useState(0);
  const [dragging, setDragging] = useState(false);
  const start = useRef<{ x: number; y: number; id: number; locked: boolean } | null>(null);
  const swiped = useRef(false);

  const end = (commit: boolean) => {
    if (commit && dx >= SWIPE_AT) onSwipe();
    start.current = null;
    setDragging(false);
    setDx(0);
  };

  const reached = dx >= SWIPE_AT;
  return (
    <li
      ref={item?.ref}
      style={item?.style}
      className={`relative touch-pan-y overflow-hidden border-b ${item?.lifted ? "border-accent" : "border-line"}`}
      onPointerDown={(e) => {
        if (disabled || e.pointerType !== "touch") return;
        swiped.current = false;
        start.current = { x: e.clientX, y: e.clientY, id: e.pointerId, locked: false };
      }}
      onPointerMove={(e) => {
        const s = start.current;
        if (!s || s.id !== e.pointerId) return;
        const x = e.clientX - s.x;
        const y = e.clientY - s.y;
        if (!s.locked) {
          if (Math.abs(y) > 10 && Math.abs(y) > Math.abs(x)) {
            start.current = null;
            return;
          }
          if (x < 10 || Math.abs(x) < Math.abs(y) * 1.5) return;
          s.locked = true;
          swiped.current = true;
          setDragging(true);
          e.currentTarget.setPointerCapture(e.pointerId);
        }
        // Past the end the row slows, so it feels held rather than stopped.
        const d = Math.max(0, x);
        setDx(d <= SWIPE_MAX ? d : SWIPE_MAX + (d - SWIPE_MAX) * 0.2);
      }}
      onPointerUp={() => end(true)}
      onPointerCancel={() => end(false)}
      onClickCapture={(e) => {
        // The tap that ends a swipe does not also open the task.
        if (swiped.current) {
          e.preventDefault();
          e.stopPropagation();
          swiped.current = false;
        }
      }}
    >
      <div
        aria-hidden="true"
        className={`motion-fast absolute inset-y-0 left-0 flex items-center pl-4 transition-colors ${reached ? "bg-accent text-bg" : "bg-surface text-accent"}`}
        style={{ width: Math.max(dx, 0) }}
      >
        <span className={`motion-fast transition-transform ${reached ? "scale-110" : "scale-90"}`}>
          <Icon name={done ? "undo" : "check"} size={20} strokeWidth={3} />
        </span>
      </div>
      <div className={`relative flex h-12 items-center gap-2 ${item?.lifted ? "bg-surface" : "bg-bg"} ${dragging ? "" : "motion-base transition-transform"}`} style={{ transform: dx ? `translateX(${dx}px)` : undefined }}>
        {children}
      </div>
    </li>
  );
}

function AddTaskForm({ list, target }: { list: TaskActions; target: AddTarget }) {
  const input = useRef<HTMLInputElement>(null);
  const { milestoneId, category } = target;
  const key = milestoneId ? `m${milestoneId}` : category ? `c${category.id}` : "today";
  const placeholder = category ? copy.tasks.categories.newTaskIn(category.name) : copy.home.newTaskPlaceholder;
  return (
    <form
      className="mt-2 flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const field = input.current;
        const title = field?.value.trim() ?? "";
        if (!field || !title) return;
        // Clear and stay in the field at once, so several tasks can be typed one after another.
        field.value = "";
        field.focus();
        void list.add(title, target).then((ok) => {
          if (!ok && !field.value) field.value = title;
        });
      }}
    >
      <label className="sr-only" htmlFor={`new-task-${key}`}>
        {placeholder}
      </label>
      <Input ref={input} id={`new-task-${key}`} name="title" placeholder={placeholder} required maxLength={300} enterKeyHint="done" />
      <Button type="submit" aria-label={category ? copy.tasks.categories.addTo(category.name) : copy.home.addTask}>
        <Icon name="plus" size={18} />
      </Button>
    </form>
  );
}
