import { copy } from "@/copy";
import type { ListFormat } from "@/domain/listFormats";

/**
 * The tutorials as data, ported from the user's example. A stage is 404 px tall; a card's x and w are fractions of
 * the stage width, y and h are pixels. Each step is Ember's line, where every card sits, and the labels around them.
 * Cards keep their key across steps so they glide from one place to the next.
 */

export type TutorialKey = ListFormat | "toBe" | "hardest";
export const TUTORIALS: TutorialKey[] = ["simple", "outcome", "big3", "o135", "six", "blocks", "boxes", "toBe", "hardest"];
export const FORMAT_TUTORIALS: TutorialKey[] = ["simple", "outcome", "big3", "o135", "six", "blocks", "boxes"];
export const EXTRA_TUTORIALS: TutorialKey[] = ["toBe", "hardest"];

export function isTutorialKey(v: string): v is TutorialKey {
  return (TUTORIALS as string[]).includes(v);
}

export const STAGE_HEIGHT = 404;
export const CARD_KEYS = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k"] as const;
export type CardKey = (typeof CARD_KEYS)[number];

/** hot glows, dim fades, gone hides, big is larger text, wrap lets text take two lines, done is ticked. */
export type CardClass = "hot" | "dim" | "gone" | "big" | "wrap" | "done";
export interface CardPos {
  x: number;
  y: number;
  w: number;
  h: number;
  c?: CardClass[];
}

/**
 * plain is a small heading, box a bordered area, res a result card with a heading, busy a calendar event, now the
 * current time line, cat a category name, open a count, pill a small tag, bar a filling timer.
 */
export type LabelKind = "plain" | "box" | "res" | "busy" | "now" | "cat" | "open" | "pill" | "bar";
export interface StageLabel {
  x: number;
  y: number;
  w: number;
  h?: number;
  kind: LabelKind;
  text?: string;
  head?: string;
}

export interface Scene {
  line: string;
  cards: Partial<Record<CardKey, CardPos>>;
  labels: StageLabel[];
}

/** Where a card not used in a step waits, hidden. */
export const OFF_STAGE: CardPos = { x: 0.1, y: 370, w: 0.8, h: 38, c: ["gone"] };

type Cards = Partial<Record<CardKey, CardPos>>;
const cls = (c: string): CardClass[] => (c ? (c.split(" ") as CardClass[]) : []);
const row = (n: number, y = 0, o: { h?: number; c?: string } = {}): CardPos => ({ x: 0, y: y + n * 45, w: 1, h: o.h ?? 38, c: cls(o.c ?? "") });
const list = (ids: CardKey[], y = 0, o: { h?: number; c?: string } = {}): Cards => Object.fromEntries(ids.map((k, n) => [k, row(n, y, o)]));
const off = (ids: CardKey[]): Cards => Object.fromEntries(ids.map((k, n) => [k, { x: 0.1, y: 360 + n * 3, w: 0.8, h: 38, c: ["gone"] }]));
const at = (x: number, y: number, w: number, h: number, c = ""): CardPos => ({ x, y, w, h, c: cls(c) });
const L = (x: number, y: number, w: number, text: string, kind: LabelKind = "plain", h?: number): StageLabel => ({ x, y, w, text, kind, h });
const res = (y: number, head: string, text: string): StageLabel => ({ x: 0, y, w: 1, kind: "res", head, text });
const keys = (s: string) => s.split("") as CardKey[];
const K = keys("abcdefghi");

/** The category names a Simple list tutorial shows: the user's first three when there are three, else the example's. */
export function tutorialCategories(names: string[]): string[] {
  return names.length >= 3 ? names.slice(0, 3) : [...copy.formats.tutorial.categories];
}

/** For "See it with my tasks": which cards have a real task, and the user's own words for the labels. */
export interface MineOptions {
  has: (k: CardKey) => boolean;
  resultText: string;
  whyText: string;
  toBeText: string;
  /** Today's calendar event titles for Day blocks, shown as written. */
  busy: string[];
}

