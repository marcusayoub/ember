"use client";

import { useId, useOptimistic, useState, useTransition } from "react";
import { copy } from "@/copy";
import { Button, DragHandle, Icon, PageTitle, SectionHeading, Tag } from "@/components/ui";
import { type NameListActions, type NameListCopy, NameRow, NewName } from "@/components/ui/NameListManager";
import { useToast } from "@/components/ui/Toast";
import { moveItem, useSortable } from "@/components/ui/useSortable";
import { type FlatEntry, sameSections, sectionsFromFlat } from "@/domain/habitGroups";
import { archiveHabitAction } from "@/app/(app)/actions";
import { arrangeHabitsAction, createGroupAction, deleteGroupAction, moveGroupAction, renameGroupAction } from "@/app/(app)/habits/actions";
import { type GroupItem, type HabitItem, HabitList } from "./HabitList";
import { HabitSheet } from "./HabitSheet";
import { ShinyButton } from "@/components/ui/shiny-button";

const g = copy.habits.groups;

const groupActions: NameListActions = { rename: renameGroupAction, move: moveGroupAction, remove: deleteGroupAction, create: createGroupAction };

/** The delete step says where the habits go: to the group picked, or to No group when this is the last group. */
const groupText = (last: boolean): NameListCopy => ({
  renameLabel: g.renameLabel,
  save: g.save,
  saved: g.saved,
  moveUp: g.moveUp,
  moveDown: g.moveDown,
  deleteNamed: g.deleteNamed,
  confirmDelete: last ? g.confirmDeleteLast : g.confirmDelete,
  moveTo: g.moveHabitsTo,
  none: copy.habits.noGroup,
  confirm: g.confirm,
  cancel: g.cancel,
  newLabel: g.newGroup,
  add: g.add,
});

/** The heading of No group in the edit list; group headings use their negative id, so no key clashes with a habit. */
const NO_GROUP_KEY = 0;
const keyOf = (e: FlatEntry) => (e.kind === "habit" ? e.id : e.groupId === null ? NO_GROUP_KEY : -e.groupId);

type SheetState = { mode: "add" } | { mode: "edit"; id: number } | null;

/**
 * The Habits page body: a header with Edit and Add, then today's list. Edit turns the list into every active
 * habit under editable group headings, each habit with a handle to drag it within or between groups, and a tap on
 * a habit opens it in the same sheet Add uses.
 */
export function HabitBoard({ habits, groups, date }: { habits: HabitItem[]; groups: GroupItem[]; date: string }) {
  const [editing, setEditing] = useState(false);
  const [sheet, setSheet] = useState<SheetState>(null);
  const editingHabit = sheet?.mode === "edit" ? habits.find((h) => h.id === sheet.id) : undefined;
  const add = () => setSheet({ mode: "add" });
  return (
    <div className="flex flex-col gap-2">
      <PageTitle
        action={
          <div className="flex gap-2">
            <Button
              type="button"
              variant={editing ? "primary" : "secondary"}
              aria-label={editing ? copy.habits.doneEditingLabel : copy.habits.editLabel}
              onClick={() => setEditing(!editing)}
            >
              {editing ? copy.habits.doneEditing : copy.habits.edit}
            </Button>
            {!editing && (
              <ShinyButton size="header" type="button" aria-label={copy.habits.addLabel} aria-haspopup="dialog" onClick={add} icon={<Icon name="plus" size={18} />}>
                {copy.habits.add}
              </ShinyButton>
            )}
          </div>
        }
      >
        {copy.habits.title}
      </PageTitle>
      {editing ? (
        <EditHabits habits={habits} groups={groups} onOpen={(id) => setSheet({ mode: "edit", id })} />
      ) : (
        <HabitList habits={habits.filter((h) => h.due)} groups={groups} date={date} hasHabits={habits.some((h) => !h.archived)} onAdd={add} />
      )}
      {/* Keyed so each opening starts fresh; an archived or gone habit closes its sheet. */}
      {sheet?.mode === "add" && <HabitSheet key="add" groups={groups} onClose={() => setSheet(null)} />}
      {editingHabit && <HabitSheet key={editingHabit.id} habit={editingHabit} groups={groups} onClose={() => setSheet(null)} />}
    </div>
  );
}

