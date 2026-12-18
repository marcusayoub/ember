import { formatDate, isDateStr } from "./dates";

const PROTECT =
  /\[[^\]\n]+\]\((?:https?:\/\/|\/)[^\s)]+\)|\bhttps?:\/\/[^\s)<>]+|\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b|\/library\/\d+(?:#page=\d+)?/g;

function protect(text: string): { text: string; saved: string[] } {
  const saved: string[] = [];
  const out = text.replace(PROTECT, (m) => {
    // A sentence end right after an address is punctuation, not part of the address.
    const trail = /[.,;:!?]+$/.exec(m)?.[0] ?? "";
    saved.push(trail ? m.slice(0, -trail.length) : m);
    return `\u0000${saved.length - 1}\u0000${trail}`;
  });
  return { text: out, saved };
}

function restore(text: string, saved: string[]): string {
  return text.replace(/\u0000(\d+)\u0000/g, (_, i: string) => saved[Number(i)] ?? "");
}

/**
 * Cleans text written by the agent so it follows the no dots, no dashes rule.
 * Never use this on text the user wrote or on saved source material.
 */
export function cleanAgentText(input: string): string {
  const { text: guarded, saved } = protect(input.replace(/\r\n/g, "\n"));
  let t = guarded;

  // Markdown emphasis, code and headings
  t = t.replace(/\*\*|__|`/g, "").replace(/^#{1,6}\s+/gm, "");

  // List markers at line starts
  t = t.replace(/^[ \t]*(?:[-*•·‣◦▪●]|\d+[.)])[ \t]+/gm, "");

  // ISO dates
  t = t.replace(/\b(\d{4}-\d{2}-\d{2})\b/g, (m) => (isDateStr(m) ? formatDate(m) : m));

  // Ranges between numbers
  t = t.replace(/(\d)\s*[–—-]\s*(?=\d)/g, "$1 to ");

  // Negative numbers
  t = t.replace(/(^|[\s(])[-−–](\d)/gm, "$1down $2");

  // Dashes as separators
  t = t.replace(/\s+[—–-]+\s+/g, ", ");
  t = t.replace(/[—–]/g, " ");

  // Hyphens inside words
  t = t.replace(/(\p{L})-(?=\p{L})/gu, "$1 ");
  t = t.replace(/-/g, " ");

  // Ellipses, bullets and middle dots
  t = t.replace(/…|\.{2,}/g, "");
  t = t.replace(/\s*[·•‣◦▪●]\s*/g, ", ");

  // One sentence per line, no closing full stops
  t = t.replace(/([.!?])[ \t]+(?=["'(]?[\p{Lu}\d\u0000])/gu, "$1\n");
  t = t
    .split("\n")
    .map((line) =>
      line
        .replace(/[ \t]{2,}/g, " ")
        .replace(/\s+([,;:!?])/g, "$1")
        .replace(/,+\s*$/, "")
        .trim()
        // A full stop that ends a line is never a decimal point
        .replace(/\.$/, ""),
    )
    .filter((line, i, lines) => line !== "" || (i > 0 && lines[i - 1] !== ""))
    .join("\n")
    .trim();

  return restore(t, saved);
}

/** Lists the banned characters or patterns found in interface copy. */
export function findBannedCharacters(text: string): string[] {
  const { text: t } = protect(text);
  const found: string[] = [];
  for (const ch of ["—", "–", "•", "·", "…", "‣", "◦", "▪", "●", "⋯", "⋮"]) if (t.includes(ch)) found.push(ch);
  if (/\.{3}/.test(t)) found.push("...");
  if (/-/.test(t.replace(/\{[^}]*\}/g, ""))) found.push("-");
  if (/\.\s*$/.test(t.trim())) found.push("closing full stop");
  return found;
}
