import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { copy } from "@/copy";
import { honestBlocks, replyInputSchema, resolveBlocks, REPLY_TOOL } from "@/agent/reply";
import { runUtterance } from "@/agent/runner";
import { toolDefinitions } from "@/agent/tools";
import type { ReplyBlock } from "@/domain/replyBlocks";
import { fakeClaude } from "@/integrations/fakeClaude";
import type { LlmClient, LlmRequest } from "@/integrations/claude";
import { seedDemo } from "@/server/seed";
import { consistencyFor, listHabits } from "@/server/services/habits";
import { createLibraryItem } from "@/server/services/library";
import { ctxAt, testDb } from "./helpers";

const NOW = "2026-12-16T09:00:00Z";

function world() {
  const db = testDb();
  seedDemo(db, new Date(NOW));
  return ctxAt(db, NOW);
}

const resolve = (ctx: ReturnType<typeof world>, blocks: unknown[]) => resolveBlocks(ctx, replyInputSchema.parse({ blocks }));
const only = <T extends ReplyBlock["type"]>(blocks: ReplyBlock[], type: T) => blocks.find((x) => x.type === type) as Extract<ReplyBlock, { type: T }>;

function scripted(responses: Anthropic.ContentBlock[][]): LlmClient & { requests: LlmRequest[] } {
  let i = 0;
  const requests: LlmRequest[] = [];
  return {
    kind: "fake",
    requests,
    async create(req) {
      requests.push(structuredClone(req));
      const content = responses[i++] ?? [{ type: "text", text: "Done", citations: null } as Anthropic.ContentBlock];
      return {
        id: `m${i}`,
        type: "message",
        role: "assistant",
        model: "fake",
        content,
        stop_reason: content.some((b) => b.type === "tool_use") ? "tool_use" : "end_turn",
        stop_sequence: null,
        usage: { input_tokens: 0, output_tokens: 0 },
      } as unknown as Anthropic.Message;
    },
  };
}
const use = (name: string, input: Record<string, unknown>, id = `t_${name}`): Anthropic.ContentBlock => ({ type: "tool_use", id, name, input }) as Anthropic.ContentBlock;

describe("stat tiles", () => {
  it("fill every number from the data, the same as the Habits page", () => {
    const ctx = world();
    const page = consistencyFor(ctx, 7);
    const reading = page.rows.find((r) => r.name === "Reading")!;
    const prayer = listHabits(ctx).find((h) => h.name === "Morning prayer")!;
    const tiles = only(
      resolve(ctx, [
        {
          type: "stats",
          tiles: [
            { stat: "habits_overall", days: 7 },
            { stat: "habit_consistency", habit: "reading", days: 7 },
            { stat: "habit_streak", habit: "prayer" },
          ],
        },
      ]),
      "stats",
    ).tiles;
    expect(tiles[0]).toMatchObject({ label: "All habits, 7 days", value: `${Math.round(page.average!)}%` });
    expect(tiles[1]).toMatchObject({ label: "Reading, 7 days", value: `${Math.round(reading.pct!)}%`, detail: `${reading.done} of ${reading.due} days` });
    expect(tiles[2]).toMatchObject({ label: "Morning prayer streak", value: `${prayer.streak.current} days`, detail: `Best ${prayer.streak.best} days` });
  });

  it("ignore any number the model writes into a tile", () => {
    const ctx = world();
    const tiles = only(resolve(ctx, [{ type: "stats", tiles: [{ stat: "tasks_open_today", value: "99", label: "Made up" }] }]), "stats").tiles;
    expect(tiles).toHaveLength(1);
    expect(tiles[0]).toMatchObject({ label: "Tasks open today", value: "5" });
    expect(JSON.stringify(tiles)).not.toContain("99");
  });

  it("leave out a tile the data cannot fill, and say so", () => {
    const ctx = ctxAt(testDb(), NOW);
    const blocks = resolve(ctx, [
      { type: "line", text: "Here you go" },
      { type: "stats", tiles: [{ stat: "sleep", days: 7 }, { stat: "habit_streak", habit: "Flying lessons" }, { stat: "lift_last", exercise: "Bench press" }] },
    ]);
    expect(blocks.some((x) => x.type === "stats")).toBe(false);
    expect(blocks.at(-1)).toEqual({ type: "line", text: copy.ember.blocks.noData });
  });

  it("show the last bench session as logged", () => {
    const ctx = world();
    const tile = only(resolve(ctx, [{ type: "stats", tiles: [{ stat: "lift_last", exercise: "bench" }] }]), "stats").tiles[0];
    expect(tile).toEqual({ label: "Bench press, last time", value: "85 kg", detail: "15 Dec 2026, 3 sets of 5" });
  });
});

