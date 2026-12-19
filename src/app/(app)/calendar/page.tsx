import { copy, formatTime } from "@/copy";
import { ConnectionTag } from "@/components/calendar/ConnectionTag";
import { ProposalActions } from "@/components/calendar/ProposalCard";
import { LinkButton, Notice, PageTitle, Panel, SectionHeading } from "@/components/ui";
import { addDays, formatDate, localDate } from "@/domain/dates";
import { getGoogle } from "@/integrations/registry";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { calendarConnection, upcomingEvents } from "@/server/services/calendar";
import { pendingProposals, recentlyApproved } from "@/server/services/proposals";

export const dynamic = "force-dynamic";

export default async function CalendarPage() {
  const ctx = makeCtx(getDb());
  const tz = ctx.settings.timezone;
  const conn = calendarConnection(ctx);
  const { events, failed, lastUpdated } = await upcomingEvents(ctx);
  const proposals = [...pendingProposals(ctx).filter((p) => new Date(p.endAt) > ctx.now), ...recentlyApproved(ctx)];
  const days = Array.from({ length: 8 }, (_, i) => addDays(ctx.today, i));
  const dayOf = (e: (typeof events)[number]) => (e.allDay ? e.start.toISOString().slice(0, 10) : localDate(e.start, tz));
  return (
    <div className="flex flex-col gap-4">
      <PageTitle action={<ConnectionTag state={conn.state} demo={getGoogle()?.kind === "fake"} />}>{copy.calendar.title}</PageTitle>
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

      {proposals.length > 0 && (
        <section aria-labelledby="proposals-heading" className="space-y-3">
          <SectionHeading id="proposals-heading">{copy.calendar.proposals}</SectionHeading>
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
                  <p role="status" className="text-small text-neon">
                    {copy.calendar.approved}
                  </p>
                ) : (
                  <ProposalActions id={p.id} />
                )}
              </Panel>
            );
          })}
        </section>
      )}

      {conn.state !== "off" && conn.state !== "disconnected" && (
        <section aria-labelledby="events-heading" className="space-y-3">
          <SectionHeading id="events-heading">{copy.calendar.next7}</SectionHeading>
          {days.map((d) => {
            const list = events.filter((e) => dayOf(e) === d);
            return (
              <div key={d} className="border-b border-line pb-2">
                <h3 className="label py-2 text-muted">{d === ctx.today ? `${copy.calendar.today}, ${formatDate(d)}` : formatDate(d)}</h3>
                {list.length === 0 ? (
                  <p className="text-small text-muted">{copy.calendar.noEvents}</p>
                ) : (
                  <ul className="space-y-1">
                    {list.map((e) => (
                      <li key={`${e.calendarId}:${e.id}`} className="grid grid-cols-[8rem_1fr] gap-3 text-body">
                        <span className="text-small text-muted">{e.allDay ? copy.calendar.allDay : copy.calendar.range(formatTime(e.start, tz), formatTime(e.end, tz))}</span>
                        {/* Event titles are calendar data, shown as written. */}
                        <span className="break-words text-text">{e.title}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </section>
      )}
    </div>
  );
}
