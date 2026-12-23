import { describe, expect, it } from "vitest";
import "@/agent/toolset";
import { systemPrompt } from "@/agent/prompt";
import { readSkill } from "@/agent/skills";
import { agentTools, type ToolOutcome } from "@/agent/tools";
import { directWriter } from "@/server/actions/writer";
import { calendarProposals } from "@/server/db/schema";
import { freshWorld } from "../../evals/harness";

async function propose(input: Record<string, unknown>) {
  const { ctx, db } = await freshWorld();
  const tool = agentTools().find((t) => t.name === "propose_time_block")!;
  const out = (await tool.run(tool.schema.parse(input), { ctx, writer: directWriter(ctx.db) })) as ToolOutcome;
  return { out, rows: db.select().from(calendarProposals).all().filter((p) => p.title === input.title) };
}

describe("brain dumps", () => {
  it("lists the brain dump guide in the prompt and opens it by name", () => {
    expect(systemPrompt({ today: "2026-12-16", weekday: "Wednesday", timezone: "Europe/London", weightUnit: "kg" })).toContain("brain_dump: ");
    expect(readSkill("brain_dump")).toContain("A correction replaces what came before it");
  });

  it("suggests a block at the time the person said, as a pending proposal only", async () => {
    const { out, rows } = await propose({ title: "Call mum", minutes: 30, date: "2026-12-20", at: "16:00" });
    expect(out.question).toBeUndefined();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ startAt: "2026-12-20T16:00:00.000Z", endAt: "2026-12-20T16:30:00.000Z", status: "pending", googleEventId: null });
    expect(out.card).toMatchObject({ kind: "calendar", detail: "20 Dec 2026, 16:00 to 16:30" });
  });

  it("refuses a stated time that has already passed", async () => {
    const { out, rows } = await propose({ title: "Too late", minutes: 30, date: "today", at: "06:00" });
    expect(out.question).toBeTruthy();
    expect(rows).toHaveLength(0);
  });

  it("rejects a time that is not HH:MM", async () => {
    const tool = agentTools().find((t) => t.name === "propose_time_block")!;
    expect(tool.schema.safeParse({ title: "x", minutes: 30, at: "4pm" }).success).toBe(false);
  });
});

describe("no second copy", () => {
  it("does not add a task already open that day", async () => {
    const { ctx } = await freshWorld();
    const tool = agentTools().find((t) => t.name === "create_task")!;
    const out = (await tool.run(tool.schema.parse({ title: "buy groceries" }), { ctx, writer: directWriter(ctx.db) })) as ToolOutcome;
    expect(out.question).toBe("Buy groceries is already on your list for today");
    expect(out.summary).toBeUndefined();
  });
});
