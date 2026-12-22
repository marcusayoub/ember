import { copy } from "@/copy";
import { ConnectionTag } from "@/components/calendar/ConnectionTag";
import { Button, LinkButton, Tag } from "@/components/ui";
import { integrations } from "@/integrations/registry";
import type { Ctx } from "@/server/clock";
import { whoopStartHref } from "@/server/env";
import { calendarConnection, listCalendars, type ConnectionState } from "@/server/services/calendar";
import { healthConnection } from "@/server/services/health";
import { disconnectAction, saveCalendarsAction } from "./actions";

function ModeTag({ mode }: { mode: "live" | "fake" | "off" }) {
  if (mode === "live") return <Tag tone="accent">{copy.app.connected}</Tag>;
  if (mode === "fake") return <Tag tone="alert">{copy.app.demoLabel}</Tag>;
  return <Tag>{copy.app.notConnected}</Tag>;
}

function OAuthRow({ name, provider, state, demo }: { name: string; provider: "google" | "whoop"; state: ConnectionState; demo: boolean }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-3">
      <div className="flex items-center gap-3">
        <span className="text-body text-text">{name}</span>
        <ConnectionTag state={state} demo={demo} />
      </div>
      {state === "off" ? (
        <span className="text-small text-muted">{copy.settings.keyMissing}</span>
      ) : state === "disconnected" || state === "reauth" ? (
        <LinkButton href={provider === "whoop" ? whoopStartHref() : `/api/oauth/${provider}/start`}>{copy.settings.connect}</LinkButton>
      ) : (
        <form action={disconnectAction.bind(null, provider)}>
          <Button type="submit" variant="ghost">
            {copy.settings.disconnect}
          </Button>
        </form>
      )}
    </div>
  );
}

export async function Connections({ ctx }: { ctx: Ctx }) {
  const reg = integrations();
  const google = calendarConnection(ctx);
  const whoop = healthConnection(ctx);
  const calendars = google.state === "connected" ? await listCalendars(ctx) : [];
  return (
    <div className="space-y-1">
      <h2 className="heading text-h3">{copy.settings.integrations}</h2>
      <OAuthRow name={copy.settings.google} provider="google" state={google.state} demo={reg.google.mode === "fake"} />
      {calendars.length > 0 && (
        <form action={saveCalendarsAction} className="space-y-2 border-b border-line py-3">
          <fieldset>
            <legend className="label mb-2 text-muted">{copy.calendar.calendars}</legend>
            {calendars.map((c) => (
              <label key={c.id} className="flex h-11 items-center gap-3 text-body">
                <input type="checkbox" name="calendar" value={c.id} defaultChecked={ctx.settings.selectedCalendars.includes(c.id)} className="h-5 w-5 accent-accent" />
                {c.summary}
              </label>
            ))}
          </fieldset>
          <Button type="submit">{copy.app.save}</Button>
        </form>
      )}
      <OAuthRow name={copy.settings.whoop} provider="whoop" state={whoop.state} demo={reg.whoop.mode === "fake"} />
      {(
        [
          [copy.settings.claude, reg.llm.mode],
          [copy.settings.transcription, reg.transcriber.mode],
          // The demo push sender delivers nothing to a device, so without keys it is simply not connected.
          [copy.settings.push, reg.push.mode === "fake" ? "off" : reg.push.mode],
        ] as const
      ).map(([name, mode]) => (
        <div key={name} className="flex items-center justify-between gap-3 border-b border-line py-3">
          <span className="text-body text-text">{name}</span>
          <ModeTag mode={mode} />
        </div>
      ))}
    </div>
  );
}