export function buildScenes(key: TutorialKey, opts: { categories?: string[]; mine?: MineOptions } = {}): Scene[] {
  const base = copy.formats.tutorial;
  const mine = opts.mine;
  const t: Copy = mine
    ? {
        ...base,
        resultText: mine.resultText,
        whyText: mine.whyText,
        toBeText: mine.toBeText,
        busyClass: mine.busy[0] ?? "",
        busyLunch: mine.busy[1] ?? "",
      }
    : base;
  const lines = t.lines[key] ?? [];
  const steps = SCENES[key](t, opts.categories ?? [...t.categories], mine?.has ?? (() => true));
  return steps.map(([cards, labels], i) => ({
    line: (i === 0 && mine ? t.mineFirst[key] : undefined) ?? lines[i] ?? "",
    cards,
    // A label the user has no words for stays empty rather than showing made up text.
    labels: labels.filter((l) => l.kind !== "busy" || l.text),
  }));
}

type Copy = Omit<typeof copy.formats.tutorial, "resultText" | "whyText" | "toBeText" | "busyClass" | "busyLunch"> & {
  resultText: string;
  whyText: string;
  toBeText: string;
  busyClass: string;
  busyLunch: string;
};
type Step = [Cards, StageLabel[]];

const cat = (st: Partial<Record<CardKey, string>> = {}): Cards =>
  Object.fromEntries(
    (
      [
        ["c", 22],
        ["d", 62],
        ["f", 102],
        ["g", 142],
        ["a", 210],
        ["e", 250],
        ["b", 318],
        ["h", 358],
      ] as [CardKey, number][]
    ).map(([k, y]) => [k, at(0, y, 1, 35, st[k] ?? "")]),
  );

/** The cards in each of the Simple list tutorial's three categories. */
export const CATEGORY_KEYS: CardKey[][] = [keys("cdfg"), keys("ae"), keys("bh")];

/** Category headings with how many of their shown tasks are still open. */
const heads = (t: Copy, names: string[], cards: Cards, has: (k: CardKey) => boolean, ys = [0, 188, 296]): StageLabel[] =>
  names.slice(0, 3).flatMap((name, i) => {
    const open = (CATEGORY_KEYS[i] ?? []).filter((k) => {
      const c = cards[k]?.c ?? [];
      return has(k) && cards[k] && !c.includes("gone") && !c.includes("done");
    }).length;
    return [L(0.01, ys[i] ?? 0, 0.7, name, "cat"), L(0.8, (ys[i] ?? 0) - 1, 0.2, t.open(open), "open")];
  });

const halves = (ids: CardKey[], y: number, step: number, h: number, c: (k: CardKey) => string = () => ""): Cards =>
  Object.fromEntries(ids.map((k, n) => [k, at((n % 2) * 0.51, y + (n >> 1) * step, 0.49, h, c(k))]));

const box = (x: number, y: number, c = ""): CardPos => at(x, y, 0.44, 34, c);

