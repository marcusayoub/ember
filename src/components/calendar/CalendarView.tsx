"use client";

import { useEffect, useRef, useState } from "react";
import { copy, formatTime } from "@/copy";
import { Icon } from "@/components/ui/Icon";
import { displayTitle, eventsOn, STARTING_GRACE_MS, untilParts, upNext, type ViewEvent } from "@/domain/calendarView";
import { addDays, dayOfWeek, formatShortDate, localDate } from "@/domain/dates";
import { DayTimeline } from "./DayTimeline";
import { EventDetails, Sheet } from "./EventSheet";
import { usePhoneZone, ZoneBanner } from "./ZoneControls";

/**
 * The clock in the browser. The first render uses the server's time so the page hydrates cleanly.
 * When the server's clock is pinned (demo and tests) the page runs on from that moment instead.
 */
function useNow(serverNow: number, pinned: boolean, every: number): number {
  const [now, setNow] = useState(serverNow);
  const mountedAt = useRef<number | null>(null);
  useEffect(() => {
    mountedAt.current ??= Date.now();
    const tick = () => setNow(pinned ? serverNow + (Date.now() - (mountedAt.current ?? Date.now())) : Date.now());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, every);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [serverNow, pinned, every]);
  return now;
}

function UpNextCard({ events, tz, now, onOpen }: { events: ViewEvent[]; tz: string; now: number; onOpen: (e: ViewEvent) => void }) {
  const next = upNext(events, now, tz);
  if (!next) {
    return (
      <div className="rounded-card border border-line bg-[var(--cal-5)] px-4 py-4">
        <p className="label text-[var(--cal-1)]">{copy.calendar.upNext}</p>
        <p className="mt-1 text-body text-text">{copy.calendar.nothingNext}</p>
      </div>
    );
  }
  const e = next.event;
  const start = formatTime(new Date(e.start), tz);
  const time = copy.calendar.range(start, formatTime(new Date(e.end), tz));
  const ms = e.start - now;
  const until = ms <= 0 && ms > -STARTING_GRACE_MS ? copy.calendar.startingNow : copy.calendar.inTime(untilParts(ms).h, untilParts(ms).m);
  const title = displayTitle(e.title) || copy.calendar.untitled;
  return (
    <button type="button" onClick={() => onOpen(e)} className="group flex w-full flex-col gap-1 rounded-card border border-line border-l-[3px] border-l-[var(--cal-now)] bg-[var(--cal-5)] px-4 py-4 text-left hover:bg-[var(--cal-4)]" data-testid="up-next">
      <span className="label text-[var(--cal-1)]">{copy.calendar.upNext}</span>
      <span className="cal-fade max-h-14 overflow-hidden text-heading font-bold break-words text-text">{title}</span>
      <span className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span className="text-small text-[var(--cal-1)]">{next.when === "tomorrow" ? copy.calendar.tomorrowAt(start) : time}</span>
        {next.when === "today" && (
          <span className="font-display text-heading text-[var(--cal-now)]">
            {until}
          </span>
        )}
      </span>
    </button>
  );
}

function AllDayStrip({ events, onOpen }: { events: ViewEvent[]; onOpen: (e: ViewEvent) => void }) {
  if (events.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-2" aria-label={copy.calendar.allDay}>
      {events.map((e) => (
        <li key={e.key} className="max-w-full">
          <button type="button" onClick={() => onOpen(e)} className="flex min-h-11 max-w-full items-center gap-2 rounded-pill border border-line bg-[var(--cal-4)] px-4 text-left text-small hover:bg-[var(--cal-3)]">
            <span className="label shrink-0 text-[var(--cal-1)]">{copy.calendar.allDay}</span>
            <span className="break-words text-text">{displayTitle(e.title) || copy.calendar.untitled}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function WeekAhead({ events, today, tz, onOpen }: { events: ViewEvent[]; today: string; tz: string; onOpen: (e: ViewEvent) => void }) {
  const days = Array.from({ length: 6 }, (_, i) => addDays(today, i + 1));
  return (
    <div className="flex flex-col gap-2">
      <h3 className="label text-[var(--cal-1)]">{copy.calendar.next6}</h3>
      <ul className="border-t border-line">
        {days.map((d) => {
          const list = eventsOn(events, d, tz);
          const name = copy.calendar.dayRow(dayOfWeek(d), formatShortDate(d));
          const count = list.length === 0 ? copy.calendar.noEvents : copy.calendar.eventCount(list.length);
          if (list.length === 0) {
            return (
              <li key={d} className="flex min-h-12 items-center justify-between gap-3 border-b border-line px-1 text-body">
                <span className="text-text">{name}</span>
                <span className="text-small text-[var(--cal-2)]">{count}</span>
              </li>
            );
          }
          return (
            <li key={d} className="border-b border-line">
              <details className="group">
                <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-1 text-body [&::-webkit-details-marker]:hidden">
                  <span className="text-text">{name}</span>
                  <span className="flex items-center gap-2 text-small text-[var(--cal-1)]">
                    {count}
                    <Icon name="forward" size={16} aria-hidden="true" className="transition-transform motion-fast group-open:rotate-90" />
                  </span>
                </summary>
                <ul className="flex flex-col pb-2">
                  {list.map((e) => (
                    <li key={e.key}>
                      <button type="button" onClick={() => onOpen(e)} className="grid min-h-11 w-full grid-cols-[7.5rem_minmax(0,1fr)] items-baseline gap-3 px-1 py-2 text-left hover:bg-[var(--cal-5)]">
                        <span className="text-small text-[var(--cal-1)]">{e.allDay ? copy.calendar.allDay : copy.calendar.range(formatTime(new Date(e.start), tz), formatTime(new Date(e.end), tz))}</span>
                        <span className="text-body break-words text-text">{displayTitle(e.title) || copy.calendar.untitled}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </details>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Up next, today's timeline and the next six days, all in the app's time zone. */
export function CalendarView({ events, tz, serverNow, pinned }: { events: ViewEvent[]; tz: string; serverNow: number; pinned: boolean }) {
  const now = useNow(serverNow, pinned, 30_000);
  const phone = usePhoneZone();
  const [open, setOpen] = useState<ViewEvent | null>(null);
  const today = localDate(new Date(now), tz);
  const todays = eventsOn(events, today, tz);
  const allDay = todays.filter((e) => e.allDay);
  const timed = events.filter((e) => !e.allDay);
  return (
    <div className="flex flex-col gap-4">
      <ZoneBanner tz={tz} />
      <UpNextCard events={events} tz={tz} now={now} onOpen={setOpen} />
      <div className="flex flex-col gap-2">
        <AllDayStrip events={allDay} onOpen={setOpen} />
        {todays.length === 0 && <p className="text-small text-[var(--cal-1)]">{copy.calendar.noEventsToday}</p>}
        <DayTimeline events={timed} day={today} tz={tz} now={now} onOpen={setOpen} />
      </div>
      <WeekAhead events={events} today={today} tz={tz} onOpen={setOpen} />
      <Sheet open={open !== null} onClose={() => setOpen(null)} label={copy.calendar.eventDetails}>
        {open && <EventDetails event={open} tz={tz} otherZone={phone} />}
      </Sheet>
    </div>
  );
}
