"use client";

import { useId, useOptimistic, useState, useTransition } from "react";
import { copy } from "@/copy";
import { DragHandle } from "@/components/ui";
import { useToast } from "@/components/ui/Toast";
import { moveItem, useSortable } from "@/components/ui/useSortable";
import { reorderCategoriesAction } from "@/app/(app)/tasks/categories/actions";
import { CategorySection } from "./CategorySection";
import type { TaskItem } from "./TaskList";

export interface BoardCategory {
  id: number;
  name: string;
  collapsed: boolean;
  tasks: TaskItem[];
}

/**
 * Today's categories in the user's order. Each header has a handle to drag its section, tasks and all, to a
 * new place; the order shows at once and saves in the background, and goes back if the save fails.
 */
export function CategoryBoard({ categories }: { categories: BoardCategory[] }) {
  const [list, reorder] = useOptimistic(categories, (current: BoardCategory[], ids: number[]) =>
    ids.map((id) => current.find((c) => c.id === id)).filter((c): c is BoardCategory => Boolean(c)),
  );
  const [, startTransition] = useTransition();
  const toast = useToast();
  const hintId = useId();
  const [status, setStatus] = useState("");

  const sort = useSortable({
    ids: list.map((c) => c.id),
    onMove: (from, to) => {
      setStatus(copy.tasks.movedTo(list[from]?.name ?? "", to + 1, list.length));
      startTransition(async () => {
        const ids = moveItem(list, from, to).map((c) => c.id);
        reorder(ids);
        const res = await reorderCategoriesAction(ids).catch(() => ({ error: copy.app.saveFailed }));
        if (res.error) toast({ message: copy.tasks.reorderFailed, tone: "alert" });
      });
    },
  });

  return (
    <div>
      {list.map((c) => (
        <CategorySection
          key={c.id}
          category={c}
          tasks={c.tasks}
          item={sort.itemProps(c.id)}
          handle={list.length > 1 ? <DragHandle label={copy.tasks.reorder(c.name)} describedBy={hintId} {...sort.handleProps(c.id)} /> : undefined}
        />
      ))}
      <p id={hintId} hidden>
        {copy.tasks.reorderHint}
      </p>
      {/* Announces a move; not a status role, which is kept for the one toast. */}
      <p aria-live="polite" className="sr-only">
        {status}
      </p>
    </div>
  );
}
