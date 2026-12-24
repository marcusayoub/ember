"use client";

import Link from "next/link";
import { useEffect, useOptimistic, useState, useTransition } from "react";
import { copy } from "@/copy";
import { Button, Icon, Tag, cx } from "@/components/ui";
import { Sheet } from "@/components/ui/Sheet";
import { TickButton } from "@/components/ui/TickButton";
import { useToast } from "@/components/ui/Toast";
import { type TaskItem, TaskList, useTaskActions } from "@/components/tasks/TaskList";
import { FORMAT_SPOTS, UNPLACED, type MarkedFormat } from "@/domain/listFormats";
import { placeTaskAction, rankSpotAction, unplaceTaskAction } from "@/app/(app)/tasks/formats/actions";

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
export function FormatBoard({
  format,
  date,
  sections,
  tomorrow,
}: {
  format: MarkedFormat;
  date: string;
  sections: BoardSection[];
  /** In the evening, Six in order also offers tomorrow's tasks, so the six can be chosen the night before. */
  tomorrow?: { date: string; sections: BoardSection[] };
}) {
  const [moving, setMoving] = useState<{ task: TaskItem; sections: BoardSection[] } | null>(null);
  const moveIn = (list: BoardSection[]) =>
    function moveControl(t: TaskItem) {
      return t.saving ? null : <MoveButton task={t} onMove={(task) => setMoving({ task, sections: list })} />;
    };
  const move = moveIn(sections);
  const section = (key: string) => sections.find((s) => s.key === key) ?? { key, tasks: [] };
  const unplaced = section(UNPLACED);

  return (
    <div className="flex flex-col gap-5">
      {format === "big3" ? (
        <Big3 big={section("big3")} quick={section("quick")} move={move} />
      ) : format === "o135" ? (
        <>
          <SpotCards id="spot-big" title={spotLabel(format, "big")} section={section("big")} move={move} big />
          <SpotCards id="spot-medium" title={spotLabel(format, "medium")} section={section("medium")} move={move} />
          <SpotCards id="spot-small" title={spotLabel(format, "small")} section={section("small")} move={move} compact />
        </>
      ) : format === "six" ? (
        <SpotCards id="spot-six" title={spotLabel(format, "six")} section={section("six")} move={move} focus ranked={{ format, spot: "six", date }} />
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
      {format === "six" && tomorrow && <TomorrowSix tomorrow={tomorrow} moveIn={moveIn} />}
      {moving && <MoveSheet format={format} task={moving.task} sections={moving.sections} onClose={() => setMoving(null)} />}
    </div>
  );
}

/** Tomorrow's six, chosen the evening before. Tomorrow's tasks are placed for their own day. */
function TomorrowSix({ tomorrow, moveIn }: { tomorrow: { date: string; sections: BoardSection[] }; moveIn: (list: BoardSection[]) => (t: TaskItem) => React.ReactNode }) {
  const move = moveIn(tomorrow.sections);
  const six = tomorrow.sections.find((s) => s.key === "six") ?? { key: "six", room: 6, tasks: [] };
  const rest = tomorrow.sections.find((s) => s.key === UNPLACED) ?? { key: UNPLACED, tasks: [] };
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-line p-3">
      <p className="prewrap text-small text-muted">{copy.formats.tomorrowSixIntro}</p>
      <SpotCards id="spot-tomorrow-six" title={copy.formats.tomorrowSix} section={six} move={move} ranked={{ format: "six", spot: "six", date: tomorrow.date }} />
      <FormatSectionBlock id="spot-tomorrow-rest" title={copy.formats.tomorrowNotPicked} section={rest}>
        <TaskList tasks={rest.tasks} rowExtra={move} addDate={tomorrow.date} emptyText="" />
      </FormatSectionBlock>
    </div>
  );
}

/**
 * One section of a format as cards. focus makes the first open task glow and dims the other open ones, still
 * readable and tappable. ranked adds Move up and Move down, saved as that day's order.
 */
function SpotCards({
  id,
  title,
  section,
  move,
  big = false,
  compact = false,
  focus = false,
  ranked,
}: {
  id: string;
  title: string;
  section: BoardSection;
  move: (t: TaskItem) => React.ReactNode;
  big?: boolean;
  compact?: boolean;
  focus?: boolean;
  ranked?: { format: MarkedFormat; spot: string; date: string };
}) {
  const list = useTaskActions(section.tasks);
  const [order, setOrder] = useOptimistic(list.items.map((t) => t.id));
  const [, start] = useTransition();
  const toast = useToast();
  const byId = new Map(list.items.map((t) => [t.id, t]));
  const items = [...order.map((id) => byId.get(id)).filter((t): t is TaskItem => Boolean(t)), ...list.items.filter((t) => !order.includes(t.id))];
  const first = focus ? items.find((t) => !t.done && !t.saving) : undefined;
  const full = section.room !== undefined && items.length >= section.room;
  const shift = (from: number, to: number) => {
    if (!ranked || to < 0 || to >= items.length) return;
    const ids = items.map((t) => t.id);
    const [moved] = ids.splice(from, 1);
    if (moved === undefined) return;
    ids.splice(to, 0, moved);
    start(async () => {
      setOrder(ids);
      const r = await rankSpotAction(ranked.format, ranked.spot, ranked.date, ids.filter((x) => x > 0)).catch(() => ({ error: copy.app.saveFailed }));
      if (r.error) toast({ message: r.error, tone: "alert" });
    });
  };
  return (
    <FormatSectionBlock id={id} title={title} section={{ ...section, tasks: items }}>
      {items.length === 0 && <p className="prewrap text-small text-muted">{copy.formats.emptySpot}</p>}
      <ol className="flex flex-col gap-2">
        {items.map((t, i) => (
          <li key={t.id} className="flex items-center gap-1.5">
            {ranked && (
              <span className="w-5 shrink-0 text-center text-small font-medium text-accent">
                <span aria-hidden="true">{i + 1}</span>
                <span className="sr-only">{copy.formats.rankOf(i + 1)}</span>
              </span>
            )}
            <div className="min-w-0 flex-1">
              <FormatCard
                t={t}
                big={big}
                compact={compact}
                glow={t.id === first?.id}
                dim={Boolean(first) && !t.done && t.id !== first?.id}
                onTick={() => list.setDone(t, !t.done)}
                extra={
                  <>
                    {ranked && (
                      <>
                        <RankButton label={copy.formats.moveUp(t.title)} disabled={i === 0} onClick={() => shift(i, i - 1)} up />
                        <RankButton label={copy.formats.moveDown(t.title)} disabled={i === items.length - 1} onClick={() => shift(i, i + 1)} />
                      </>
                    )}
                    {move(t)}
                  </>
                }
              />
            </div>
          </li>
        ))}
      </ol>
      {full && <p className="prewrap text-small text-muted">{copy.formats.sectionFull}</p>}
    </FormatSectionBlock>
  );
}

function RankButton({ label, onClick, disabled, up = false }: { label: string; onClick: () => void; disabled: boolean; up?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className="flex h-11 w-9 shrink-0 items-center justify-center text-muted hover:text-text disabled:opacity-30"
    >
      <Icon name="up" size={18} className={up ? "" : "rotate-180"} />
    </button>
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
export function FormatCard({
  t,
  big = false,
  compact = false,
  glow = false,
  dim = false,
  onTick,
  extra,
}: {
  t: TaskItem;
  big?: boolean;
  compact?: boolean;
  glow?: boolean;
  dim?: boolean;
  onTick: () => void;
  extra?: React.ReactNode;
}) {
  const detail = [t.categoryName, t.goalTitle && copy.tasks.linkedTo(t.goalTitle), !big && t.rolloverCount > 0 ? copy.tasks.rolled(t.rolloverCount) : null].filter(Boolean).join(", ");
  return (
    <div
      className={cx(
        "motion-base flex items-center gap-1.5 rounded-xl border pl-1 transition-[border-color,box-shadow,opacity]",
        big ? "min-h-16" : compact ? "min-h-12" : "min-h-14",
        glow ? "fmt-glow border-accent bg-[#2a1209]" : "border-[#333d43] bg-surface",
        dim && "opacity-55",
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
