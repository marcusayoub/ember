import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import "@/agent/toolset";
import { confirmPending, runChat } from "@/agent/runner";
import { createCheckin, getCheckin } from "@/agent/checkins";
import { EVENING_NOTE } from "@/agent/prompt";
import type { LlmClient, LlmRequest } from "@/integrations/claude";
import { undoBatch } from "@/server/actions/service";
import { memories } from "@/server/db/schema";
import { listHabits } from "@/server/services/habits";
import { freshWorld } from "../../evals/harness";

function scripted(responses: Anthropic.ContentBlock[][], seen: LlmRequest[] = []): LlmClient {
  let i = 0;
  return {
    kind: "fake",
    async create(req) {
      seen.push(req);
      const content = responses[i++] ?? [{ type: "text", text: "Logged", citations: null } as Anthropic.ContentBlock];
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
const toolCall = (name: string, input: Record<string, unknown>, id = `t_${name}`): Anthropic.ContentBlock => ({ type: "tool_use", id, name, input }) as Anthropic.ContentBlock;
const systemOf = (req: LlmRequest) => (Array.isArray(req.system) ? req.system.map((b) => b.text).join("\n") : String(req.system));

describe("the evening check in reply", () => {
  it("tells Ember it is the evening reply only when it is", async () => {
    const { ctx } = await freshWorld();
    const seen: LlmRequest[] = [];
    await runChat(ctx, { text: "did my reading", source: "text", context: "evening" }, scripted([], seen));
    await runChat(ctx, { text: "did my reading", source: "text" }, scripted([], seen));
    expect(systemOf(seen[0]!)).toContain(EVENING_NOTE);
    expect(systemOf(seen[1]!)).not.toContain(EVENING_NOTE);
    // The cached instructions are the same either way.
    expect((seen[0]!.system as Anthropic.TextBlockParam[])[0]).toEqual((seen[1]!.system as Anthropic.TextBlockParam[])[0]);
  });

  it("logs what was done, finishes the night check in, and one Undo reverses both", async () => {
    const { ctx } = await freshWorld();
    await createCheckin(ctx, "night", null);
    const r = await runChat(
      ctx,
      { text: "did my reading, skipped the run, felt tired", source: "text", context: "evening" },
      scripted([[toolCall("log_habit", { habit: "Reading", complete: true }, "a"), toolCall("finish_checkin", { kind: "night" }, "b")]]),
    );
    expect(r.cards.map((c) => c.kind)).toEqual(["habit", "checkin"]);
    expect(listHabits(ctx).find((h) => h.name === "Reading")!.streak.today.complete).toBe(true);
    expect(getCheckin(ctx, "night", ctx.today)!.completedAt).toBeTruthy();
    undoBatch(ctx.db, r.batchId!, ctx.now);
    expect(listHabits(ctx).find((h) => h.name === "Reading")!.streak.today.complete).toBe(false);
    expect(getCheckin(ctx, "night", ctx.today)!.completedAt).toBeNull();
  });

  it("saves a journal reply privately before any model call, as always", async () => {
    const { ctx } = await freshWorld();
    const seen: LlmRequest[] = [];
    const r = await runChat(ctx, { text: "journal today was heavy", source: "text", context: "evening" }, scripted([], seen));
    expect(r.kind).toBe("journal");
    expect(seen).toHaveLength(0);
  });
});

describe("suggest_memory", () => {
  it("offers a memory to accept; accepting keeps it and Undo takes it back", async () => {
    const { ctx } = await freshWorld();
    const r = await runChat(ctx, { text: "I always read before bed", source: "text", context: "evening" }, scripted([[toolCall("suggest_memory", { text: "Reads before bed", topic: "routine" })]]));
    expect(r.confirms[0]).toMatchObject({ suggestion: true });
    expect(r.confirms[0]!.prompt).toContain("Reads before bed");
    expect(ctx.db.select().from(memories).all()).toHaveLength(0);
    const done = await confirmPending(ctx, r.confirms[0]!.id);
    if (done.kind !== "done") throw new Error(done.kind);
    expect(ctx.db.select().from(memories).all().map((m) => m.text)).toEqual(["Reads before bed"]);
    undoBatch(ctx.db, done.batchId!, ctx.now);
    expect(ctx.db.select().from(memories).all()).toHaveLength(0);
  });

  it("refuses a health number and is refused after a journal read", async () => {
    const { ctx } = await freshWorld();
    const a = await runChat(ctx, { text: "my HRV is 50", source: "text" }, scripted([[toolCall("suggest_memory", { text: "HRV is usually 50" })]]));
    expect(a.confirms).toHaveLength(0);
    expect(a.questions.length).toBeGreaterThan(0);
    const b = await runChat(ctx, { text: "how was my week", source: "text" }, scripted([[toolCall("read_shared_journal", {}, "j"), toolCall("suggest_memory", { text: "Had a hard week at work" }, "m")]]));
    expect(b.confirms).toHaveLength(0);
    expect(ctx.db.select().from(memories).all()).toHaveLength(0);
  });
});
