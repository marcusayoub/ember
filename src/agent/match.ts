/** Matches a spoken name against existing habits, tasks or exercises. */

export type MatchResult<T> = { kind: "match"; item: T } | { kind: "ambiguous"; options: T[] } | { kind: "none" };

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\b(my|the|a|an|some|today|session)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const tokens = (s: string) => norm(s).split(" ").filter(Boolean);

/** Shared word stems, so "read" matches "reading" and "ran" matches "run". */
function stem(w: string): string {
  const irregular: Record<string, string> = { ran: "run", running: "run", ate: "eat", went: "go", did: "do" };
  if (irregular[w]) return irregular[w];
  return w.replace(/(ing|ed|es|s)$/, "").slice(0, 6);
}

export function score(query: string, name: string): number {
  const q = norm(query);
  const n = norm(name);
  if (!q || !n) return 0;
  if (q === n) return 100;
  if (n.startsWith(q) || q.startsWith(n)) return 80;
  const qt = tokens(query).map(stem);
  const nt = tokens(name).map(stem);
  if (qt.length && qt.every((t) => nt.includes(t))) return 70;
  const shared = qt.filter((t) => nt.includes(t)).length;
  if (shared === 0) return 0;
  return Math.round((shared / new Set([...qt, ...nt]).size) * 60);
}

export const MATCH_THRESHOLD = 30;

export function matchByName<T extends { name: string }>(query: string, items: T[]): MatchResult<T> {
  const scored = items.map((item) => ({ item, s: score(query, item.name) })).filter((x) => x.s >= MATCH_THRESHOLD);
  scored.sort((a, b) => b.s - a.s);
  const top = scored[0];
  if (!top) return { kind: "none" };
  const tied = scored.filter((x) => x.s === top.s);
  if (tied.length > 1) return { kind: "ambiguous", options: tied.map((x) => x.item) };
  return { kind: "match", item: top.item };
}