const SCENES: Record<TutorialKey, (t: Copy, names: string[], has: (k: CardKey) => boolean) => Step[]> = {
  simple: (t, names, has) => {
    const one = { ...cat(), ...off(["i"]) };
    const two = { ...cat({ d: "done", a: "done", g: "done" }), ...off(["i"]) };
    const three = { ...off(keys("dagi")), c: row(0, 22, { h: 36 }), f: row(0, 64, { h: 36 }), e: row(0, 146, { h: 36 }), b: row(0, 228, { h: 36 }), h: row(0, 270, { h: 36 }) };
    const rolled = ([["c", 22], ["f", 64], ["e", 146], ["b", 228], ["h", 270]] as [CardKey, number][]).filter(([k]) => has(k));
    return [
      [one, heads(t, names, one, has)],
      [two, heads(t, names, two, has)],
      [three, [...heads(t, names, three, has, [0, 124, 206]), ...rolled.map(([, y]) => L(0.77, y + 7, 0.2, t.rolled, "pill"))]],
    ];
  },
  outcome: (t) => [
    [Object.fromEntries(K.map((k, n) => [k, at(0, 110 + n * 32, 1, 30, "dim")])), [res(0, t.result, t.resultText)]],
    [Object.fromEntries(K.map((k, n) => [k, at(0, 190 + n * 23, 1, 22, "dim")])), [res(0, t.result, t.resultText), res(82, t.why, t.whyText)]],
    [
      { ...off(keys("bcdefghi")), a: row(0, 214, { h: 44, c: "hot" }), j: row(1, 220, { h: 44, c: "hot" }), k: row(2, 226, { h: 44, c: "hot" }) },
      [res(0, t.result, t.resultText), res(82, t.why, t.whyText), L(0.01, 188, 1, t.actions)],
    ],
  ],
  big3: (t) => [
    [
      { a: row(0, 22, { h: 48, c: "hot big" }), b: row(1, 32, { h: 48, c: "hot big" }), c: row(2, 42, { h: 48, c: "hot big" }), ...halves(keys("defghi"), 236, 44, 36, () => "dim") },
      [L(0.01, 0, 1, t.big3), L(0.01, 212, 1, t.quick)],
    ],
    [
      { a: row(0, 22, { h: 92, c: "hot big" }), b: row(1, 86, { h: 42, c: "dim" }), c: row(2, 90, { h: 42, c: "dim" }), ...halves(keys("defghi"), 264, 42, 34, () => "dim") },
      [L(0.01, 0, 1, t.focus), L(0.05, 100, 0.9, "", "bar")],
    ],
    [
      {
        a: row(0, 22, { h: 48, c: "done big" }),
        b: row(1, 32, { h: 48, c: "hot big" }),
        c: row(2, 42, { h: 48, c: "big" }),
        ...halves(keys("defghi"), 236, 44, 36, (k) => ("degh".includes(k) ? "done" : "")),
      },
      [L(0.01, 0, 1, t.big3), L(0.01, 212, 1, t.quick)],
    ],
  ],
  o135: (t) => [
    [{ a: at(0, 22, 1, 74, "hot big"), ...halves(keys("bcdefghi"), 150, 46, 38, () => "dim") }, [L(0.01, 0, 1, t.big)]],
    [
      {
        a: at(0, 22, 1, 74, "hot big"),
        ...Object.fromEntries(keys("bcd").map((k, n) => [k, at(n * 0.34, 130, 0.32, 60, "hot wrap")])),
        ...halves(keys("efghi"), 240, 46, 38, () => "dim"),
      },
      [L(0.01, 0, 1, t.big), L(0.01, 108, 1, t.medium)],
    ],
    [
      {
        a: at(0, 22, 1, 74, "hot big"),
        ...Object.fromEntries(keys("bcd").map((k, n) => [k, at(n * 0.34, 130, 0.32, 60, "wrap")])),
        ...Object.fromEntries(keys("efghi").map((k, n) => [k, at(0, 226 + n * 35, 1, 31)])),
      },
      [L(0.01, 0, 1, t.big), L(0.01, 108, 1, t.medium), L(0.01, 202, 1, t.small)],
    ],
  ],
  six: (t) => {
    const ranks = (head: string) => [L(0.01, 4, 1, head), ...[1, 2, 3, 4, 5, 6].map((n) => L(0.02, 43 + (n - 1) * 52, 0.08, String(n)))];
    const ranked = (c: (n: number) => string): Cards => Object.fromEntries(keys("abcdef").map((k, n) => [k, at(0.1, 30 + n * 52, 0.9, 44, c(n))]));
    return [
      [{ ...list(keys("cfabed"), 30, { h: 42 }), ...off(keys("ghi")) }, [L(0.01, 4, 1, t.tomorrow)]],
      [{ ...ranked(() => ""), ...off(keys("ghi")) }, ranks(t.tomorrow)],
      [{ ...ranked((n) => (n === 0 ? "done" : n === 1 ? "hot" : "dim")), ...off(keys("ghi")) }, ranks(t.today)],
    ];
  },
  blocks: (t) => {
    const day = [...t.hours.map((h, n) => L(0, n * 40, 0.1, h)), L(0.12, 46, 0.88, t.busyClass, "busy", 66), L(0.12, 166, 0.88, t.busyLunch, "busy", 32)];
    const fit = (done: boolean): Cards => ({
      ...off(keys("hig")),
      a: at(0.12, 204, 0.88, 86, "hot big"),
      b: at(0.12, 118, 0.88, 42, done ? "done" : ""),
      c: at(0.12, 326, 0.88, 36),
      e: at(0.12, 4, 0.88, 36, done ? "done" : ""),
      d: at(0.12, 368, 0.43, 32),
      f: at(0.57, 368, 0.43, 32),
    });
    return [
      [off(K), day],
      [fit(false), day],
      [fit(true), [...day, L(0.14, 299, 0.5, t.breakLabel), L(0.1, 232, 0.9, "", "now")]],
    ];
  },
  boxes: (t) => {
    const xs = [0.02, 0.4, 0.12, 0.5, 0.05, 0.45, 0.2, 0.55, 0.1];
    const ws = [0.52, 0.56, 0.3, 0.42, 0.5, 0.4, 0.44, 0.42, 0.56];
    const mess: Cards = Object.fromEntries(K.map((k, n) => [k, at(xs[n] ?? 0, 6 + n * 42, ws[n] ?? 0.5, 38)]));
    const areas = [L(0, 0, 0.49, t.doNow, "box", 194), L(0.51, 0, 0.49, t.schedule, "box", 194), L(0, 206, 0.49, t.doQuickly, "box", 194), L(0.51, 206, 0.49, t.drop, "box", 194)];
    return [
      [mess, []],
      [{ a: box(0.03, 34), h: box(0.03, 74), b: box(0.53, 34), c: box(0.53, 74), d: box(0.53, 114), e: box(0.03, 240), g: box(0.03, 280), i: box(0.53, 240), f: box(0.03, 320) }, areas],
      [
        { a: box(0.03, 34, "hot"), h: box(0.03, 74, "hot"), b: box(0.53, 34), c: box(0.53, 74), d: box(0.53, 114), e: box(0.03, 240), g: box(0.03, 280), i: box(0.53, 300, "gone"), f: box(0.03, 320) },
        areas,
      ],
    ];
  },
  toBe: (t) => [
    [list(K.slice(0, 6), 130, { c: "dim" }), [res(10, t.todayIAm, "")]],
    [list(K.slice(0, 6), 130), [res(10, t.todayIAm, t.toBeText)]],
    [{ ...list(K.slice(0, 6), 130, { c: "dim" }), a: row(0, 130, { c: "hot" }) }, [res(10, t.todayIAm, t.toBeText)]],
  ],
  hardest: () => [
    [{ ...list(K, 0), b: row(1, 0, { c: "hot" }) }, []],
    [{ ...off(["i"]), ...list(keys("acdefgh"), 70), b: at(0, 0, 1, 58, "hot big") }, []],
    [{ ...off(["i"]), ...list(keys("acdefgh"), 70), b: at(0, 0, 1, 58, "done big") }, []],
  ],
};

