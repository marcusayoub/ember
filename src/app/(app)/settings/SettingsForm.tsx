"use client";

import { useActionState } from "react";
import { copy } from "@/copy";
import { Field, Input, Notice, Select } from "@/components/ui";
import type { Settings } from "@/server/settings";
import { saveSettingsAction, type SettingsState } from "./actions";
import { ShinyButton } from "@/components/ui/shiny-button";

function Check({ name, label, defaultChecked }: { name: string; label: string; defaultChecked: boolean }) {
  return (
    <label className="flex min-h-11 items-center gap-3 text-small">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="h-5 w-5 accent-accent" />
      {label}
    </label>
  );
}

export function SettingsForm({ settings, zones }: { settings: Settings; zones: string[] }) {
  const [state, action, pending] = useActionState<SettingsState, FormData>(saveSettingsAction, {});
  return (
    <form action={action} className="flex flex-col gap-6">
      <fieldset className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <legend className="label mb-2 text-muted">{copy.settings.general}</legend>
        <Field label={copy.settings.timezone} htmlFor="timezone">
          <Select id="timezone" name="timezone" defaultValue={settings.timezone}>
            {zones.map((z) => (
              <option key={z} value={z}>
                {z}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={copy.settings.weekStart} htmlFor="weekStart">
          <Select id="weekStart" name="weekStart" defaultValue={String(settings.weekStart)}>
            {copy.settings.days.map((d, i) => (
              <option key={d} value={i + 1}>
                {d}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={copy.settings.weightUnit} htmlFor="weightUnit">
          <Select id="weightUnit" name="weightUnit" defaultValue={settings.weightUnit}>
            {(["kg", "lb"] as const).map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </Select>
        </Field>
      </fieldset>

      <fieldset className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <legend className="label mb-2 text-muted">{copy.settings.checkins}</legend>
        <div className="flex flex-col gap-1">
          <Field label={copy.settings.morningTime} htmlFor="morningCheckinTime">
            <Input id="morningCheckinTime" name="morningCheckinTime" type="time" defaultValue={settings.morningCheckinTime} />
          </Field>
          <Check name="morningCheckinEnabled" label={copy.settings.enabled} defaultChecked={settings.morningCheckinEnabled} />
        </div>
        <div className="flex flex-col gap-1">
          <Field label={copy.settings.nightTime} htmlFor="nightCheckinTime">
            <Input id="nightCheckinTime" name="nightCheckinTime" type="time" defaultValue={settings.nightCheckinTime} />
          </Field>
          <Check name="nightCheckinEnabled" label={copy.settings.enabled} defaultChecked={settings.nightCheckinEnabled} />
        </div>
        <div className="flex flex-col gap-1">
          <Field label={copy.settings.weeklyReviewTime} htmlFor="weeklyReviewTime">
            <Input id="weeklyReviewTime" name="weeklyReviewTime" type="time" defaultValue={settings.weeklyReviewTime} />
          </Field>
          <Check name="weeklyReviewEnabled" label={copy.settings.enabled} defaultChecked={settings.weeklyReviewEnabled} />
        </div>
      </fieldset>

      <fieldset className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <legend className="label mb-2 text-muted">{copy.settings.blocks}</legend>
        <Field label={copy.settings.blockStart} htmlFor="blockStart">
          <Input id="blockStart" name="blockStart" type="time" defaultValue={settings.blockStart} />
        </Field>
        <Field label={copy.settings.blockEnd} htmlFor="blockEnd">
          <Input id="blockEnd" name="blockEnd" type="time" defaultValue={settings.blockEnd} />
        </Field>
        <Field label={copy.settings.buffer} htmlFor="blockBufferMinutes">
          <Input id="blockBufferMinutes" name="blockBufferMinutes" type="number" min={0} max={120} defaultValue={settings.blockBufferMinutes} />
        </Field>
      </fieldset>

      {state.error && <Notice tone="alert">{state.error}</Notice>}
      {state.ok && <Notice>{copy.settings.saved}</Notice>}
      <div>
        <ShinyButton type="submit" disabled={pending}>
          {pending ? copy.app.saving : copy.app.save}
        </ShinyButton>
      </div>
    </form>
  );
}
