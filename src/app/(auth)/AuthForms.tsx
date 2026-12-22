"use client";

import { useActionState, useEffect, useRef } from "react";
import { copy } from "@/copy";
import { Field, Input, Notice, Select } from "@/components/ui";
import { type AuthState, loginAction, setupAction } from "./actions";
import { ShinyButton } from "@/components/ui/shiny-button";

export function SetupForm({ zones }: { zones: string[] }) {
  const [state, action, pending] = useActionState<AuthState, FormData>(setupAction, {});
  const zoneRef = useRef<HTMLSelectElement>(null);
  // The browser's zone is only known on the client; the server render would give the server's.
  useEffect(() => {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (zoneRef.current && tz && zones.includes(tz)) zoneRef.current.value = tz;
  }, [zones]);
  return (
    <form action={action} className="flex flex-col gap-4">
      <Field label={copy.auth.passphrase} htmlFor="passphrase" hint={copy.auth.tooShort(12)}>
        <Input id="passphrase" name="passphrase" type="password" autoComplete="new-password" required minLength={12} />
      </Field>
      <Field label={copy.auth.confirm} htmlFor="confirm">
        <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required minLength={12} />
      </Field>
      <Field label={copy.auth.timezone} htmlFor="timezone">
        <Select ref={zoneRef} id="timezone" name="timezone" defaultValue="UTC">
          {zones.map((z) => (
            <option key={z} value={z}>
              {z}
            </option>
          ))}
        </Select>
      </Field>
      {state.error && <Notice tone="alert">{state.error}</Notice>}
      <ShinyButton type="submit" disabled={pending}>
        {pending ? copy.app.saving : copy.auth.create}
      </ShinyButton>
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
      <ShinyButton type="submit" disabled={pending}>
        {pending ? copy.app.loading : copy.auth.signIn}
      </ShinyButton>
    </form>
  );
}
