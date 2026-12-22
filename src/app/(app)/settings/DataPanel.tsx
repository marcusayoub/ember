"use client";

import { useActionState } from "react";
import { copy } from "@/copy";
import { Button, Field, Input, Notice } from "@/components/ui";
import { deleteEverythingAction, type DeleteState } from "./dataActions";

export function DataPanel() {
  const [state, action, pending] = useActionState<DeleteState, FormData>(deleteEverythingAction, {});
  return (
    <div className="flex flex-col gap-5">
      <h2 className="heading text-h3">{copy.settings.data}</h2>
      <div className="flex flex-col gap-2">
        <p className="text-small text-muted">{copy.settings.exportNote}</p>
        <a href="/api/export" download className="inline-flex min-h-11 w-fit items-center rounded-pill border border-line bg-surface px-4 text-small uppercase tracking-wider text-text hover:border-muted">
          {copy.settings.export}
        </a>
      </div>
      <form action={action} className="flex flex-col gap-3 border-t border-line pt-4">
        <h3 className="text-body text-text">{copy.settings.deleteAll}</h3>
        <p className="whitespace-pre-line text-small text-muted">{copy.settings.deleteNote}</p>
        <Field label={copy.settings.deleteConfirm} htmlFor="delete-confirm">
          <Input id="delete-confirm" name="confirm" autoComplete="off" spellCheck={false} required pattern="DELETE" />
        </Field>
        {state.error ? <Notice tone="alert">{state.error}</Notice> : null}
        <Button type="submit" variant="danger" disabled={pending} className="w-fit">
          {copy.settings.deleteButton}
        </Button>
      </form>
    </div>
  );
}
