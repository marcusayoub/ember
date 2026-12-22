"use client";

import { useActionState, useState } from "react";
import { copy } from "@/copy";
import { Field, Input, Notice, Select } from "@/components/ui";
import type { ActionResult } from "@/app/(app)/actions";
import { ShinyButton } from "@/components/ui/shiny-button";

export interface HabitFormValues {
  name: string;
  groupId: number | null;
  note: string | null;
  kind: "yes_no" | "measured";
  target: number | null;
  unit: string | null;
  frequency: "daily" | "weekly";
  timesPerWeek: number | null;
}

export function HabitForm({
  action,
  initial,
  submitLabel,
  showVersionNote,
  groups,
}: {
  action: (prev: ActionResult, form: FormData) => Promise<ActionResult>;
  groups: Array<{ id: number; name: string }>;
  initial?: HabitFormValues;
  submitLabel: string;
  showVersionNote?: boolean;
}) {
  const [state, formAction, pending] = useActionState<ActionResult, FormData>(action, {});
  const [kind, setKind] = useState(initial?.kind ?? "yes_no");
  const [frequency, setFrequency] = useState(initial?.frequency ?? "daily");

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={copy.habits.name} htmlFor="name">
          <Input id="name" name="name" defaultValue={initial?.name} required maxLength={80} />
        </Field>
        <Field label={copy.habits.group} htmlFor="groupId">
          <Select id="groupId" name="groupId" defaultValue={initial ? String(initial.groupId ?? "") : String(groups[0]?.id ?? "")}>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
            <option value="">{copy.habits.noGroup}</option>
          </Select>
        </Field>
        <Field label={copy.habits.note} htmlFor="note" hint={copy.habits.noteHint}>
          <Input id="note" name="note" defaultValue={initial?.note ?? ""} maxLength={140} />
        </Field>
        <Field label={copy.habits.kind} htmlFor="kind">
          <Select id="kind" name="kind" value={kind} onChange={(e) => setKind(e.target.value as "yes_no" | "measured")}>
            <option value="yes_no">{copy.habits.yesNo}</option>
            <option value="measured">{copy.habits.measured}</option>
          </Select>
        </Field>
        <Field label={copy.habits.frequency} htmlFor="frequency">
          <Select id="frequency" name="frequency" value={frequency} onChange={(e) => setFrequency(e.target.value as "daily" | "weekly")}>
            <option value="daily">{copy.habits.daily}</option>
            <option value="weekly">{copy.habits.timesPerWeek}</option>
          </Select>
        </Field>
        {kind === "measured" && (
          <>
            <Field label={copy.habits.target} htmlFor="target">
              <Input id="target" name="target" type="number" min="0.1" step="any" defaultValue={initial?.target ?? ""} required />
            </Field>
            <Field label={copy.habits.unit} htmlFor="unit">
              <Input id="unit" name="unit" defaultValue={initial?.unit ?? ""} required maxLength={30} />
            </Field>
          </>
        )}
        {frequency === "weekly" && (
          <Field label={copy.habits.timesPerWeek} htmlFor="timesPerWeek">
            <Select id="timesPerWeek" name="timesPerWeek" defaultValue={String(initial?.timesPerWeek ?? 3)}>
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <option key={n} value={n}>
                  {copy.habits.perWeek(n)}
                </option>
              ))}
            </Select>
          </Field>
        )}
      </div>
      {showVersionNote && <Notice>{copy.habits.versionNote}</Notice>}
      {state.error && <Notice tone="alert">{state.error}</Notice>}
      {state.ok && <Notice>{copy.app.saved}</Notice>}
      <div>
        <ShinyButton type="submit" disabled={pending}>
          {pending ? copy.app.saving : submitLabel}
        </ShinyButton>
      </div>
    </form>
  );
}
