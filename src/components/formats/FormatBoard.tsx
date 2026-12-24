"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { copy } from "@/copy";
import { Button, Icon, Tag, cx } from "@/components/ui";
import { Sheet } from "@/components/ui/Sheet";
import { TickButton } from "@/components/ui/TickButton";
import { useToast } from "@/components/ui/Toast";
import { type TaskItem, TaskList, useTaskActions } from "@/components/tasks/TaskList";
import { FORMAT_SPOTS, UNPLACED, type MarkedFormat } from "@/domain/listFormats";
import { placeTaskAction, unplaceTaskAction } from "@/app/(app)/tasks/formats/actions";

export interface BoardSection {
  key: string;
  room?: number;
  tasks: TaskItem[];
}

const spotLabel = (format: MarkedFormat, spot: string) => copy.formats.spots[format]?.[spot] ?? spot;

/**
 * Today's tasks in a list format. Every task is in exactly one section, Not placed yet included, and keeps its
 * tick, its page for editing, its category and its rollover count, as in the Simple list. Move opens a sheet to
 * choose its section; each move can be undone.
 */
export function FormatBoard({ format, sections }: { format: MarkedFormat; sections: BoardSection[] }) {
  const [moving, setMoving] = useState<TaskItem | null>(null);
  const move = (t: TaskItem) => (t.saving ? null : <MoveButton task={t} onMove={setMoving} />);
  const section = (key: string) => sections.find((s) => s.key === key) ?? { key, tasks: [] };
  const unplaced = section(UNPLACED);

  return (
    <div className="flex flex-col gap-5">
      {format === "big3" ? (
        <Big3 big={section("big3")} quick={section("quick")} move={move} />
      ) : (
        FORMAT_SPOTS[format].map((s) => (
          <FormatSectionBlock key={s.key} id={`spot-${s.key}`} title={spotLabel(format, s.key)} section={section(s.key)}>
            <TaskList tasks={section(s.key).tasks} showAdd={false} rowExtra={move} emptyText={copy.formats.emptySpot} />
          </FormatSectionBlock>
        ))
      )}
      <FormatSectionBlock id="spot-unplaced" title={spotLabel(format, UNPLACED)} section={unplaced}>
        <TaskList tasks={unplaced.tasks} rowExtra={move} emptyText={unplaced.tasks.length || sections.some((s) => s.tasks.length) ? "" : copy.home.noTasks} />
      </FormatSectionBlock>
      {moving && <MoveSheet format={format} task={moving} sections={sections} onClose={() => setMoving(null)} />}
    </div>
  );
}

function FormatSectionBlock({ id, title, section, children }: { id: string; title: string; section: BoardSection; children: React.ReactNode }) {
  const n = section.tasks.length;
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h3 id={id} className="flex items-center justify-between gap-2">
        <span className="label text-accent">{title}</span>
        <span className="text-small text-muted">{section.room !== undefined ? copy.formats.roomUsed(n, section.room) : copy.formats.sectionCount(n)}</span>
      </h3>
      {children}
    </section>
  );
}

function MoveButton({ task, onMove }: { task: TaskItem; onMove: (t: TaskItem) => void }) {
  return (
    <button
      type="button"
      onClick={() => onMove(task)}
      aria-label={copy.formats.move(task.title)}
      title={copy.formats.move(task.title)}
      className="flex h-11 w-10 shrink-0 items-center justify-center text-muted hover:text-text"
    >
      <Icon name="forward" size={18} />
    </button>
  );
}

/** Big 3 as large cards, a focus timer on the first open one, and quick wins in two columns. */
function Big3({ big, quick, move }: { big: BoardSection; quick: BoardSection; move: (t: TaskItem) => React.ReactNode }) {
  const bigList = useTaskActions(big.tasks);
  const quickList = useTaskActions(quick.tasks);
  const focusTask = bigList.items.find((t) => !t.done && !t.saving) ?? null;
  return (
    <>
      <FormatSectionBlock id="spot-big3" title={copy.formats.spots.big3?.big3 ?? ""} section={{ ...big, tasks: bigList.items }}>
        {bigList.items.length === 0 && <p className="prewrap text-small text-muted">{copy.formats.emptySpot}</p>}
        <ul className="flex flex-col gap-2">
          {bigList.items.map((t) => (
            <li key={t.id}>
              <FormatCard t={t} big glow={t.id === focusTask?.id} onTick={() => bigList.setDone(t, !t.done)} extra={move(t)} />
              {t.id === focusTask?.id && <FocusTimer title={t.title} />}
            </li>
          ))}
        </ul>
      </FormatSectionBlock>
      <FormatSectionBlock id="spot-quick" title={copy.formats.spots.big3?.quick ?? ""} section={{ ...quick, tasks: quickList.items }}>
        {quickList.items.length === 0 && <p className="prewrap text-small text-muted">{copy.formats.emptySpot}</p>}
        <ul className="grid grid-cols-2 gap-2">
          {quickList.items.map((t) => (
            <li key={t.id} className="min-w-0">
              <FormatCard t={t} onTick={() => quickList.setDone(t, !t.done)} extra={move(t)} />
            </li>
          ))}
        </ul>
      </FormatSectionBlock>
    </>
  );
}

