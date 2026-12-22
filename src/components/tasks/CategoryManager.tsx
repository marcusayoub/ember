"use client";

import { copy } from "@/copy";
import { type NameListActions, type NameListCopy, NameRow, NewName } from "@/components/ui/NameListManager";
import {
  createCategoryAction,
  deleteCategoryAction,
  moveCategoryAction,
  renameCategoryAction,
} from "@/app/(app)/tasks/categories/actions";

type Category = { id: number; name: string; tasks: number };
const t = copy.tasks.categories;

const text: NameListCopy = {
  renameLabel: t.renameLabel,
  save: t.save,
  saved: t.saved,
  moveUp: t.moveUp,
  moveDown: t.moveDown,
  deleteNamed: t.deleteNamed,
  confirmDelete: t.confirmDelete,
  moveTo: t.moveTasksTo,
  none: t.none,
  confirm: t.confirm,
  cancel: t.cancel,
  newLabel: t.newCategory,
  add: t.add,
};

const actions: NameListActions = {
  rename: renameCategoryAction,
  move: moveCategoryAction,
  remove: deleteCategoryAction,
  create: createCategoryAction,
};

/** Add, rename, reorder and delete task categories, with the same rows as habit groups. */
export function CategoryManager({ categories }: { categories: Category[] }) {
  return (
    <div className="flex flex-col gap-4">
      {categories.length === 0 && <p className="text-muted">{t.empty}</p>}
      <ul className="flex flex-col">
        {categories.map((c, i) => (
          <li key={c.id} className="border-b border-line">
            <NameRow
              item={{ id: c.id, name: c.name, count: c.tasks }}
              others={categories.filter((o) => o.id !== c.id).map((o) => ({ id: o.id, name: o.name, count: o.tasks }))}
              first={i === 0}
              last={i === categories.length - 1}
              text={text}
              actions={actions}
              idPrefix="category"
              noneAllowed
            />
          </li>
        ))}
      </ul>
      <NewName text={text} action={actions.create} inputId="new-category" />
    </div>
  );
}
