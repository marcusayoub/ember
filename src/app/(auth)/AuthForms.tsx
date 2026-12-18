"use client";

import { useActionState, useState } from "react";
import { copy } from "@/copy";
import { Button, Field, Input, Notice, Select } from "@/components/ui";
import { type AuthState, loginAction, setupAction } from "./actions";

export function SetupForm({ zones }: { zones: string[] }) {
  const [state, action, pending] = useActionState<AuthState, FormData>(setupAction, {});
  const [tz] = useState(() => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
  return (
    <form action={action} className="flex flex-col gap-4">
      <Field label={copy.auth.passphrase} htmlFor="passphrase" hint={copy.auth.tooShort(12)}>
        <Input id="passphrase" name="passphrase" type="password" autoComplete="new-password" required minLength={12} />
      </Field>
      <Field label={copy.auth.confirm} htmlFor="confirm">
        <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required minLength={12} />
      </Field>
      <Field label={copy.auth.timezone} htmlFor="timezone">
        <Select id="timezone" name="timezone" defaultValue={zones.includes(tz) ? tz : "UTC"}>
          {zones.map((z) => (
            <option key={z} value={z}>
              {z}
            </option>
          ))}
        </Select>
      </Field>
      {state.error && <Notice tone="alert">{state.error}</Notice>}
      <Button type="submit" variant="primary" disabled={pending}>
        {pending ? copy.app.saving : copy.auth.create}
      </Button>
    </form>
  );
}

export function LoginForm() {
  const [state, action, pending] = useActionState<AuthState, FormData>(loginAction, {});
  return (
    <form action={action} className="flex flex-col gap-4">
      <Field label={copy.auth.passphrase} htmlFor="passphrase">
        <Input id="passphrase" name="passphrase" type="password" autoComplete="current-password" required autoFocus />
      </Field>
      {state.error && <Notice tone="alert">{state.error}</Notice>}
      <Button type="submit" variant="primary" disabled={pending}>
        {pending ? copy.app.loading : copy.auth.signIn}
      </Button>
    </form>
  );
}