/** A task as a card: tick, its title opening its page, its category and rollover, and Move. */
export function FormatCard({ t, big = false, glow = false, dim = false, onTick, extra }: { t: TaskItem; big?: boolean; glow?: boolean; dim?: boolean; onTick: () => void; extra?: React.ReactNode }) {
  const detail = [t.categoryName, t.goalTitle && copy.tasks.linkedTo(t.goalTitle), !big && t.rolloverCount > 0 ? copy.tasks.rolled(t.rolloverCount) : null].filter(Boolean).join(", ");
  return (
    <div
      className={cx(
        "motion-base flex items-center gap-1.5 rounded-xl border pl-1 transition-[border-color,box-shadow,opacity]",
        big ? "min-h-16" : "min-h-14",
        glow ? "fmt-glow border-accent bg-[#2a1209]" : "border-[#333d43] bg-surface",
        dim && "opacity-60",
      )}
    >
      <TickButton done={t.done} disabled={t.saving} label={t.done ? copy.tasks.reopen(t.title) : copy.tasks.complete(t.title)} onClick={onTick} />
      <Link href={`/tasks/${t.id}`} className="flex min-w-0 flex-1 flex-col justify-center py-1.5 leading-tight">
        <span className={cx("clip-fade", big ? "text-body font-medium" : "text-small", t.done && "text-muted line-through decoration-muted")}>{t.title}</span>
        {detail && <span className="clip-fade text-small text-muted">{detail}</span>}
      </Link>
      {big && t.rolloverCount > 0 && <Tag tone={t.rolloverCount >= 3 ? "alert" : "muted"}>{copy.tasks.rolled(t.rolloverCount)}</Tag>}
      {extra}
    </div>
  );
}

const FOCUS_MS = 50 * 60_000;

/** A 50 minute focus timer with a glowing bar, kept while the page is open. */
function FocusTimer({ title }: { title: string }) {
  const [started, setStarted] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (started === null) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [started]);
  if (started === null) {
    return (
      <Button
        variant="ghost"
        className="mt-1 w-full justify-start text-accent"
        aria-label={copy.formats.focusOn(title)}
        onClick={() => {
          const n = Date.now();
          setNow(n);
          setStarted(n);
        }}
      >
        {copy.formats.focusStart}
      </Button>
    );
  }
  const elapsed = Math.max(0, now - started);
  const done = elapsed >= FOCUS_MS;
  const left = Math.ceil((FOCUS_MS - elapsed) / 60_000);
  return (
    <div className="mt-2 flex flex-col gap-2 px-1" role="group" aria-label={copy.formats.focusOn(title)}>
      <div className="h-[5px] overflow-hidden rounded-[5px] bg-surface" aria-hidden="true">
        <div className="fmt-focus-bar h-full" style={{ transform: `scaleX(${Math.min(1, elapsed / FOCUS_MS)})` }} />
      </div>
      <div className="flex items-center justify-between gap-2">
        <p className="prewrap text-small text-muted" aria-live="polite">
          {done ? copy.formats.focusDone : copy.formats.focusLeft(left)}
        </p>
        <Button variant="ghost" onClick={() => setStarted(null)}>
          {copy.formats.focusStop}
        </Button>
      </div>
    </div>
  );
}

/** Choose a task's section for today. Full sections say so; the task itself never changes. */
function MoveSheet({ format, task, sections, onClose }: { format: MarkedFormat; task: TaskItem; sections: BoardSection[]; onClose: () => void }) {
  const [pending, start] = useTransition();
  const toast = useToast();
  const here = sections.find((s) => s.tasks.some((t) => t.id === task.id))?.key ?? UNPLACED;
  const choose = (spot: string) =>
    start(async () => {
      if (spot === here) return onClose();
      const r = spot === UNPLACED ? await unplaceTaskAction(task.id, format) : await placeTaskAction(task.id, format, spot);
      if (r.error) toast({ message: r.error, tone: "alert" });
      onClose();
    });
  const options = [...FORMAT_SPOTS[format].map((s) => s.key), UNPLACED];
  return (
    <Sheet title={copy.formats.moveTitle(task.title)} onClose={onClose}>
      <p className="prewrap text-small text-muted">{copy.formats.moveIntro}</p>
      <ul className="flex flex-col gap-2">
        {options.map((spot) => {
          const s = sections.find((x) => x.key === spot);
          const n = s?.tasks.length ?? 0;
          const room = s?.room;
          const full = room !== undefined && n >= room && spot !== here;
          const state = spot === here ? copy.formats.hereNow : full ? copy.formats.isFull : room !== undefined ? copy.formats.roomUsed(n, room) : null;
          return (
            <li key={spot}>
              <button
                type="button"
                disabled={pending || full}
                aria-current={spot === here ? "true" : undefined}
                onClick={() => choose(spot)}
                className={cx(
                  "flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border px-4 text-left disabled:opacity-50",
                  spot === here ? "border-accent bg-[#2a1209]" : "border-line bg-bg hover:border-muted",
                )}
              >
                <span className="font-medium">{spotLabel(format, spot)}</span>
                {state && <span className="text-small text-muted">{state}</span>}
              </button>
            </li>
          );
        })}
      </ul>
      {options.some((spot) => {
        const s = sections.find((x) => x.key === spot);
        return s?.room !== undefined && s.tasks.length >= s.room && spot !== here;
      }) && <p className="prewrap text-small text-muted">{copy.formats.full}</p>}
    </Sheet>
  );
}
