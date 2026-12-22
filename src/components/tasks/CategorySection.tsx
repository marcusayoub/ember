"use client";

import { type CSSProperties, type ReactNode, type Ref, useOptimistic, useTransition } from "react";
import { copy } from "@/copy";
import { Icon, Tag } from "@/components/ui";
import { setCategoryCollapsedAction } from "@/app/(app)/tasks/categories/actions";
import { type TaskItem, TaskList, useTaskActions } from "./TaskList";

/**
 * One category of today's tasks. The header opens and closes it at once; the choice is saved,
 * so the page opens the same way next time and on every device.
 */
export function CategorySection({
  category,
  tasks,
  item,
  handle,
}: {
  /** id is null for the No category section, which cannot be closed, moved or take new tasks. */
  category: { id: number | null; name: string; collapsed: boolean };
  tasks: TaskItem[];
  /** Placement and handle from the board, which lets the user drag sections into their own order. */
  item?: { ref: Ref<HTMLElement>; style: CSSProperties; lifted: boolean };
  handle?: ReactNode;
}) {
  const [collapsed, setCollapsed] = useOptimistic(category.collapsed);
  const [, startTransition] = useTransition();
  // The header counts the same tasks the rows show, so a tick changes both at once.
  const actions = useTaskActions(tasks);
  const shown = actions.items;
  const open = shown.filter((t) => !t.done).length;
  const bodyId = `category-${category.id ?? "none"}`;
  const toggle = () => {
    if (category.id === null) return;
    const id = category.id;
    startTransition(async () => {
      setCollapsed(!collapsed);
      await setCategoryCollapsedAction(id, !collapsed).catch(() => undefined);
    });
  };
  const count =
    open > 0 ? (
      <Tag tone="accent">{copy.tasks.categories.open(open)}</Tag>
    ) : shown.length > 0 ? (
      <span className="flex items-center gap-1 text-small text-muted">
        <Icon name="check" size={14} />
        {copy.tasks.categories.allDone}
      </span>
    ) : (
      <Tag>{copy.tasks.categories.open(0)}</Tag>
    );
  return (
    <section
      ref={item?.ref}
      style={item?.style}
      aria-labelledby={`${bodyId}-heading`}
      className={`border-b ${item?.lifted ? "border-accent bg-bg outline-1 outline-accent" : "border-line"}`}
    >
      <div className="flex items-center">
        <h3 id={`${bodyId}-heading`} className="min-w-0 flex-1">
          {category.id === null ? (
            <span className="flex h-12 w-full items-center gap-2 pl-6">
              <span className="clip-fade min-w-0 flex-1 font-semibold text-muted">{category.name}</span>
              {count}
            </span>
          ) : (
            <button type="button" onClick={toggle} aria-expanded={!collapsed} aria-controls={bodyId} className="flex h-12 w-full items-center gap-2 text-left">
              <Icon name="forward" size={16} className={`motion-base shrink-0 text-muted transition-transform ${collapsed ? "" : "rotate-90"}`} />
              <span className="clip-fade min-w-0 flex-1 font-semibold">{category.name}</span>
              {count}
            </button>
          )}
        </h3>
        {/* Without a handle, the space stays, so every count lines up. */}
        {handle ?? <span aria-hidden="true" className="w-10 shrink-0" />}
      </div>
      {/* Opens and closes with its height; once closed it is hidden from taps and screen readers. */}
      <div id={bodyId} data-collapsed={collapsed} className="collapsible motion-base">
        <div className="-mx-1 -mt-1 px-1 pt-1">
          <div className="pb-3 pl-6">
            <TaskList
              tasks={tasks}
              actions={actions}
              category={category.id === null ? undefined : { id: category.id, name: category.name }}
              showAdd={category.id !== null}
              sortable
              emptyText={copy.home.noTasks}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
