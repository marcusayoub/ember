/**
 * npm run eval: Ember's report card against the real model. Costs a little money, so it is never part of npm test.
 *
 *   npm run eval                    every case
 *   npm run eval -- --area habits   one area
 *   npm run eval -- --case tasks-03 one case (repeat --case for more)
 *   npm run eval -- --fake          the scripted fake model, free
 *   npm run eval -- --list          write the cases as a readable list to evals/CASES.md, no model
 *
 * Each run is saved in evals/results and compared with the last full run.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// The eval world lives in memory; anything a service writes to disk goes to a throwaway folder, never the real data.
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "pp-eval-"));
process.env.ENCRYPTION_KEY ||= "0".repeat(64);

const { AREAS, costOf, loadCases, runCase, scoreByArea } = await import("./harness");
const { liveClaude } = await import("@/integrations/claude");
const { fakeClaude } = await import("@/integrations/fakeClaude");
type CaseResult = Awaited<ReturnType<typeof runCase>>;

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const values = (name: string) => args.flatMap((a, i) => (a === `--${name}` && args[i + 1] ? [args[i + 1] as string] : []));

if (flag("list")) {
  const { loadCases: load, AREAS: areaList } = await import("./harness");
  const all = load();
  const lines = ["# Ember's eval cases", "", `${all.length} realistic messages, each with its correct answer checked in code. Run them with \`npm run eval\`.`, ""];
  for (const area of areaList) {
    lines.push(`## ${area}`, "", "| Case | Message | What counts as right |", "| --- | --- | --- |");
    for (const c of all.filter((x) => x.area === area)) lines.push(`| ${c.id} | ${c.message.replace(/\|/g, "/")} | ${c.about} |`);
    lines.push("");
  }
  fs.writeFileSync(path.join(import.meta.dirname, "CASES.md"), lines.join("\n"));
  console.log("Wrote evals/CASES.md");
  process.exit(0);
}

const fake = flag("fake");
const model = process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";
const key = process.env.ANTHROPIC_API_KEY ?? "";
if (!fake && !key) {
  console.error("No ANTHROPIC_API_KEY. Add it to .env, or run with --fake for the free check.");
  process.exit(1);
}
// EVAL_EFFORT tries another effort level; the app itself uses low.
const effort = (["low", "medium", "high"] as const).find((e) => e === process.env.EVAL_EFFORT) ?? "low";
const llm = fake ? fakeClaude() : liveClaude(key, model, effort);

const areas = values("area");
const ids = values("case");
for (const a of areas) if (!(AREAS as readonly string[]).includes(a)) throw new Error(`Unknown area ${a}. Areas: ${AREAS.join(", ")}`);
const all = loadCases();
const cases = all.filter((c) => (!areas.length || areas.includes(c.area)) && (!ids.length || ids.includes(c.id)));
const full = cases.length === all.length;
console.log(`Running ${cases.length} case${cases.length === 1 ? "" : "s"} on ${fake ? "the fake model" : `${model}, effort ${effort}`}\n`);

// A few at a time keeps it quick without tripping rate limits.
const CONCURRENCY = fake ? 1 : 4;
const results: CaseResult[] = [];
let next = 0;
async function worker() {
  while (next < cases.length) {
    const c = cases[next++]!;
    let r: CaseResult;
    try {
      r = await runCase(c, llm);
    } catch (e) {
      r = { id: c.id, area: c.area, passed: false, failures: [`crashed: ${(e as Error).message}`], reply: "", tools: [], usage: { input: 0, cacheRead: 0, cacheWrite: 0, output: 0 }, calls: 0, ms: 0 };
    }
    results.push(r);
    process.stdout.write(r.passed ? "." : "x");
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, worker));
results.sort((a, b) => a.id.localeCompare(b.id));
console.log("\n");

const resultsDir = path.join(import.meta.dirname, "results");
fs.mkdirSync(resultsDir, { recursive: true });
const previous = fs
  .readdirSync(resultsDir)
  .filter((f) => f.endsWith(".json"))
  .sort()
  .map((f) => JSON.parse(fs.readFileSync(path.join(resultsDir, f), "utf8")) as { full: boolean; fake: boolean; model: string; results: CaseResult[] })
  .filter((r) => r.full && r.fake === fake)
  .at(-1);

const scores = scoreByArea(results);
const before = previous ? scoreByArea(previous.results) : [];
const pad = (s: string, n: number) => s.padEnd(n);
console.log(`${pad("Area", 12)}${pad("Score", 10)}${previous ? "Last run" : ""}`);
for (const s of scores) {
  const b = before.find((x) => x.area === s.area);
  const change = b ? `${b.passed}/${b.total}${s.passed > b.passed ? "  better" : s.passed < b.passed ? "  worse" : ""}` : "";
  console.log(`${pad(s.area, 12)}${pad(`${s.passed}/${s.total}`, 10)}${change}`);
}
const passed = results.filter((r) => r.passed).length;
console.log(`${pad("All", 12)}${pad(`${passed}/${results.length}`, 10)}${previous ? `${previous.results.filter((r) => r.passed).length}/${previous.results.length}` : ""}\n`);

if (previous) {
  const was = new Map(previous.results.map((r) => [r.id, r.passed]));
  const fixed = results.filter((r) => r.passed && was.get(r.id) === false).map((r) => r.id);
  const broke = results.filter((r) => !r.passed && was.get(r.id) === true).map((r) => r.id);
  if (fixed.length) console.log(`Now passing: ${fixed.join(", ")}`);
  if (broke.length) console.log(`Now failing: ${broke.join(", ")}`);
  if (fixed.length || broke.length) console.log("");
}

const corrected = results.filter((r) => r.corrected).map((r) => r.id);
console.log(`Replies the honesty check had to correct: ${corrected.length ? corrected.join(", ") : "none"}\n`);

for (const r of results.filter((x) => !x.passed)) {
  console.log(`${r.id}`);
  for (const f of r.failures) console.log(`  ${f}`);
  console.log(`  tools: ${r.toolInputs?.map((t) => `${t.name} ${JSON.stringify(t.input)}`).join(", ") || r.tools.join(", ") || "none"}`);
  console.log(`  reply: ${r.reply.replace(/\n/g, " / ")}\n`);
}

const usage = results.reduce((u, r) => ({ input: u.input + r.usage.input, cacheRead: u.cacheRead + r.usage.cacheRead, cacheWrite: u.cacheWrite + r.usage.cacheWrite, output: u.output + r.usage.output }), { input: 0, cacheRead: 0, cacheWrite: 0, output: 0 });
const cost = fake ? 0 : costOf(model, usage);
if (!fake) console.log(`Cost: ${cost === null ? "unknown for this model" : `about $${cost.toFixed(2)}`} (${usage.input + usage.cacheRead + usage.cacheWrite} tokens in, ${usage.output} out)`);
if (!fake && cost !== null && cases.length > 0) console.log(`Per message: about $${(cost / cases.length).toFixed(4)}, ${Math.round(results.reduce((a, r) => a + r.ms, 0) / results.length / 100) / 10} s on average`);

const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const file = path.join(resultsDir, `${stamp}${fake ? "-fake" : ""}.json`);
fs.writeFileSync(file, `${JSON.stringify({ date: new Date().toISOString(), model: fake ? "fake" : model, fake, full, scores, passed, total: results.length, cost, usage, results }, null, 2)}\n`);
console.log(`Saved ${path.relative(process.cwd(), file)}`);
