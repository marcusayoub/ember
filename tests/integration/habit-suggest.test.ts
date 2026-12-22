import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";
import type { LlmClient, LlmRequest } from "@/integrations/claude";
import { fakeClaude } from "@/integrations/fakeClaude";
import { SUGGEST_GROUP_SYSTEM, suggestHabitGroup } from "@/server/services/habitSuggest";

const GROUPS = ["Physical", "Spiritual", "Entrepreneurship", "Academic"];

/** A model that answers with the text given, or runs the function given. */
function model(answer: string | ((req: LlmRequest) => Promise<string>)) {
  const create = vi.fn(async (req: LlmRequest) => {
    const text = typeof answer === "string" ? answer : await answer(req);
    return { content: [{ type: "text", text, citations: null }] } as unknown as Anthropic.Message;
  });
  const client: LlmClient = { kind: "live", create };
  return { client, create };
}

describe("group suggestion for a new habit", () => {
  it("returns the group the model names, sending the name as data with a short time limit", async () => {
    const { client, create } = model("Physical");
    expect(await suggestHabitGroup(client, "  Morning run ", GROUPS)).toBe("Physical");
    const req = create.mock.calls[0]![0];
    expect(req.system).toBe(SUGGEST_GROUP_SYSTEM);
    expect(JSON.parse(req.messages[0]!.content as string)).toEqual({ habit: "Morning run", groups: GROUPS });
    expect(req.timeoutMs).toBeGreaterThan(0);
  });

  it("accepts a reply in quotes, another case or with a full stop", async () => {
    expect(await suggestHabitGroup(model('"academic."').client, "Study Spanish", GROUPS)).toBe("Academic");
  });

  it("returns null for a reply that is not one of the groups, so no group is ever made", async () => {
    expect(await suggestHabitGroup(model("Health").client, "Morning run", GROUPS)).toBeNull();
    expect(await suggestHabitGroup(model("None").client, "Call mum", GROUPS)).toBeNull();
    expect(await suggestHabitGroup(model("Physical, maybe Spiritual").client, "Yoga", GROUPS)).toBeNull();
  });

  it("returns null when the model fails", async () => {
    const { client } = model(async () => {
      throw new Error("overloaded");
    });
    expect(await suggestHabitGroup(client, "Morning run", GROUPS)).toBeNull();
  });

  it("returns null when the model is too slow", async () => {
    const { client } = model(() => new Promise((resolve) => setTimeout(() => resolve("Physical"), 200)));
    const started = Date.now();
    expect(await suggestHabitGroup(client, "Morning run", GROUPS, 30)).toBeNull();
    expect(Date.now() - started).toBeLessThan(150);
  });

  it("does not ask without a model key, without groups or without a name", async () => {
    const { client, create } = model("Physical");
    expect(await suggestHabitGroup(null, "Morning run", GROUPS)).toBeNull();
    expect(await suggestHabitGroup(client, "Morning run", [])).toBeNull();
    expect(await suggestHabitGroup(client, "   ", GROUPS)).toBeNull();
    expect(create).not.toHaveBeenCalled();
  });

  it("is answered by the demo model from keywords, only with the user's own groups", async () => {
    const fake = fakeClaude();
    expect(await suggestHabitGroup(fake, "Morning run", GROUPS)).toBe("Physical");
    expect(await suggestHabitGroup(fake, "Evening prayer", GROUPS)).toBe("Spiritual");
    expect(await suggestHabitGroup(fake, "Call mum", GROUPS)).toBeNull();
    expect(await suggestHabitGroup(fake, "Morning run", ["Work", "Home"])).toBeNull();
  });
});