/** The step each picker card shows as its small still preview. */
export const PREVIEW_STEP: Record<TutorialKey, number> = { simple: 0, outcome: 2, big3: 2, o135: 2, six: 2, blocks: 2, boxes: 2, toBe: 2, hardest: 1 };

/** A label's identity, so a label that stays from one step to the next stays put instead of popping in again. */
export function labelId(l: StageLabel): string {
  return [l.kind, l.x, l.y, l.head ?? "", l.text ?? ""].join("|");
}

/** The still picture a picker card shows. */
export function previewScene(key: TutorialKey): Scene {
  const scenes = buildScenes(key);
  return scenes[PREVIEW_STEP[key]] ?? scenes[0] ?? { line: "", cards: {}, labels: [] };
}

/**
 * Which of the user's open tasks for today fills which card, in a fixed order per format: the cards that matter in
 * the scene get the first tasks. For the Simple list, each of the three categories fills its own cards. Cards
 * without a task stay empty.
 */
const FILL_ORDER: Record<TutorialKey, string> = {
  simple: "",
  outcome: "ajkbcdefghi",
  big3: "abcdefghi",
  o135: "abcdefghi",
  six: "abcdefghi",
  blocks: "abecdf",
  boxes: "ahbcdegfi",
  toBe: "abcdef",
  hardest: "bacdefgh",
};

export function myTitles(key: TutorialKey, tasks: { title: string; categoryName: string | null; id: number }[], categories: string[], firstId?: number | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (key === "simple") {
    categories.slice(0, 3).forEach((name, i) => {
      const inCat = tasks.filter((t) => t.categoryName === name);
      (CATEGORY_KEYS[i] ?? []).forEach((k, n) => {
        const task = inCat[n];
        if (task) out[k] = task.title;
      });
    });
    return out;
  }
  const ordered = firstId ? [...tasks.filter((t) => t.id === firstId), ...tasks.filter((t) => t.id !== firstId)] : tasks;
  FILL_ORDER[key].split("").forEach((k, n) => {
    const task = ordered[n];
    if (task) out[k] = task.title;
  });
  return out;
}
