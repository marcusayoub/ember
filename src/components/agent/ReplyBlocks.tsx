"use client";

import Link from "next/link";
import { copy } from "@/copy";
import { cx } from "@/components/ui";
import { Icon } from "@/components/ui/Icon";
import { isAppHref, type ReplyBlock, type ReplyRow, type StatTile } from "@/domain/replyBlocks";
import { AgentText } from "./AgentText";

const b = copy.ember.blocks;

/**
 * Draws Ember's reply blocks. Numbers, names and states arrive filled in from the data; nothing here works one out.
 * Choices show only on the newest reply, and only while Ember is free to take the next message.
 */
export function ReplyBlocks({
  blocks,
  choicesActive,
  onChoice,
  onNavigate,
}: {
  blocks: ReplyBlock[];
  choicesActive: boolean;
  onChoice: (text: string) => void;
  onNavigate: () => void;
}) {
  return (
    <div className="space-y-3">
      {blocks.map((block, i) => {
        switch (block.type) {
          case "line":
            return <AgentText key={i} text={block.text} />;
          case "stats":
            return <Tiles key={i} tiles={block.tiles} />;
          case "rows":
            return <Rows key={i} label={b.rows[block.kind]} rows={block.rows} onNavigate={onNavigate} />;
          case "plan":
            return (
              <section key={i} aria-label={b.plan} className="space-y-2">
                <ol className="space-y-2 border-l-2 border-accent pl-3">
                  {block.steps.map((s, j) => (
                    <li key={j} className="grid grid-cols-[3rem_1fr] items-baseline gap-2">
                      <span className="label tabular-nums text-accent">{s.time ?? ""}</span>
                      <span className="text-body text-text">{s.text}</span>
                    </li>
                  ))}
                </ol>
                <p className="text-small text-muted">{b.planNote}</p>
              </section>
            );
          case "tip":
            return (
              <aside key={i} className="space-y-1 rounded-field border-l-4 border-accent bg-surface px-3 py-2">
                <p className="label text-accent">{b.tip}</p>
                <p className="prewrap text-body text-text">{block.text}</p>
              </aside>
            );
          case "choices":
            return choicesActive ? (
              <ul key={i} aria-label={b.choices} className="flex flex-wrap gap-2">
                {block.options.map((o) => (
                  <li key={o}>
                    <button
                      type="button"
                      onClick={() => onChoice(o)}
                      className="motion-fast min-h-11 rounded-pill border border-accent px-4 py-2 text-left text-small text-text transition-colors hover:bg-accent/10"
                    >
                      {o}
                    </button>
                  </li>
                ))}
              </ul>
            ) : null;
          case "links":
            return (
              <ul key={i} aria-label={b.links} className="flex flex-wrap gap-2">
                {block.items
                  .filter((l) => isAppHref(l.href))
                  .map((l) => (
                    <li key={l.href}>
                      <Link
                        href={l.href}
                        onClick={onNavigate}
                        className="motion-fast inline-flex min-h-11 items-center gap-2 rounded-pill border border-line px-4 py-2 text-small text-text transition-colors hover:border-accent"
                      >
                        <span className="break-words">{l.label}</span>
                        <Icon name="forward" size={14} className="shrink-0 text-muted" />
                      </Link>
                    </li>
                  ))}
              </ul>
            );
        }
      })}
    </div>
  );
}

function Tiles({ tiles }: { tiles: StatTile[] }) {
  return (
    <ul aria-label={b.numbers} className={cx("grid gap-2", tiles.length > 1 && "grid-cols-2")}>
      {tiles.map((t) => (
        <li key={t.label} className="flex min-w-0 flex-col gap-1 rounded-card border border-line bg-surface p-3">
          <span className="label break-words text-muted">{t.label}</span>
          <span className="text-heading font-extrabold tabular-nums text-text">{t.value}</span>
          {t.detail && <span className="text-small break-words text-muted">{t.detail}</span>}
          {t.change && <span className="text-small break-words text-muted">{t.change}</span>}
        </li>
      ))}
    </ul>
  );
}

function Rows({ label, rows, onNavigate }: { label: string; rows: ReplyRow[]; onNavigate: () => void }) {
  return (
    <ul aria-label={label} className="space-y-1">
      {rows.map((r) => (
        <li key={r.href}>
          <Link
            href={isAppHref(r.href) ? r.href : "/"}
            onClick={onNavigate}
            className="motion-fast flex min-h-11 items-center gap-3 rounded-field border border-line bg-surface px-3 py-2 transition-colors hover:border-text"
          >
            <span
              aria-hidden="true"
              className={cx("flex h-6 w-6 shrink-0 items-center justify-center rounded-check border", r.done ? "glow border-accent bg-accent text-bg" : "border-line")}
            >
              {r.done && <Icon name="check" size={14} />}
            </span>
            <span className="min-w-0 flex-1 break-words text-body text-text">{r.label}</span>
            <span className="shrink-0 text-small tabular-nums text-muted">{r.state}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