describe("rows", () => {
  it("show today's habits with their real state, each linking to the habit", () => {
    const ctx = world();
    const rows = only(resolve(ctx, [{ type: "rows", kind: "habits" }]), "rows").rows;
    const due = listHabits(ctx).filter((h) => h.streak.today.due && !h.streak.today.paused);
    expect(rows.map((r) => r.label)).toEqual(due.map((h) => h.name));
    expect(rows.find((r) => r.label === "Reading")).toMatchObject({ state: "12 of 20 pages", done: false });
    expect(rows.find((r) => r.label === "Morning prayer")).toMatchObject({ state: "Done", done: true });
    for (const r of rows) expect(r.href).toMatch(/^\/habits\/\d+$/);
  });

  it("show today's tasks, marking ones put off three times or more", () => {
    const ctx = world();
    const rows = only(resolve(ctx, [{ type: "rows", kind: "tasks" }]), "rows").rows;
    expect(rows.filter((r) => !r.done)).toHaveLength(5);
    expect(rows.find((r) => r.label === "File expense receipts")?.state).toBe("Put off 4 times");
  });

  it("show only the items named, and leave out names that match nothing", () => {
    const ctx = world();
    const rows = only(resolve(ctx, [{ type: "rows", kind: "habits", names: ["reading", "flying lessons"] }]), "rows").rows;
    expect(rows.map((r) => r.label)).toEqual(["Reading"]);
  });

  it("show recent workouts newest first", () => {
    const ctx = world();
    const rows = only(resolve(ctx, [{ type: "rows", kind: "workouts" }]), "rows").rows;
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0]!.state).toMatch(/^15 Dec 2026, \d+ sets$/);
    expect(rows[0]!.href).toMatch(/^\/train\/\d+$/);
  });
});

describe("other blocks", () => {
  it("clean the model's words and keep saved titles as written", () => {
    const ctx = world();
    const item = createLibraryItem(ctx, { type: "note", title: "Deep work - notes", body: "x" });
    const blocks = resolve(ctx, [
      { type: "line", text: "Here are 3 things - in order" },
      { type: "plan", steps: [{ time: "09:00", text: "Deep work - proposal" }, { text: "Groceries" }] },
      { type: "choices", options: ["Plan my day", "Plan my day", "Move it - tomorrow"] },
      { type: "links", items: [{ library: item.id }, { library: 99999 }, { page: "habits" }] },
    ]);
    expect(only(blocks, "line").text).toBe("Here are 3 things, in order");
    expect(only(blocks, "plan").steps).toEqual([{ time: "9:00", text: "Deep work, proposal" }, { text: "Groceries" }]);
    expect(only(blocks, "choices").options).toEqual(["Plan my day", "Move it, tomorrow"]);
    expect(only(blocks, "links").items).toEqual([
      { label: "Deep work - notes", href: `/library/${item.id}` },
      { label: "Habits", href: "/habits" },
    ]);
    // Choices always come last.
    expect(blocks.at(-1)?.type).toBe("choices");
  });

  it("reject blocks that break the rules", () => {
    expect(replyInputSchema.safeParse({ blocks: [] }).success).toBe(false);
    expect(replyInputSchema.safeParse({ blocks: [{ type: "choices", options: ["a", "b", "c", "d"] }] }).success).toBe(false);
    expect(replyInputSchema.safeParse({ blocks: [{ type: "plan", steps: [{ time: "25:00", text: "x" }] }] }).success).toBe(false);
    expect(replyInputSchema.safeParse({ blocks: [{ type: "links", items: [{ url: "https://example.com" }] }] }).success).toBe(false);
  });

  it("take claims out of lines when nothing was saved", () => {
    const r = honestBlocks(
      [
        { type: "line", text: "Logged your run" },
        { type: "stats", tiles: [{ label: "Open today", value: "5" }] },
      ],
      [],
      0,
    );
    expect(r.corrected).toBe(true);
    expect(r.blocks).toEqual([
      ...copy.ember.notSaved.split("\n").map((text) => ({ type: "line", text })),
      { type: "stats", tiles: [{ label: "Open today", value: "5" }] },
    ]);
  });
});

describe("tips", () => {
  it("keep two sentences on two lines instead of running them together", () => {
    const ctx = world();
    expect(resolveBlocks(ctx, { blocks: [{ type: "tip", text: "I left it as it is. Start with Friday." }] })).toEqual([{ type: "tip", text: "I left it as it is\nStart with Friday" }]);
  });
});

