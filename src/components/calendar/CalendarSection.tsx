import { copy, formatTime } from "@/copy";
import { CalendarView } from "@/components/calendar/CalendarView";
import { ConnectionTag } from "@/components/calendar/ConnectionTag";
import { ZonePicker } from "@/components/calendar/ZoneControls";
import { ProposalActions } from "@/components/calendar/ProposalCard";
import { LinkButton, Notice, Panel, SectionHeading } from "@/components/ui";
import { dayOfWeek, formatDate, formatShortDate, localDate } from "@/domain/dates";
import type { ViewEvent } from "@/domain/calendarView";
import { env } from "@/server/env";
import { getGoogle } from "@/integrations/registry";
import type { Ctx } from "@/server/clock";
import { calendarConnection, upcomingEvents } from "@/server/services/calendar";
import { pendingProposals, recentlyApproved } from "@/server/services/proposals";

/** Google Calendar inside Tasks: up next, today as a timeline, the next 6 days, and time blocks waiting for approval. */
export async function CalendarSection({ ctx }: { ctx: Ctx }) {
  const tz = ctx.settings.timezone;
  const conn = calendarConnection(ctx);
  const { events, failed, lastUpdated } = await upcomingEvents(ctx);
  const proposals = [...pendingProposals(ctx).filter((p) => new Date(p.endAt) > ctx.now), ...recentlyApproved(ctx)];
  // Plain values for the browser. Titles and locations are calendar data, passed through unchanged.
  const view: ViewEvent[] = events.map((e) => ({
    key: `${e.calendarId}:${e.id}`,
    title: e.title,
    start: e.start.getTime(),
    end: e.end.getTime(),
    allDay: e.allDay,
    location: e.location ?? null,
    timeZone: e.timeZone ?? null,
  }));
  return (
    <section id="calendar" aria-labelledby="calendar-heading" className="cal flex scroll-mt-4 flex-col gap-3">
      <SectionHeading id="calendar-heading" action={<ConnectionTag state={conn.state} demo={getGoogle()?.kind === "fake"} />}>
        {copy.calendar.title}
      </SectionHeading>
      <div className="-mt-1 flex flex-wrap items-center justify-between gap-x-3">
        <p className="text-small text-[var(--cal-1)]">{copy.calendar.dateLine(dayOfWeek(ctx.today), formatShortDate(ctx.today))}</p>
        <ZonePicker tz={tz} />
      </div>
      {conn.state === "off" && <Notice>{copy.calendar.notConfigured}</Notice>}
      {(conn.state === "disconnected" || conn.state === "reauth") && (
        <div className="space-y-2">
          {conn.state === "reauth" && <Notice tone="alert">{copy.calendar.reauthNeeded}</Notice>}
          <LinkButton href="/api/oauth/google/start" variant="primary">
            {conn.state === "reauth" ? copy.calendar.reconnect : copy.calendar.connect}
          </LinkButton>
        </div>
      )}
      {failed && <Notice tone="alert">{`${copy.calendar.fetchFailed}${lastUpdated ? `\n${copy.app.lastUpdated(formatTime(new Date(lastUpdated), tz))}` : ""}`}</Notice>}

      {conn.state !== "off" && conn.state !== "disconnected" && <CalendarView events={view} tz={tz} serverNow={ctx.now.getTime()} pinned={Boolean(env().fixedNow)} />}
      {proposals.length > 0 && (
        <div className="space-y-3">
          <h3 className="label text-[var(--cal-1)]">{copy.calendar.proposals}</h3>
          {proposals.map((p) => {
            const s = new Date(p.startAt);
            return (
              <Panel key={p.id} inner="p-4 space-y-3">
                <div>
                  <p className="text-body text-text">{p.title}</p>
                  <p className="text-small text-muted">
                    {formatDate(localDate(s, tz))} {copy.calendar.range(formatTime(s, tz), formatTime(new Date(p.endAt), tz))}
                  </p>
                </div>
                {p.status === "approved" ? (
                  <p role="status" className="text-small text-accent">
                    {copy.calendar.approved}
                  </p>
                ) : (
                  <ProposalActions id={p.id} />
                )}
              </Panel>
            );
          })}
        </div>
      )}

    </section>
  );
}
