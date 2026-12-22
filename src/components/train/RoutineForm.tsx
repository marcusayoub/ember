"use client";

import { useActionState } from "react";
import { copy, formatWeekdays } from "@/copy";
import type { ActionResult } from "@/app/(app)/actions";
import { Field, Input, Notice, Textarea } from "@/components/ui";
import { ShinyButton } from "@/components/ui/shiny-button";

export interface RoutineFormValues {
  name: string;
  details: string;
  days: number[];
}

const DAYS = [1, 2, 3, 4, 5, 6, 7];

export function RoutineForm({
  action,
  initial,
  submitLabel,
}: {
  action: (prev: ActionResult, form: FormData) => Promise<ActionResult>;
  initial?: RoutineFormValues;
  submitLabel: string;
}) {
  const [state, formAction, pending] = useActionState<ActionResult, FormData>(action, {});
  return (
    <form action={formAction} className="flex flex-col gap-4">
      <Field label={copy.train.savedName} htmlFor="name">
        <Input id="name" name="name" defaultValue={initial?.name} required maxLength={80} autoComplete="off" />
      </Field>
      <fieldset className="space-y-2">
        <legend className="label text-muted">{copy.train.savedDays}</legend>
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
          {DAYS.map((d) => (
            <label key={d} className="flex h-11 items-center gap-2 rounded-pill border border-line px-4 text-body has-[:checked]:border-text">
              <input type="checkbox" name="days" value={d} defaultChecked={initial?.days.includes(d)} className="h-5 w-5 accent-accent" />
              {formatWeekdays([d])}
            </label>
          ))}
        </div>
      </fieldset>
      <Field label={copy.train.savedDetails} htmlFor="details" hint={copy.train.savedDetailsHint}>
        <Textarea id="details" name="details" rows={7} defaultValue={initial?.details} maxLength={4000} />
      </Field>
      {state.error && <Notice tone="alert">{state.error}</Notice>}
      <div>
        <ShinyButton type="submit" disabled={pending}>
          {pending ? copy.app.saving : submitLabel}
        </ShinyButton>
      </div>
    </form>
  );
}
