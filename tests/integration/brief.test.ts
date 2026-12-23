import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { BRIEF_SYSTEM, coachingFacts, createCheckin, getCheckin } from "@/agent/checkins";
import { copy } from "@/copy";
import type { LlmClient, LlmRequest } from "@/integrations/claude";
import { journalEntries, memories } from "@/server/db/schema";
import { freshWorld } from "../../evals/harness";

function says(text: string, seen: LlmRequest[] = []): LlmClient {
  return {
    kind: "fake",
    async create(req) {
      seen.push(req);
      return {
        id: "m",
        type: "message",
        role: "assistant",
        model: "fake",
        content: [{ type: "text", text, citations: null } as Anthropic.ContentBlock],
        stop_reason: "end_turn",
        stop_sequence: null,
        usage: { input_tokens: 0, output_tokens: 0 },
      } as unknown as Anthropic.Message;
    },
  };
}

describe("the morning brief", () => {
  it("lays out facts from code as tiles and rows, with Plan my day and Talk to Ember", async () => {
    const { ctx } = await freshWorld();
    await createCheckin(ctx, "morning", null);
    const c = getCheckin(ctx, "morning", ctx.today)!.content;
    expect(c.source).toBe("template");
    const types = c.blocks!.map((b) => b.type);
    expect(types[0]).toBe("line");
    expect(types).toEqual(expect.arrayContaining(["stats", "rows", "choices"]));
    expect(types).not.toContain("tip");
    const stats = c.blocks!.find((b) => b.type === "stats");
    expect(stats?.type === "stats" && stats.tiles[0]?.value).toBe("5");
    const rows = c.blocks!.find((b) => b.type === "rows");
    expect(rows?.type === "rows" && rows.rows.map((r) => r.label)).toEqual(expect.arrayContaining(["Send proposal to Northwind", "Buy groceries"]));
    expect(c.blocks!.at(-1)).toEqual({ type: "choices", options: [copy.checkin.planMyDay, copy.checkin.talkToEmber] });
    // Older screens still have the plain lines.
    expect(c.lines[0]).toBe(copy.checkin.goodMorning);
  });

  it("adds the model's coaching line when its numbers are all in the facts", async () => {
    const { ctx } = await freshWorld();
    ctx.db.insert(memories).values({ text: "Trains before work", topic: "routine", source: "user" }).run();
    const seen: LlmRequest[] = [];
    await createCheckin(ctx, "morning", says("Your Run streak is at 10 weeks. Keep it going before work.", seen));
    const c = getCheckin(ctx, "morning", ctx.today)!.content;
    expect(c.source).toBe("model");
    expect(c.blocks!.find((b) => b.type === "tip")).toEqual({ type: "tip", text: "Your Run streak is at 10 weeks\nKeep it going before work" });
    expect(seen[0]!.system).toBe(BRIEF_SYSTEM);
    expect(JSON.stringify(seen[0]!.messages)).toContain("KNOWN: Trains before work");
  });

  it("drops a coaching line with a number the facts do not have, keeping the facts", async () => {
    const { ctx } = await freshWorld();
    await createCheckin(ctx, "morning", says("Your Run streak is at 14 weeks."));
    const c = getCheckin(ctx, "morning", ctx.today)!.content;
    expect(c.source).toBe("template");
    expect(c.blocks!.some((b) => b.type === "tip")).toBe(false);
    expect(c.blocks!.some((b) => b.type === "stats")).toBe(true);
  });

  it("keeps the facts when the model is down", async () => {
    const { ctx } = await freshWorld();
    await createCheckin(ctx, "morning", { kind: "fake", create: () => Promise.reject(new Error("down")) });
    expect(getCheckin(ctx, "morning", ctx.today)!.content.blocks!.some((b) => b.type === "stats")).toBe(true);
  });

  it("never sends journal text to the model", async () => {
    const { ctx } = await freshWorld();
    ctx.db.insert(journalEntries).values({ date: ctx.today, text: "PRIVATE_BRIEF_WORDS" }).run();
    const seen: LlmRequest[] = [];
    await createCheckin(ctx, "morning", says("Keep going today.", seen));
    expect(JSON.stringify(seen)).not.toContain("PRIVATE_BRIEF_WORDS");
    expect(coachingFacts(ctx).join("\n")).not.toContain("PRIVATE_BRIEF_WORDS");
  });
});