describe("honest replies with a draft waiting", () => {
  it("keep lines that describe the plan and add a note that nothing changed", () => {
    const r = honestBlocks([{ type: "line", text: "I moved the receipts to tomorrow" }], [], 1, true);
    expect(r.corrected).toBe(true);
    expect(r.blocks).toEqual([
      { type: "line", text: "I moved the receipts to tomorrow" },
      ...copy.ember.draftWaiting.split("\n").map((text) => ({ type: "line", text })),
    ]);
  });

  it("leave a reply with no claims as it is", () => {
    const blocks = [{ type: "line" as const, text: "Your plan is ready to review" }];
    expect(honestBlocks(blocks, [], 1, true)).toEqual({ blocks });
  });
});

describe("the reply tool in a chat", () => {
  it("is offered last, after every other tool", async () => {
    const ctx = world();
    const llm = scripted([[use(REPLY_TOOL, { blocks: [{ type: "line", text: "Hi" }] })]]);
    await runUtterance(ctx, "hello", "text", llm);
    const names = llm.requests[0]!.tools!.map((t) => t.name);
    expect(names.at(-1)).toBe(REPLY_TOOL);
    expect(names.slice(0, -1)).toEqual(toolDefinitions().map((t) => t.name));
  });

  it("answers how was my week with tiles, rows, a tip and quick replies", async () => {
    const ctx = world();
    const r = await runUtterance(ctx, "how was my week?", "text", fakeClaude());
    expect(r.blocks.map((x) => x.type)).toEqual(["line", "stats", "rows", "tip", "choices"]);
    expect(only(r.blocks, "stats").tiles).toHaveLength(4);
    // The plain words carry the tiles, for history and evals.
    expect(r.reply).toContain("All habits, 7 days:");
    expect(r.reply).not.toContain("Plan my day");
  });

  it("ends the message at the reply, after running the tools sent with it", async () => {
    const ctx = world();
    const llm = scripted([[use("log_habit", { habit: "Reading", amount: 8 }), use(REPLY_TOOL, { blocks: [{ type: "line", text: "Added 8 pages" }, { type: "rows", kind: "habits", names: ["Reading"] }] })]]);
    const r = await runUtterance(ctx, "read 8 pages", "text", llm);
    expect(llm.requests).toHaveLength(1);
    expect(r.saved).toHaveLength(1);
    expect(only(r.blocks, "rows").rows[0]).toMatchObject({ label: "Reading", state: "Done", done: true });
  });

  it("asks the model again when the reply is invalid", async () => {
    const ctx = world();
    const llm = scripted([[use(REPLY_TOOL, { blocks: [{ type: "choices", options: [] }] }, "bad")], [use(REPLY_TOOL, { blocks: [{ type: "line", text: "All good" }] }, "good")]]);
    const r = await runUtterance(ctx, "hi", "text", llm);
    expect(llm.requests).toHaveLength(2);
    const last = llm.requests[1]!.messages.at(-1)!.content as Anthropic.ToolResultBlockParam[];
    expect(last[0]).toMatchObject({ tool_use_id: "bad", is_error: true });
    expect(r.blocks).toEqual([{ type: "line", text: "All good" }]);
  });

  it("still shows a plain text reply, as lines", async () => {
    const ctx = world();
    const r = await runUtterance(ctx, "hi", "text", scripted([[{ type: "text", text: "Hello\nWhat can I do?", citations: null } as Anthropic.ContentBlock]]));
    expect(r.blocks).toEqual([
      { type: "line", text: "Hello" },
      { type: "line", text: "What can I do?" },
    ]);
  });
});

describe("this morning's health tiles", () => {
  it("show last night's sleep and this morning's HRV from today's Whoop day, and nothing for an older day", async () => {
    const { freshWorld } = await import("../../evals/harness");
    const { ctx } = await freshWorld();
    const row = ctx.db.$client.prepare(`select sleep_minutes, hrv_ms, resting_hr from whoop_days where date = '${ctx.today}'`).get() as { sleep_minutes: number; hrv_ms: number; resting_hr: number };
    const tiles = only(resolve(ctx, [{ type: "stats", tiles: [{ stat: "last_night_sleep" }, { stat: "today_hrv" }, { stat: "today_resting_hr" }] }]), "stats").tiles;
    expect(tiles.map((t) => t.value)).toEqual([`${Math.floor(row.sleep_minutes / 60)} h ${row.sleep_minutes % 60} min`, `${row.hrv_ms} ms`, `${row.resting_hr} bpm`]);
    ctx.db.$client.exec(`delete from whoop_days where date = '${ctx.today}'`);
    expect(resolve(ctx, [{ type: "stats", tiles: [{ stat: "last_night_sleep" }] }]).some((x) => x.type === "stats")).toBe(false);
  });
});
