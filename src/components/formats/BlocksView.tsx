"use client";

import { useTransition } from "react";
import { copy } from "@/copy";
import { Button, Tag, cx } from "@/components/ui";
import { TickButton } from "@/components/ui/TickButton";
import { useToast } from "@/components/ui/Toast";
import { type TaskItem, TaskList, useTaskActions } from "@/components/tasks/TaskList";
import type { BlocksView as BlocksData } from "@/server/services/listFormats";
import { addBlocksToCalendarAction, fitBlocksAction } from "@/app/(app)/tasks/formats/actions";
import Link from "next/link";
import type { BoardSection } from "./FormatBoard";

/** Pixels per minute on the timeline: half an hour is tall enough to tap. */
const PX = 1.8;
const LEFT = 52;

export const hhmm = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

/**
 * Day blocks: today as a timeline. Calendar events show greyed as busy time, each task sits at its time, a glowing
 * line marks now, and one free gap after work is kept as a break. Fit my tasks fills free time in the app only; Add
 * to calendar makes normal time blocks that wait for approval.
 */
export function BlocksView({ data, blocks, rest, move }: { data: BlocksData; blocks: BoardSection; rest: BoardSection; move: (t: TaskItem) => React.ReactNode }) {
  const list = useTaskActions(blocks.tasks);
  const [pending, start] = useTransition();
  const toast = useToast();
  const timed = list.items.filter((t) => data.times[t.id]).sort((a, b) => (data.times[a.id]?.start ?? 0) - (data.times[b.id]?.start ?? 0));
  const untimed = list.items.filter((t) => !data.times[t.id]);
  const height = (data.to - data.from) * PX;
  const y = (min: number) => (min - data.from) * PX;
  const hours: number[] = [];
  for (let h = Math.ceil(data.from / 60) * 60; h <= data.to; h += 60) hours.push(h);

  // The first free gap of 15 minutes or more between two blocks, with no event in it, is the break.
  let rest15: { start: number; end: number } | null = null;
  for (let i = 0; i + 1 < timed.length && !rest15; i++) {
    const a = data.times[timed[i]?.id ?? 0];
    const b = data.times[timed[i + 1]?.id ?? 0];
    if (!a || !b) continue;
    const gap = { start: a.start + a.minutes, end: b.start };
    if (gap.end - gap.start >= 15 && !data.events.some((e) => e.start < gap.end && e.end > gap.start)) rest15 = gap;
  }

  const act = (fn: () => Promise<{ error?: string }>) =>
    start(async () => {
      const r = await fn().catch(() => ({ error: copy.app.saveFailed }));
      if (r.error) toast({ message: r.error, tone: "alert" });
    });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" disabled={pending} onClick={() => act(fitBlocksAction)}>
          {copy.formats.blocksFit}
        </Button>
        {data.connected ? (
          <Button variant="secondary" disabled={pending || timed.length === 0} onClick={() => act(addBlocksToCalendarAction)}>
            {copy.formats.blocksAdd}
          </Button>
        ) : (
          <Tag>{copy.app.notConnected}</Tag>
        )}
      </div>
      <p className="prewrap text-small text-muted">{data.connected ? copy.formats.blocksAddHint : copy.formats.blocksNotConnected}</p>

      <section aria-label={copy.formats.blocksTimeline}>
        <ol className="relative" style={{ height }}>
          {hours.map((h) => (
            <li key={`h${h}`} aria-hidden="true" className="absolute inset-x-0 border-t border-line/40" style={{ top: y(h) }}>
              <span className="absolute -top-2.5 left-0 text-small text-muted">{hhmm(h)}</span>
            </li>
          ))}
          {data.events.map((e) => {
            const s = Math.max(e.start, data.from);
            const en = Math.min(e.end, data.to);
            return (
              <li key={e.key} className="fmt-busy-block absolute right-0 overflow-hidden px-2.5 py-1 text-small text-muted" style={{ left: LEFT, top: y(s), height: Math.max(18, (en - s) * PX - 2) }}>
                <span className="sr-only">{copy.formats.busyAt(e.title, hhmm(e.start), hhmm(e.end))}</span>
                <span aria-hidden="true" className="clip-fade block">
                  {e.title}
                </span>
              </li>
            );
          })}
          {rest15 && (
            <li className="absolute right-0 flex items-center px-3 text-small text-[#ff9a5c]" style={{ left: LEFT, top: y(rest15.start), height: (rest15.end - rest15.start) * PX }}>
              {copy.formats.blocksBreak}
            </li>
          )}
          {timed.map((t) => {
            const tm = data.times[t.id];
            if (!tm) return null;
            const now = data.now !== null && data.now >= tm.start && data.now < tm.start + tm.minutes;
            return (
              <li key={t.id} className="absolute right-0" style={{ left: LEFT, top: y(tm.start) + 1, height: Math.max(44, tm.minutes * PX - 3) }}>
                <div
                  className={cx(
                    "flex h-full items-center gap-1 overflow-hidden rounded-xl border pl-0.5",
                    now && !t.done ? "fmt-glow border-accent bg-[#2a1209]" : "border-[#333d43] bg-surface",
                  )}
                >
                  <TickButton done={t.done} disabled={t.saving} label={t.done ? copy.tasks.reopen(t.title) : copy.tasks.complete(t.title)} onClick={() => list.setDone(t, !t.done)} />
                  <Link href={`/tasks/${t.id}`} className="flex min-w-0 flex-1 flex-col justify-center leading-tight">
                    <span className={cx("clip-fade text-small font-medium", t.done && "text-muted line-through decoration-muted")}>{t.title}</span>
                    <span className="clip-fade text-small text-muted">
                      {copy.calendar.range(hhmm(tm.start), hhmm(tm.start + tm.minutes))}
                      {t.categoryName ? `, ${t.categoryName}` : ""}
                    </span>
                  </Link>
                  {move(t)}
                </div>
              </li>
            );
          })}
          {data.now !== null && (
            <li aria-hidden="true" className="fmt-now-line absolute right-0" style={{ left: LEFT - 6, top: y(data.now) }}>
              <span className="sr-only">{copy.formats.blocksNow}</span>
            </li>
          )}
        </ol>
      </section>

      {untimed.length > 0 && (
        <section aria-labelledby="spot-untimed" className="flex flex-col gap-2">
          <h3 id="spot-untimed" className="label text-accent">
            {copy.formats.blocksNoTime}
          </h3>
          <TaskList tasks={untimed} showAdd={false} rowExtra={move} emptyText="" />
        </section>
      )}
      <section aria-labelledby="spot-unplaced" className="flex flex-col gap-2">
        <h3 id="spot-unplaced" className="flex items-center justify-between gap-2">
          <span className="label text-accent">{copy.formats.spots.blocks?.unplaced}</span>
          <span className="text-small text-muted">{copy.formats.sectionCount(rest.tasks.length)}</span>
        </h3>
        <TaskList tasks={rest.tasks} rowExtra={move} emptyText={rest.tasks.length || blocks.tasks.length ? "" : copy.home.noTasks} />
      </section>
    </div>
  );
}
