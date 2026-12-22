"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { copy as appCopy } from "@/copy";
import { Button, Icon, Input, Notice, Panel, Select } from "@/components/ui";

/**
 * Rename, move, delete and add for a short list of named groups the user owns: task categories and habit groups.
 * Both pages use these rows, so the two feel the same. Deleting always goes through a confirmation that says
 * how many items the group holds and where they go; nothing in a group is ever deleted with it.
 */

export interface NameResult {
  ok?: boolean;
  error?: string;
}

export interface NameListCopy {
  renameLabel: (name: string) => string;
  save: string;
  saved: string;
  moveUp: (name: string) => string;
  moveDown: (name: string) => string;
  deleteNamed: (name: string) => string;
  confirmDelete: (name: string, count: number) => string;
  /** Label for where the group's items go. */
  moveTo: string;
  /** The choice that leaves them in no group. */
  none: string;
  confirm: string;
  cancel: string;
  newLabel: string;
  add: string;
}

export interface NameListActions {
  rename: (id: number, prev: NameResult, form: FormData) => Promise<NameResult>;
  move: (id: number, direction: "up" | "down") => Promise<NameResult>;
  remove: (id: number, moveTo: number | null) => Promise<NameResult>;
  create: (prev: NameResult, form: FormData) => Promise<NameResult>;
}

export interface NamedItem {
  id: number;
  name: string;
  /** Items in the group, shown before a delete. */
  count: number;
}

export function NameRow({
  item,
  others,
  first,
  last,
  text,
  actions,
  idPrefix,
  noneAllowed,
}: {
  item: NamedItem;
  others: NamedItem[];
  first: boolean;
  last: boolean;
  text: NameListCopy;
  actions: NameListActions;
  /** Keeps the field ids of each page distinct, such as category or group. */
  idPrefix: string;
  /** Whether the items may be left in no group. When not, they must go to another group if there is one. */
  noneAllowed: boolean;
}) {
  const [state, rename, renaming] = useActionState<NameResult, FormData>(actions.rename.bind(null, item.id), {});
  // The field follows the saved name, so an Undo or a rename elsewhere shows here too.
  const [value, setValue] = useState(item.name);
  const [saved, setSaved] = useState(item.name);
  if (item.name !== saved) {
    setSaved(item.name);
    setValue(item.name);
  }
  const dirty = value.trim() !== item.name && value.trim() !== "";
  const [confirming, setConfirming] = useState(false);
  const offerNone = noneAllowed || others.length === 0;
  const [moveTo, setMoveTo] = useState<string>(others[0] ? String(others[0].id) : "");
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const move = (direction: "up" | "down") =>
    start(async () => {
      const res = await actions.move(item.id, direction).catch(() => ({ error: appCopy.app.saveFailed }));
      setError(res.error ?? null);
    });
  const remove = () =>
    start(async () => {
      const res = await actions.remove(item.id, moveTo ? Number(moveTo) : null).catch(() => ({ error: appCopy.app.saveFailed }));
      setError(res.error ?? null);
    });

  return (
    <div className="flex flex-col gap-2 py-3">
      {/* One row: the name, Save once it has changed, then move and delete. */}
      <div className="flex items-center gap-1">
        <form action={rename} className="flex min-w-0 flex-1 gap-2">
          <label className="sr-only" htmlFor={`${idPrefix}-name-${item.id}`}>
            {text.renameLabel(item.name)}
          </label>
          <Input id={`${idPrefix}-name-${item.id}`} name="name" value={value} onChange={(e) => setValue(e.target.value)} required maxLength={60} className="min-w-0 flex-1" />
          {dirty && (
            <Button type="submit" disabled={renaming} className="shrink-0">
              {text.save}
            </Button>
          )}
        </form>
        <Button type="button" variant="ghost" className="w-10 shrink-0 px-0" aria-label={text.moveUp(item.name)} disabled={first || busy} onClick={() => move("up")}>
          <Icon name="back" size={18} className="rotate-90" />
        </Button>
        <Button type="button" variant="ghost" className="w-10 shrink-0 px-0" aria-label={text.moveDown(item.name)} disabled={last || busy} onClick={() => move("down")}>
          <Icon name="back" size={18} className="-rotate-90" />
        </Button>
        <Button type="button" variant="ghost" className="w-10 shrink-0 px-0 text-muted hover:text-alert" aria-label={text.deleteNamed(item.name)} aria-expanded={confirming} onClick={() => setConfirming(true)}>
          <Icon name="trash" size={18} />
        </Button>
      </div>
      {state.error && <Notice tone="alert">{state.error}</Notice>}
      {state.ok && !dirty && (
        <p role="status" className="text-small text-accent">
          {text.saved}
        </p>
      )}
      {error && <Notice tone="alert">{error}</Notice>}
      {confirming && (
        <Panel inner="flex flex-col gap-3">
          <p role="alert" className="prewrap">
            {text.confirmDelete(item.name, item.count)}
          </p>
          {item.count > 0 && others.length > 0 && (
            <div className="flex flex-col gap-1">
              <label htmlFor={`${idPrefix}-move-to-${item.id}`} className="label text-muted">
                {text.moveTo}
              </label>
              <Select id={`${idPrefix}-move-to-${item.id}`} value={moveTo} onChange={(e) => setMoveTo(e.target.value)}>
                {others.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
                {offerNone && <option value="">{text.none}</option>}
              </Select>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="danger" disabled={busy} onClick={remove}>
              {text.confirm}
            </Button>
            <Button type="button" onClick={() => setConfirming(false)}>
              {text.cancel}
            </Button>
          </div>
        </Panel>
      )}
    </div>
  );
}

export function NewName({ text, action, inputId }: { text: NameListCopy; action: NameListActions["create"]; inputId: string }) {
  const [state, formAction, pending] = useActionState<NameResult, FormData>(action, {});
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) ref.current?.reset();
  }, [state]);
  return (
    <form ref={ref} action={formAction} className="flex flex-col gap-2">
      <label htmlFor={inputId} className="label text-muted">
        {text.newLabel}
      </label>
      <div className="flex gap-2">
        <Input id={inputId} name="name" required maxLength={60} />
        <Button type="submit" variant="primary" disabled={pending} className="shrink-0 whitespace-nowrap">
          <Icon name="plus" size={18} />
          {text.add}
        </Button>
      </div>
      {state.error && <Notice tone="alert">{state.error}</Notice>}
    </form>
  );
}
