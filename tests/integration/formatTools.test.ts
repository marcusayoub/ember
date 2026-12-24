import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import "@/agent/toolset";
import { runUtterance } from "@/agent/runner";
import { readSkill } from "@/agent/skills";
import { systemPrompt } from "@/agent/prompt";
import { agentTools, type ToolOutcome } from "@/agent/tools";
import { resolveFormatName } from "@/agent/toolsets/formats";
import type { LlmClient } from "@/integrations/claude";
import { undoBatch } from "@/server/actions/service";
import { directWriter } from "@/server/actions/writer";
import { tasks } from "@/server/db/schema";
import { getSettings } from "@/server/settings";
import { dayPlan, marksForDate, placeTask } from "@/server/services/listFormats";
import { tasksForDate } from "@/server/services/tasks";
import { freshWorld } from "../../evals/harness";

function scripted(responses: Anthropic.ContentBlock[][]): LlmClient {
  let i = 0;
  return {
    kind: "fake",
    async create() {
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
const use = (name: string, input: Record<string, unknown>): Anthropic.ContentBlock => ({ type: "tool_use", id: `t_${name}`, name, input }) as Anthropic.ContentBlock;

async function call(name: string, input: Record<string, unknown>) {
  const { ctx } = await world;
  const tool = agentTools().find((t) => t.name === name)!;
  return (await tool.run(tool.schema.parse(input), { ctx, writer: directWriter(ctx.db) })) as ToolOutcome;
}
let world = freshWorld();

describe("Ember's format tools", () => {
  it("finds formats by the names people use", () => {
    expect(resolveFormatName("big 3")).toBe("big3");
    expect(resolveFormatName("Big three and quick wins")).toBe("big3");
    expect(resolveFormatName("1 3 5")).toBe("o135");
    expect(resolveFormatName("one three five")).toBe("o135");
    expect(resolveFormatName("the four boxes one")).toBe("boxes");
    expect(resolveFormatName("urgent important matrix")).toBe("boxes");
    expect(resolveFormatName("my normal list")).toBe("simple");
    expect(resolveFormatName("time blocking")).toBe("blocks");
    expect(resolveFormatName("six in order")).toBe("six");
    expect(resolveFormatName("outcome list")).toBe("outcome");
    expect(resolveFormatName("hardest first")).toBe("hardest");
    expect(resolveFormatName("pizza")).toBeNull();
  });

  it("switches format with Undo through the action service, and never touches tasks", async () => {
    const { ctx, db } = await freshWorld();
    const before = JSON.stringify(db.select().from(tasks).all());
    const r = await runUtterance(ctx, "switch to big 3", "text", scripted([[use("set_list_format", { format: "big 3" })]]));
    expect(getSettings(db).taskFormat).toBe("big3");
    expect(r.cards.at(-1)).toMatchObject({ kind: "format", title: "Big 3 and quick wins", href: "/tasks" });
    expect(undoBatch(db, r.batchId as number, ctx.now).ok).toBe(true);
    expect(getSettings(db).taskFormat).toBe("simple");
    expect(JSON.stringify(db.select().from(tasks).all())).toBe(before);
  });

  it("places a task, at a time in Day blocks, and refuses a full section", async () => {
    world = freshWorld();
    const { ctx, db } = await world;
    const before = JSON.stringify(db.select().from(tasks).all());
    const timed = await call("place_task", { task: "quiz", section: "today", format: "day blocks", start: "14:00", minutes: 60 });
    expect(timed.summary).toBeTruthy();
    const quiz = tasksForDate(ctx, ctx.today).find((t) => t.title.includes("quiz"))!;
    expect(marksForDate(ctx, ctx.today).find((m) => m.taskId === quiz.id && m.format === "blocks")).toMatchObject({ startAt: "14:00", minutes: 60 });

    const open = tasksForDate(ctx, ctx.today).filter((t) => !t.completedAt);
    for (const t of open.slice(0, 3)) placeTask(ctx, { taskId: t.id, format: "big3", spot: "big3" });
    const full = await call("place_task", { task: open[3]!.title, section: "big 3", format: "big3" });
    expect(full.question).toBeTruthy();
    expect(marksForDate(ctx, ctx.today).filter((m) => m.format === "big3" && m.spot === "big3")).toHaveLength(3);

    expect((await call("place_task", { task: open[0]!.title, section: "not placed yet", format: "big3" })).summary).toBeTruthy();
    expect(marksForDate(ctx, ctx.today).filter((m) => m.format === "big3" && m.spot === "big3")).toHaveLength(2);
    expect((await call("place_task", { task: open[0]!.title, section: "nowhere", format: "big3" })).question).toBeTruthy();
    expect((await call("place_task", { task: open[0]!.title, section: "big 3", format: "simple" })).question).toBeTruthy();
    expect(JSON.stringify(db.select().from(tasks).all())).toBe(before);
  });

  it("saves the extras and today's plan, and reads the state back", async () => {
    world = freshWorld();
    const { ctx, db } = await world;
    await call("set_format_extras", { to_be: true, hardest_first: true });
    expect(getSettings(db)).toMatchObject({ extraToBe: true, extraHardest: true });
    await call("set_to_be", { words: "Calm" });
    await call("set_hardest_task", { task: "expense receipts" });
    expect(dayPlan(ctx, ctx.today)?.toBe).toBe("Calm");
    const state = (await call("get_list_format", {})).data as { toBeToday: string; hardestToday: string; tryRunning: null };
    expect(state).toMatchObject({ toBeToday: "Calm", hardestToday: "File expense receipts", tryRunning: null });
    const about = (await call("explain_format", { format: "four boxes" })).data as { tutorial: string };
    expect(about.tutorial).toBe("boxes");
    expect((await call("set_format_extras", {})).question).toBeTruthy();
  });

  it("has a skill that never names a person or calls a format better", () => {
    const skill = readSkill("list_formats");
    expect(skill).toContain("Never say a format works better");
    expect(skill).not.toMatch(/RPM|Rapid Planning/);
    expect(systemPrompt({ today: "2026-12-16", weekday: "Wednesday", timezone: "Europe/London", weightUnit: "kg" })).toContain("list_formats: ");
  });
});
