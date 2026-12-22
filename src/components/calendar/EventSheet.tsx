"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { copy, formatMinutes, formatTime } from "@/copy";
import { Icon } from "@/components/ui/Icon";
import { displayTitle, eventDay, zoneCity, type ViewEvent } from "@/domain/calendarView";
import { dayOfWeek, formatShortDate, localDate } from "@/domain/dates";

/**
 * A modal sheet on the native dialog element: it traps focus, closes on Escape and hands focus
 * back to the tapped event. It rises from the bottom on a phone and sits centred on wider screens.
 */
export function Sheet({ open, onClose, label, children }: { open: boolean; onClose: () => void; label: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-label={label}
      onClose={onClose}
      onClick={(e) => {
        // A tap on the backdrop lands on the dialog itself.
        if (e.target === e.currentTarget) onClose();
      }}
      className="panel-in m-0 mt-auto max-h-[85svh] w-full max-w-none rounded-t-card border-t border-line bg-[var(--cal-5)] p-0 text-text backdrop:bg-black/70 sm:m-auto sm:max-w-md sm:rounded-card sm:border"
    >
      {open && (
        <div className="flex flex-col gap-4 px-4 pt-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
          <div className="flex justify-end">
            <button type="button" onClick={onClose} aria-label={copy.calendar.close} className="-m-2 flex h-11 w-11 items-center justify-center text-muted hover:text-text">
              <Icon name="close" size={20} aria-hidden="true" />
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-3">
      <dt className="label pt-0.5 text-muted">{label}</dt>
      <dd className="text-body break-words text-text">{children}</dd>
    </div>
  );
}

function rangeIn(e: ViewEvent, tz: string, appDay: string): string {
  const s = new Date(e.start);
  const range = copy.calendar.range(formatTime(s, tz), formatTime(new Date(e.end), tz));
  const day = localDate(s, tz);
  // Another zone can put the event on a different date, so name it when it differs.
  return day === appDay ? range : `${copy.calendar.dayRow(dayOfWeek(day), formatShortDate(day))} ${range}`;
}

/** Full title, time, length and location of one event, plus its time in the other zone that matters. */
export function EventDetails({ event, tz, otherZone }: { event: ViewEvent; tz: string; otherZone: string | null }) {
  const day = eventDay(event, tz);
  const dayText = copy.calendar.dayRow(dayOfWeek(day), formatShortDate(day));
  // The zone it was planned in wins; otherwise the phone's zone when it differs from the app's.
  const other = event.timeZone && event.timeZone !== tz ? event.timeZone : otherZone && otherZone !== tz ? otherZone : null;
  return (
    <>
      {/* Event titles are calendar data. Only an all capitals title is shown in sentence case. */}
      <h3 className="text-heading font-bold break-words text-text">{displayTitle(event.title) || copy.calendar.untitled}</h3>
      <dl className="flex flex-col gap-3">
        <Row label={copy.calendar.when}>
          {event.allDay ? `${dayText} ${copy.calendar.allDay}` : `${dayText} ${copy.calendar.range(formatTime(new Date(event.start), tz), formatTime(new Date(event.end), tz))}`}
        </Row>
        {!event.allDay && <Row label={copy.calendar.length}>{formatMinutes((event.end - event.start) / 60_000)}</Row>}
        {other && !event.allDay && <Row label={copy.calendar.otherZone(zoneCity(other))}>{rangeIn(event, other, day)}</Row>}
        {event.location && <Row label={copy.calendar.location}>{event.location}</Row>}
      </dl>
    </>
  );
}
