import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import "@/agent/toolset";
import { confirmPending, runUtterance } from "@/agent/runner";
import { isHealthNumber } from "@/domain/memory";
import type { LlmClient, LlmRequest } from "@/integrations/claude";
import { undoBatch } from "@/server/actions/service";
import { createJournalEntry, setJournalShared } from "@/server/services/journal";
import { createMemory, listMemories } from "@/server/services/memories";
import { deleteEverything } from "@/server/services/data";
import { freshWorld } from "../../evals/harness";

function scripted(responses: Anthropic.ContentBlock[][], seen: LlmRequest[] = []): LlmClient {
  let i = 0;
  return {
    kind: "fake",
    async create(req) {
      seen.push(req);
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

describe("memory", () => {
  it("remembers a lasting fact as a card that opens What Ember knows, and Undo forgets it", async () => {
    const { ctx, db } = await freshWorld();
    const r = await runUtterance(ctx, "remember I train before work", "text", scripted([[use("remember", { text: "Trains before work", topic: "routine" })]]));
    expect(listMemories(ctx).map((m) => [m.text, m.topic, m.source])).toEqual([["Trains before work", "routine", "ember"]]);
    expect(r.cards[0]).toEqual({ kind: "memory", action: "Remembered", title: "Trains before work", href: "/memories" });
    expect(undoBatch(db, r.batchId!, ctx.now).ok).toBe(true);
    expect(listMemories(ctx)).toEqual([]);
  });

  it("sends what Ember remembers with every request, after the cached instructions", async () => {
    const { ctx } = await freshWorld();
    createMemory(ctx, { text: "Trains before work", topic: "routine", source: "user" });
    const seen: LlmRequest[] = [];
    await runUtterance(ctx, "when do I train?", "text", scripted([], seen));
    const system = seen[0]!.system as Anthropic.TextBlockParam[];
    expect(system[0]!.cache_control).toBeDefined();
    expect(system[0]!.text).not.toContain("Trains before work");
    expect(system[1]!.text).toContain("routine: Trains before work");
  });

  it("keeps no health numbers", async () => {
    expect(isHealthNumber("Slept 6 hours last night")).toBe(true);
    expect(isHealthNumber("HRV usually around 50")).toBe(true);
    expect(isHealthNumber("Trains before work")).toBe(false);
    expect(isHealthNumber("Has 2 kids")).toBe(false);
    const { ctx } = await freshWorld();
    const r = await runUtterance(ctx, "remember my resting heart rate is 57", "text", scripted([[use("remember", { text: "Resting heart rate is 57" })]]));
    expect(r.saved).toEqual([]);
    expect(r.questions[0]).toMatch(/health numbers/);
    expect(listMemories(ctx)).toEqual([]);
  });

  it("remembers nothing in a turn that read the journal, in the same round or a later one", async () => {
    const { ctx } = await freshWorld();
    const entry = createJournalEntry(ctx, { text: "SHARED_SECRET_WORDS about my week" });
    setJournalShared(ctx, entry.id, true);
    const same = await runUtterance(ctx, "read my journal and remember what matters", "text", scripted([[use("read_shared_journal", {}, "a"), use("remember", { text: "Feels stretched thin", topic: "other" }, "b")]]));
    const later = await runUtterance(ctx, "read my journal then remember it", "text", scripted([[use("read_shared_journal", {})], [use("remember", { text: "Has a busy week" })]]));
    for (const r of [same, later]) {
      expect(r.saved).toEqual([]);
      expect(r.questions).toContain("I keep nothing from your journal, so I have not remembered that");
    }
    expect(listMemories(ctx)).toEqual([]);
  });

  it("forgets only after Confirm", async () => {
    const { ctx } = await freshWorld();
    createMemory(ctx, { text: "Trains before work", source: "user" });
    const r = await runUtterance(ctx, "forget that I train before work", "text", scripted([[use("forget", { memory: "train before work" })]]));
    expect(r.confirms).toHaveLength(1);
    expect(listMemories(ctx)).toHaveLength(1);
    const done = await confirmPending(ctx, r.confirms[0]!.id);
    expect(done.kind).toBe("done");
    expect(listMemories(ctx)).toEqual([]);
  });

  it("is gone after delete everything (the export test checks it is exported)", async () => {
    const { ctx, db } = await freshWorld();
    createMemory(ctx, { text: "Plans the week on Sunday", topic: "preference", source: "user" });
    await deleteEverything(db);
    expect(listMemories(ctx)).toEqual([]);
  });
});