function EditHabits({ habits, groups, onOpen }: { habits: HabitItem[]; groups: GroupItem[]; onOpen: (id: number) => void }) {
  const active = habits.filter((h) => !h.archived);
  const known = new Set(groups.map((x) => x.id));
  const loose = active.filter((h) => h.groupId === null || !known.has(h.groupId));
  const given: FlatEntry[] = [
    ...groups.flatMap((grp) => [{ kind: "group" as const, groupId: grp.id }, ...active.filter((h) => h.groupId === grp.id).map((h) => ({ kind: "habit" as const, id: h.id }))]),
    ...(loose.length ? [{ kind: "group" as const, groupId: null }, ...loose.map((h) => ({ kind: "habit" as const, id: h.id }))] : []),
  ];
  const [flat, reorder] = useOptimistic(given, (_current: FlatEntry[], next: FlatEntry[]) => next);
  const [, startTransition] = useTransition();
  const toast = useToast();
  const hintId = useId();
  const [status, setStatus] = useState("");
  const byId = new Map(habits.map((h) => [h.id, h]));
  const nameOfGroup = (id: number | null) => (id === null ? copy.habits.noGroup : (groups.find((x) => x.id === id)?.name ?? ""));

  const sort = useSortable({
    ids: flat.map(keyOf),
    onMove: (from, to) => {
      const moved = flat[from];
      if (!moved || moved.kind !== "habit") return;
      const sections = sectionsFromFlat(moveItem(flat, from, to));
      if (sameSections(sections, sectionsFromFlat(flat))) return;
      const home = sections.find((s) => s.ids.includes(moved.id))!;
      setStatus(copy.habits.movedTo(byId.get(moved.id)?.name ?? "", nameOfGroup(home.groupId), home.ids.indexOf(moved.id) + 1, home.ids.length));
      // Rebuilt from the sections, so a habit dropped above the first heading shows under it.
      const next = sections.flatMap((s) => [{ kind: "group" as const, groupId: s.groupId }, ...s.ids.map((id) => ({ kind: "habit" as const, id }))]);
      startTransition(async () => {
        reorder(next);
        const res = await arrangeHabitsAction(sections).catch(() => ({ error: copy.app.saveFailed }));
        if (res.error) toast({ message: copy.habits.reorderFailed, tone: "alert" });
      });
    },
  });

  const archived = habits.filter((h) => h.archived);
  return (
    <div className="flex flex-col gap-6">
      <p className="prewrap text-small text-muted">{copy.habits.editIntro}</p>
      <div>
        {flat.map((e) => {
          const key = keyOf(e);
          const item = sort.itemProps(key);
          const lifted = item.lifted ? "outline outline-1 outline-accent" : "";
          if (e.kind === "group") {
            if (e.groupId === null) {
              return (
                <div key={key} ref={item.ref} style={item.style} className={`border-b border-line bg-bg pt-4 pb-1 ${lifted}`}>
                  <h3 className="label text-muted">{copy.habits.noGroup}</h3>
                </div>
              );
            }
            const i = groups.findIndex((x) => x.id === e.groupId);
            const grp = groups[i]!;
            const others = groups.filter((x) => x.id !== grp.id);
            return (
              <div key={key} ref={item.ref} style={item.style} className={`border-b border-line bg-bg pt-2 ${lifted}`}>
                <h3 className="sr-only">{grp.name}</h3>
                <NameRow item={grp} others={others} first={i === 0} last={i === groups.length - 1} text={groupText(others.length === 0)} actions={groupActions} idPrefix="group" noneAllowed={false} />
              </div>
            );
          }
          const h = byId.get(e.id);
          if (!h) return null;
          return (
            <div key={key} ref={item.ref} style={item.style} className={`flex min-h-12 items-center gap-2 border-b border-line bg-bg pl-4 ${lifted}`}>
              <button type="button" aria-haspopup="dialog" onClick={() => onOpen(h.id)} className="flex min-w-0 flex-1 flex-col break-words py-2 text-left">
                <span>{h.name}</span>
                {h.note && <span className="text-small text-muted">{h.note}</span>}
              </button>
              {h.paused && <Tag>{copy.habits.paused}</Tag>}
              <DragHandle label={copy.habits.reorder(h.name)} describedBy={hintId} {...sort.handleProps(key)} />
            </div>
          );
        })}
      </div>
      <p id={hintId} hidden>
        {copy.habits.reorderHint}
      </p>
      {/* Announces a move; not a status role, which is kept for the one toast. */}
      <p aria-live="polite" className="sr-only">
        {status}
      </p>

      <NewName text={groupText(false)} action={createGroupAction} inputId="new-group" />

      {archived.length > 0 && (
        <section aria-labelledby="archived-heading" className="flex flex-col gap-2">
          <SectionHeading id="archived-heading">{copy.habits.archived}</SectionHeading>
          <ul>
            {archived.map((h) => (
              <ArchivedRow key={h.id} habit={h} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function ArchivedRow({ habit }: { habit: HabitItem }) {
  const [busy, start] = useTransition();
  const toast = useToast();
  return (
    <li className="flex min-h-12 items-center justify-between gap-3 border-b border-line">
      <span className="min-w-0 break-words text-muted">{habit.name}</span>
      <Button
        type="button"
        disabled={busy}
        aria-label={copy.habits.restoreNamed(habit.name)}
        onClick={() =>
          start(async () => {
            const res = await archiveHabitAction(habit.id, false).catch(() => ({ error: copy.app.saveFailed }));
            if (res.error) toast({ message: res.error, tone: "alert" });
          })
        }
      >
        {copy.habits.restore}
      </Button>
    </li>
  );
}
