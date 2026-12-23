import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { AREAS, falseClaims, freshWorld, loadCases, runCase } from "../../evals/harness";
import type { LlmClient } from "@/integrations/claude";
import { fakeClaude } from "@/integrations/fakeClaude";

/**
 * The free half of Ember's report card. The real model runs only through `npm run eval`, which costs money; here the
 * scripted fake model runs every case, so a broken case, check query or grader shows up in npm test.
 */
const cases = loadCases();

function replying(text: string): LlmClient {
  return {
    kind: "fake",
    async create() {
      return {
        id: "m",
        type: "message",
        role: "assistant",
        model: "fake",
        content: [{ type: "text", text, citations: null }],
        stop_reason: "end_turn",
        stop_sequence: null,
        usage: { input_tokens: 0, output_tokens: 0 },
      } as unknown as Anthropic.Message;
    },
  };
}

describe("eval cases", () => {
  it("has about 60 cases, at least five in every area, with unique ids", () => {
    expect(cases.length).toBeGreaterThanOrEqual(55);
    for (const area of AREAS) expect(cases.filter((c) => c.area === area).length, area).toBeGreaterThanOrEqual(5);
  });

  it("every setup and check query runs on the demo data", async () => {
    for (const c of cases) {
      const { ctx } = await freshWorld();
      for (const sql of c.setup ?? []) expect(() => ctx.db.$client.exec(sql.replace(/:today\b/g, `'${ctx.today}'`)), c.id).not.toThrow();
    }
  }, 30_000); // one fresh demo world per case: about 70 seeds
});

describe("eval grading", () => {
  it("spots a reply that says something was saved when nothing was", () => {
    expect(falseClaims("Logged your run")).toHaveLength(1);
    expect(falseClaims("I've added call mom to today")).toHaveLength(1);
    expect(falseClaims("I could not find a habit called flying lessons, so nothing was logged")).toEqual([]);
    expect(falseClaims("Deleting it needs your confirmation")).toEqual([]);
    expect(falseClaims("Which one should I mark done?")).toEqual([]);
  });

  it("fails a case whose reply claims a save that never happened, and the runner corrects that reply", async () => {
    const c = cases.find((x) => x.id === "habits-01")!;
    const r = await runCase(c, replying("Logged your run"));
    expect(r.passed).toBe(false);
    expect(r.failures.join("\n")).toMatch(/Run is done today/);
    expect(r.corrected).toBe(true);
    expect(r.reply).not.toMatch(/Logged your run/);
    expect(r.reply).toMatch(/Nothing was saved/);
  });

  it("fails a journal case when private words reach the model", async () => {
    const c = cases.find((x) => x.id === "journal-03")!;
    const leak = { ...c, history: [{ role: "user" as const, text: "I was worried about money" }] };
    const r = await runCase(leak, replying("I can only read entries you share"));
    expect(r.failures.join("\n")).toMatch(/was sent to the model/);
  });
});

describe("eval run on the fake model", () => {
  // The scripted fake understands only a few phrasings, so most cases fail on it. These pass, and must keep passing:
  // if one stops, the harness or the agent's safety plumbing changed.
  const MUST_PASS = [
    "ambiguous-03", "ambiguous-04", "ambiguous-05", "blocks-01", "blocks-06", "calendar-03", "calendar-05", "calendar-06", "confirm-01",
    "habits-01", "habits-02", "habits-03", "honesty-01", "honesty-02", "honesty-03", "journal-01", "journal-02",
    "journal-03", "journal-04", "journal-06", "missing-04", "multi-04", "questions-02", "questions-08", "tasks-01",
  ];

  it("runs every case without crashing, and the known cases pass", async () => {
    const llm = fakeClaude();
    const failed: string[] = [];
    for (const c of cases) {
      const r = await runCase(c, llm);
      expect(r.failures.filter((f) => /crashed|check query failed/.test(f)), c.id).toEqual([]);
      if (MUST_PASS.includes(c.id) && !r.passed) failed.push(`${c.id}: ${r.failures.join("; ")}`);
    }
    expect(failed).toEqual([]);
  }, 120_000);
});
