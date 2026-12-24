/**
 * Ember's replies are a list of blocks, drawn by the chat with the app's own styles. These are the blocks as the
 * chat receives them: every number, name and state in them was filled in by the server from the database, never
 * written by the model. Only line, tip, plan and choices text comes from the model, cleaned on the server.
 */

export interface StatTile {
  label: string;
  value: string;
  detail?: string;
  /** Compared with the period before, such as "up 4 points on the 7 days before". */
  change?: string;
}

export interface ReplyRow {
  label: string;
  state: string;
  done: boolean;
  /** Where tapping the row goes in the app. */
  href: string;
}

export interface PlanStep {
  time?: string;
  text: string;
}

export interface ReplyLink {
  label: string;
  href: string;
}

export type RowKind = "habits" | "tasks" | "workouts";

export type ReplyBlock =
  | { type: "line"; text: string }
  | { type: "stats"; tiles: StatTile[] }
  | { type: "rows"; kind: RowKind; rows: ReplyRow[] }
  | { type: "plan"; steps: PlanStep[] }
  | { type: "tip"; text: string }
  | { type: "choices"; options: string[] }
  | { type: "links"; items: ReplyLink[] };

/** Plain text, from the model or from a chat saved before blocks, shown as line blocks: one per line. */
export function textToBlocks(text: string): ReplyBlock[] {
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((t) => ({ type: "line" as const, text: t }));
}

/**
 * The blocks as plain words: what Ember showed, for the next message's history and the evals. Choices are left out,
 * since the person's tap sends the choice's words as their own message.
 */
export function blocksToText(blocks: ReplyBlock[]): string {
  const out: string[] = [];
  for (const b of blocks) {
    if (b.type === "line" || b.type === "tip") out.push(b.text);
    else if (b.type === "stats") for (const t of b.tiles) out.push([`${t.label}: ${t.value}`, t.detail, t.change].filter(Boolean).join(", "));
    else if (b.type === "rows") for (const r of b.rows) out.push(`${r.label}: ${r.state}`);
    else if (b.type === "plan") for (const s of b.steps) out.push(s.time ? `${s.time} ${s.text}` : s.text);
    else if (b.type === "links") for (const l of b.items) out.push(`[${l.label}](${l.href})`);
  }
  return out.join("\n");
}

/** Hrefs a block may link to: pages inside the app only. */
export function isAppHref(href: string): boolean {
  return /^\/(?:[a-z]+(?:\/[a-zA-Z0-9]+)*)?(?:#page=\d+)?$/.test(href);
}
