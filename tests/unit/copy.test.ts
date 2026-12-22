import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { copy, formatMinutes, formatWeekdays, signedChange } from "@/copy";
import { findBannedCharacters } from "@/domain/textClean";

type Leaf = { path: string; value: string };

function collect(node: unknown, at: string, out: Leaf[]) {
  if (typeof node === "string") {
    out.push({ path: at, value: node });
  } else if (typeof node === "function") {
    // Copy functions receive counts and names. Negative change is written by signedChange, tested below.
    const fn = node as (...args: unknown[]) => unknown;
    const samples: unknown[][] = [
      Array(fn.length).fill(3),
      Array(fn.length).fill(1),
      Array(fn.length).fill(0),
      Array(fn.length).fill("Reading"),
    ];
    for (const args of samples) {
      let result: unknown;
      try {
        result = fn(...args);
      } catch {
        continue;
      }
      if (typeof result === "string") out.push({ path: `${at}(${args.join(", ")})`, value: result });
    }
  } else if (Array.isArray(node)) {
    node.forEach((v, i) => collect(v, `${at}[${i}]`, out));
  } else if (node && typeof node === "object") {
    for (const [k, v] of Object.entries(node)) collect(v, at ? `${at}.${k}` : k, out);
  }
}

describe("interface copy", () => {
  const leaves: Leaf[] = [];
  collect(copy, "", leaves);
  for (const v of [formatMinutes(460), formatMinutes(45), signedChange(-3), signedChange(2.5, "ms"), signedChange(0), formatWeekdays([]), formatWeekdays([5]), formatWeekdays([2, 4]), formatWeekdays([1, 3, 5]), formatWeekdays([1, 2, 3, 4, 5, 6, 7]),
    copy.train.weekCount({ planned: 5, trained: 2, done: 2 }), copy.train.weekCount({ planned: 0, trained: 1, done: 1 }),
    copy.train.weekCountLabel({ planned: 5, trained: 2, done: 2 }), copy.train.weekCountLabel({ planned: 0, trained: 3, done: 3 }),
    copy.train.weekRow("14 Dec"), copy.train.shortWeekday(3), copy.train.dayLabel("Mon", "21 Dec", ["Legs"], "Trained", true),
    copy.train.sinceStart("20 Dec", { plannedDone: 14, plannedSoFar: 16, trainedDays: 15, fullWeeks: 3 }),
    copy.train.sinceStart("20 Dec", { plannedDone: 1, plannedSoFar: 2, trainedDays: 1, fullWeeks: 0 }),
    copy.train.sinceStart("20 Dec", { plannedDone: 0, plannedSoFar: 0, trainedDays: 2, fullWeeks: 0 }),
    copy.train.sinceStart("20 Dec", { plannedDone: 0, plannedSoFar: 0, trainedDays: 0, fullWeeks: 0 }),
    copy.tasks.reorder("Call mom"), copy.tasks.movedTo("Call mom", 2, 5),
    copy.ask.habitGroup([]), copy.ask.habitGroup(["Physical"]), copy.ask.habitGroup(["Physical", "Spiritual", "Academic"]),
    copy.habits.movedTo("Wake at 6", "Physical", 2, 5), copy.habits.groups.confirmDelete("Physical", 2), copy.habits.groups.confirmDeleteLast("Physical", 1), copy.habits.sheet.suggestedLong("Physical"),
    copy.habits.consistency.change(8.4, 30), copy.habits.consistency.change(-5, 30), copy.habits.consistency.change(0.3, 7), copy.habits.consistency.chartSoon(2),
    copy.habits.consistency.row("Sunlight", "62%", 18, 10, 2, 30), copy.habits.consistency.row("Sunlight", "None yet", 0, 0, 0, 7)]) {
    leaves.push({ path: "helper", value: v });
  }

  it("has copy to scan", () => {
    expect(leaves.length).toBeGreaterThan(200);
  });

  it("contains no banned characters", () => {
    const problems = leaves
      .map((l) => ({ ...l, found: findBannedCharacters(l.value) }))
      .filter((l) => l.found.length > 0)
      .map((l) => `${l.path}: ${JSON.stringify(l.value)} has ${l.found.join(" ")}`);
    expect(problems).toEqual([]);
  });

  it("puts each sentence on its own line", () => {
    const joined = leaves.filter((l) => /[a-z][.!?] +[A-Z]/.test(l.value)).map((l) => l.path);
    expect(joined).toEqual([]);
  });

  it("writes negative change as down", () => {
    expect(signedChange(-3)).toBe("down 3");
  });
});

