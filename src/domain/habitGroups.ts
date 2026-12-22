/** One row of the Habits edit list: a group heading or a habit. Habits belong to the heading above them. */
export type FlatEntry = { kind: "group"; groupId: number | null } | { kind: "habit"; id: number };

export interface HabitSection {
  /** Null is No group. */
  groupId: number | null;
  ids: number[];
}

/**
 * Reads the sections out of the flat edit list after a drag: each habit joins the heading above it, in order.
 * A habit dropped above the first heading joins the first group, at its top. Every heading gives a section, empty or not.
 */
export function sectionsFromFlat(flat: FlatEntry[]): HabitSection[] {
  const sections: HabitSection[] = [];
  const leading: number[] = [];
  for (const e of flat) {
    if (e.kind === "group") sections.push({ groupId: e.groupId, ids: [] });
    else if (sections.length === 0) leading.push(e.id);
    else sections.at(-1)!.ids.push(e.id);
  }
  if (sections.length === 0) return leading.length ? [{ groupId: null, ids: leading }] : [];
  sections[0]!.ids.unshift(...leading);
  return sections;
}

/** True when two arrangements put every habit in the same group and place. */
export function sameSections(a: HabitSection[], b: HabitSection[]): boolean {
  const key = (s: HabitSection[]) => JSON.stringify(s.filter((x) => x.ids.length > 0));
  return key(a) === key(b);
}

/** Words in a habit's name that point to a kind of group, and the group names that kind goes by. For the demo's stand in model only. */
const KINDS: Array<{ words: RegExp; names: string[] }> = [
  { words: /\b(run|gym|walk|stretch|workout|exercise|water|sleep|wake|push ?ups?|yoga|swim|lift|steps|supplements?|sunlight|cold)\b/i, names: ["physical", "health", "fitness", "body"] },
  { words: /\b(pray|prayer|meditat\w*|bible|church|gratitude|breath\w*|faith)\b/i, names: ["spiritual", "faith", "mind", "soul"] },
  { words: /\b(read|reading|study|class|homework|course|learn\w*|book|language|revise)\b/i, names: ["academic", "study", "learning", "school"] },
  { words: /\b(startup|business|sales|email|code|build|ship|client|market\w*|deep work)\b/i, names: ["entrepreneurship", "business", "work", "career"] },
];

/** A keyword guess at a habit's group, from the user's own group names. Null when nothing fits. */
export function guessGroup(habitName: string, groups: string[]): string | null {
  for (const kind of KINDS) {
    if (!kind.words.test(habitName)) continue;
    const hit = groups.find((g) => kind.names.some((n) => g.toLowerCase().includes(n)));
    if (hit) return hit;
  }
  return null;
}

/** The user's group a model's reply names, matched whole and ignoring case, quotes and a closing full stop. Anything else is null. */
export function matchGroup(reply: string, groups: string[]): string | null {
  const clean = reply
    .trim()
    .replace(/^["'`*]+|["'`*.!]+$/g, "")
    .trim()
    .toLowerCase();
  return groups.find((g) => g.toLowerCase() === clean) ?? null;
}
