import Link from "next/link";
import { Fragment } from "react";

/**
 * Renders agent text that was already cleaned on the server. The only markup kept is
 * links to library items, written as [Title](/library/ID), which become real links.
 */
export function AgentText({ text, className }: { text: string; className?: string }) {
  const lines = text.split("\n").filter((l) => l.trim());
  return (
    <div className={className}>
      {lines.map((line, i) => (
        <p key={i} className="text-body text-text">
          {renderLinks(line)}
        </p>
      ))}
    </div>
  );
}

const LINK = /\[([^\]\n]{1,300})\]\((\/library\/\d+(?:#page=\d+)?)\)/g;

function renderLinks(line: string) {
  const parts: React.ReactNode[] = [];
  let last = 0;
  for (const m of line.matchAll(LINK)) {
    const idx = m.index ?? 0;
    if (idx > last) parts.push(<Fragment key={`t${idx}`}>{line.slice(last, idx)}</Fragment>);
    parts.push(
      <Link key={`l${idx}`} href={m[2] ?? "/library"} className="text-text underline decoration-accent underline-offset-4 hover:text-accent">
        {m[1]}
      </Link>,
    );
    last = idx + m[0].length;
  }
  if (last < line.length) parts.push(<Fragment key="end">{line.slice(last)}</Fragment>);
  return parts;
}