const ROOT = path.resolve(import.meta.dirname, "../..");

function sourceFiles(dir: string, exts: string[]): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...sourceFiles(full, exts));
    else if (exts.some((e) => entry.name.endsWith(e))) out.push(full);
  }
  return out;
}

describe("component source", () => {
  const uiFiles = [
    ...sourceFiles(path.join(ROOT, "src/components"), [".tsx", ".ts", ".css"]),
    ...sourceFiles(path.join(ROOT, "src/app"), [".tsx", ".css"]),
    path.join(ROOT, "public/sw.js"),
  ];

  const banned: Array<[RegExp, string]> = [
    [/\b(border|outline|decoration)-(dotted|dashed)\b/, "dotted or dashed border class"],
    [/\b(dotted|dashed)\b/, "dotted or dashed style"],
    [/stroke-?dasharray/i, "dashed stroke"],
    [/\btruncate\b|text-ellipsis|text-overflow:\s*ellipsis/, "ellipsis truncation"],
    [/<circle\b|<ellipse\b/, "round marker"],
    [/More(Horizontal|Vertical)|DotsThree|Ellipsis[A-Z]|kebab|meatball/, "three dot icon"],
    [/list-(disc|decimal)|list-style-type:\s*(disc|circle|decimal)/, "bullet list"],
    [/[…•·—–]/, "banned character in source"],
  ];

  /**
   * The round marker rule is about charts. Marco's axolotl is the user's own illustration, drawn inline so its gills
   * can pulse, and its head, feet and cheeks are ellipses; it has no chart in it. Only that rule is lifted, only there.
   */
  const illustration: Record<string, string[]> = { "src/components/agent/MarcoAxolotl.tsx": ["round marker"] };

  it("has no dotted borders, ellipsis truncation, round chart markers or three dot icons", () => {
    const problems: string[] = [];
    for (const file of uiFiles) {
      const src = fs.readFileSync(file, "utf8");
      const rel = path.relative(ROOT, file);
      for (const [re, label] of banned) {
        if (illustration[rel]?.includes(label)) continue;
        if (re.test(src)) problems.push(`${rel}: ${label}`);
      }
    }
    expect(problems).toEqual([]);
  });

  it("keeps interface text in the copy module, not in components", () => {
    const problems: string[] = [];
    for (const file of uiFiles.filter((f) => f.endsWith(".tsx"))) {
      const src = fs.readFileSync(file, "utf8").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
      // JSX text between tags, skipping arrow function types such as => Promise<T>
      const jsxText = src.match(/(?<!=)>\s*[A-Za-z][A-Za-z ,'!?]*\s*</g) ?? [];
      const attrs = src.match(/\b(aria-label|placeholder|title|alt)="[^"]*[A-Za-z][^"]*"/g) ?? [];
      for (const m of [...jsxText, ...attrs]) problems.push(`${path.relative(ROOT, file)}: ${m.trim()}`);
    }
    expect(problems).toEqual([]);
  });
});

describe("spec examples", () => {
  it("shows a habit link as two averages and both day counts, with no dots", () => {
    const text = copy.health.link("Sleep", formatMinutes(460), "Reading", formatMinutes(425), 24, 13);
    expect(text).toBe("Sleep 7 h 40 min after reading, 7 h 5 min without\n24 days and 13 days");
    expect(findBannedCharacters(text)).toEqual([]);
  });
});
