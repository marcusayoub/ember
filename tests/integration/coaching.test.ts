import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import "@/agent/toolset";
import { systemPrompt } from "@/agent/prompt";
import { confirmPending, runUtterance } from "@/agent/runner";
import { readSkill, SKILL_NAMES, voiceGuide } from "@/agent/skills";
import { agentTools } from "@/agent/tools";
import type { LlmClient, LlmRequest } from "@/integrations/claude";
import { undoBatch } from "@/server/actions/service";
import { listHabits } from "@/server/services/habits";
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
const run = (ctx: Awaited<ReturnType<typeof freshWorld>>["ctx"]) => listHabits(ctx).find((h) => h.name === "Run")!;

describe("skills and coaching", () => {
  it("always includes the voice guide and lists each skill in one line, but leaves the guides out until opened", () => {
    const prompt = systemPrompt({ today: "2026-12-16", weekday: "Wednesday", timezone: "Europe/London", weightUnit: "kg" });
    expect(prompt).toContain(voiceGuide());
    for (const name of SKILL_NAMES) {
      expect(prompt).toContain(`${name}: `);
      expect(prompt).not.toContain(readSkill(name));
    }
  });

  it("opens a guide by name and refuses names that are not skills", async () => {
    const tool = agentTools().find((t) => t.name === "open_skill")!;
    expect(tool.writes).toBe(false);
    expect(tool.schema.safeParse({ name: "../../.env" }).success).toBe(false);
    const { ctx } = await freshWorld();
    const out = await tool.run(tool.schema.parse({ name: "habit_coaching" }), { ctx, writer: undefined as never });
    expect(JSON.stringify(out)).toContain("never miss twice");
  });

  it("offers a habit change as a card with Accept, changes nothing until it is accepted, and Undo reverses it", async () => {
    const { ctx, db } = await freshWorld();
    const before = run(ctx).version;
    const seen: LlmRequest[] = [];
    const r = await runUtterance(
      ctx,
      "I keep missing my morning run, help",
      "text",
      scripted([[use("open_skill", { name: "habit_coaching" })], [use("suggest_habit_change", { habit: "Run", frequency: "weekly", times_per_week: 2, note: "After coffee" })]], seen),
    );
    expect(r.saved).toEqual([]);
    expect(r.confirms).toHaveLength(1);
    expect(r.confirms[0]).toMatchObject({ suggestion: true, prompt: "Try Run 2 times a week, with the note After coffee?\nTap Accept to change it from today" });
    expect(run(ctx).version.timesPerWeek).toBe(before.timesPerWeek);
    expect(run(ctx).note).toBeNull();
    // The model is told a suggestion is showing, not that anything changed.
    expect(JSON.stringify(seen.at(-1)?.messages)).toContain("suggestion_shown");
    expect(JSON.stringify(seen.at(-1)?.messages)).not.toContain("confirm_shown");

    const done = await confirmPending(ctx, r.confirms[0]!.id);
    expect(done.kind).toBe("done");
    expect(run(ctx).version).toMatchObject({ frequency: "weekly", timesPerWeek: 2 });
    expect(run(ctx).note).toBe("After coffee");
    if (done.kind === "done") {
      expect(done.card).toMatchObject({ kind: "habit", title: "Run" });
      expect(undoBatch(db, done.batchId!, ctx.now).ok).toBe(true);
    }
    expect(run(ctx).version).toMatchObject({ frequency: before.frequency, timesPerWeek: before.timesPerWeek });
  });

  it("asks what to change when a suggestion names no change", async () => {
    const { ctx } = await freshWorld();
    const r = await runUtterance(ctx, "help with run", "text", scripted([[use("suggest_habit_change", { habit: "Run" })]]));
    expect(r.confirms).toEqual([]);
    expect(r.questions).toHaveLength(1);
  });
});
