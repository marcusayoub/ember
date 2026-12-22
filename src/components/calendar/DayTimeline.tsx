"use client";

import { useEffect, useRef, useState } from "react";
import { copy, formatTime } from "@/copy";
import { dayBounds, displayTitle, layoutDay, timelineStart, type ViewEvent } from "@/domain/calendarView";

/** Height of one hour on the timeline, in pixels. */
const HOUR = 60;
/** Short events still get a block big enough to read and tap. */
const MIN_BLOCK = 28;
/** Room above the first hour and below the last, so their labels are not cut off. */
const PAD = 10;
const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Today as a column of hours. Blocks are sized by duration, overlapping events share the width,
 * finished events are dimmed, and the turquoise Now line moves with the clock.
 */
export function DayTimeline({ events, day, tz, now, onOpen }: { events: ViewEvent[]; day: string; tz: string; now: number; onOpen: (e: ViewEvent) => void }) {
  const [expanded, setExpanded] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const blocks = layoutDay(events, day, tz);
  const { start: d0, end: d1 } = dayBounds(day, tz);
  const { startMinute, earlier } = timelineStart(blocks, expanded, (now - d0) / 60_000);
  const endMinute = Math.round((d1 - d0) / 60_000);
  const height = ((endMinute - startMinute) / 60) * HOUR + PAD * 2;
  const nowMinute = (now - d0) / 60_000;
  const showNow = nowMinute >= startMinute && nowMinute <= endMinute;
  const y = (min: number) => PAD + ((min - startMinute) / 60) * HOUR;
  const nowY = y(nowMinute);

  // On open, put Now about a third of the way down the box. Only once, so reading is never interrupted.
  const scrolled = useRef(false);
  useEffect(() => {
    const el = scroller.current;
    if (!el || scrolled.current) return;
    scrolled.current = true;
    if (showNow) el.scrollTop = Math.max(0, nowY - el.clientHeight / 3);
  }, [showNow, nowY]);

  const hours: number[] = [];
  for (let m = Math.ceil(startMinute / 60) * 60; m <= endMinute; m += 60) hours.push(m);
  const visible = blocks.filter((b) => b.bottom > startMinute);

  return (
    <div className="flex flex-col gap-2">
      {(earlier.length > 0 || expanded) && (
        <button type="button" onClick={() => setExpanded(!expanded)} aria-expanded={expanded} className="label min-h-11 rounded-pill border border-line bg-[var(--cal-5)] px-4 text-left text-[var(--cal-1)] hover:text-text">
          {expanded ? copy.calendar.hideEarlier : copy.calendar.earlier(earlier.length)}
        </button>
      )}
      <div ref={scroller} role="region" aria-label={copy.calendar.timelineLabel} tabIndex={0} className="relative h-[min(60svh,34rem)] overflow-y-auto overscroll-contain rounded-card border border-line bg-[var(--cal-6)]">
        <div className="relative" style={{ height }}>
          {hours.map((m) => (
            <div key={m} className="absolute inset-x-0 flex" style={{ top: y(m) }} aria-hidden="true">
              <span className="w-12 shrink-0 pl-2 text-label leading-none text-[var(--cal-1)] [transform:translateY(-50%)]">{`${pad((m / 60) % 24)}:00`}</span>
              <span className="mt-0 h-px flex-1 bg-[var(--cal-4)]" />
            </div>
          ))}

          <ul className="absolute inset-y-0 right-1 left-12">
            {visible.map((b) => {
              const e = b.event;
              const top = y(Math.max(b.top, startMinute));
              const h = Math.max(MIN_BLOCK, y(b.bottom) - top) - 2;
              const past = e.end <= now;
              const current = e.start <= now && e.end > now;
              const title = displayTitle(e.title) || copy.calendar.untitled;
              const time = copy.calendar.range(formatTime(new Date(e.start), tz), formatTime(new Date(e.end), tz));
              return (
                <li key={e.key} className="absolute px-px" style={{ top: top + 1, height: h, left: `${(b.col / b.cols) * 100}%`, width: `${100 / b.cols}%` }}>
                  <button
                    type="button"
                    onClick={() => onOpen(e)}
                    data-past={past || undefined}
                    className={`block h-full w-full overflow-hidden rounded-check border-l-[3px] px-2 py-1 text-left transition-opacity motion-fast ${
                      current ? "border-[var(--cal-now)] bg-[var(--cal-2)]" : "border-[var(--cal-1)] bg-[var(--cal-3)]"
                    } ${past ? "opacity-45" : ""}`}
                  >
                    {/* Long titles are cut at the block's edge with a short fade; the sheet shows them whole. */}
                    <span className="cal-fade flex h-full flex-col items-start overflow-hidden">
                      <span className="text-small font-semibold break-words text-text">{title}</span>
                      {/* Too short to show the time: it is still read out, after the title. */}
                      <span className={h >= 44 ? "text-label text-text/80" : "sr-only"}>
                        {time}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>

          {showNow && (
            <div className="pointer-events-none absolute inset-x-0 z-10 flex items-center" style={{ top: nowY, transform: "translateY(-50%)" }} data-testid="now-line">
              <span className="ml-1 rounded-pill bg-[var(--cal-now)] px-1.5 text-label font-bold leading-4 text-[var(--cal-6)]">{copy.calendar.now}</span>
              <span className="h-0.5 flex-1 bg-[var(--cal-now)]" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
