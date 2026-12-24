import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import "@/agent/toolset";
import { confirmPending, runUtterance } from "@/agent/runner";
import { agentTools, type ToolOutcome } from "@/agent/tools";
import { applyDraftChanges } from "@/domain/drafts";
import type { LlmClient, LlmRequest } from "@/integrations/claude";
import { undoBatch } from "@/server/actions/service";
import { directWriter } from "@/server/actions/writer";
import type { Ctx } from "@/server/clock";
import { calendarProposals } from "@/server/db/schema";
import { fakeGoogle, type GoogleCalendar } from "@/integrations/google";
import { setTestIntegrations } from "@/integrations/registry";
import { approveMany, eventsAddedBy, proposalsCreatedBy, removeEvents } from "@/server/services/calendar";
import { tasksForDate } from "@/server/services/tasks";
import { addDays } from "@/domain/dates";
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
const toolCall = (name: string, input: Record<string, unknown>, id = `t_${name}`): Anthropic.ContentBlock => ({ type: "tool_use", id, name, input }) as Anthropic.ContentBlock;

const PLAN = {
  title: "Your plan for today",
  steps: [
    { tool: "propose_time_block", input: { title: "Northwind proposal", date: "today", at: "10:00", minutes: 90 }, label: "10:00 Northwind proposal, 90 minutes" },
    { tool: "propose_time_block", input: { title: "Statistics quiz", date: "today", at: "14:00", minutes: 60 }, label: "14:00 Statistics quiz, 60 minutes" },
    { tool: "reschedule_task", input: { task: "File expense receipts", date: "tomorrow" }, label: "Move File expense receipts to tomorrow" },
  ],
};

const proposals = (ctx: Ctx) => ctx.db.select().from(calendarProposals).all().filter((p) => p.title !== "Deep work on the proposal");

async function makeDraft(ctx: Ctx) {
  const seen: LlmRequest[] = [];
  const r = await runUtterance(ctx, "plan my day", "text", scripted([[toolCall("draft_plan", PLAN)]], seen));
  return { r, seen };
}

describe("drafts", () => {
  it("shows a plan as one draft card and changes nothing until it is approved", async () => {
    const { ctx } = await freshWorld();
    const { r, seen } = await makeDraft(ctx);
    expect(r.saved).toEqual([]);
    expect(r.confirms).toHaveLength(1);
    expect(r.confirms[0]!.draft?.steps).toEqual([
      { label: "10:00 Northwind proposal, 90 minutes", fields: { title: "Northwind proposal", date: "today", at: "10:00", minutes: 90 }, calendar: true },
      { label: "14:00 Statistics quiz, 60 minutes", fields: { title: "Statistics quiz", date: "today", at: "14:00", minutes: 60 }, calendar: true },
      { label: "Move File expense receipts to tomorrow", fields: { date: "tomorrow" } },
    ]);
    expect(JSON.stringify(seen.at(-1)?.messages)).toContain("draft_shown");
    expect(proposals(ctx)).toHaveLength(0);
    expect(tasksForDate(ctx, ctx.today).some((t) => t.title === "File expense receipts")).toBe(true);
  });

  it("runs the steps left, with edits, in one batch that one Undo reverses; blocks stay pending proposals", async () => {
    const { ctx, db } = await freshWorld();
    const { r } = await makeDraft(ctx);
    const done = await confirmPending(ctx, r.confirms[0]!.id, { remove: [1], edits: { "0": { at: "11:00", minutes: 60 } } });
    expect(done.kind).toBe("done");
    if (done.kind !== "done") return;
    expect(done.cards.map((c) => c.kind)).toEqual(["calendar", "task"]);
    const made = proposals(ctx);
    expect(made).toHaveLength(1);
    expect(made[0]).toMatchObject({ title: "Northwind proposal", startAt: "2026-12-16T11:00:00.000Z", endAt: "2026-12-16T12:00:00.000Z", status: "pending", googleEventId: null });
    expect(tasksForDate(ctx, addDays(ctx.today, 1)).some((t) => t.title === "File expense receipts")).toBe(true);

    expect(undoBatch(db, done.batchId!, ctx.now)).toMatchObject({ ok: true });
    expect(proposals(ctx)).toHaveLength(0);
    expect(tasksForDate(ctx, ctx.today).some((t) => t.title === "File expense receipts")).toBe(true);
  });

  it("the approve tap adds the plan's blocks to Google, and Undo takes them off again", async () => {
    const { ctx, db } = await freshWorld();
    const inner = fakeGoogle(() => ctx.settings.timezone);
    const inserted: string[] = [];
    const deleted: string[] = [];
    const google: GoogleCalendar = {
      ...inner,
      async insertEvent(t, cal, ev) {
        inserted.push(ev.id);
        return inner.insertEvent(t, cal, ev);
      },
      async deleteEvent(t, cal, id) {
        deleted.push(id);
        return inner.deleteEvent(t, cal, id);
      },
    };
    setTestIntegrations({ google, whoop: null, push: null });
    try {
      const { r } = await makeDraft(ctx);
      const done = await confirmPending(ctx, r.confirms[0]!.id);
      if (done.kind !== "done") throw new Error("not done");
      expect(inserted).toHaveLength(0);
      const ids = proposalsCreatedBy(ctx, done.batchId!);
      expect(ids).toHaveLength(2);
      const results = await approveMany(ctx, ids);
      // 14:00 clashes with an event, so that block gets a new time and waits for a second tap.
      expect(results.map((x) => x.result.kind)).toEqual(["approved", "moved"]);
      expect(inserted).toHaveLength(1);
      expect((await approveMany(ctx, ids)).map((x) => x.result.kind)).toEqual(["already", "approved"]);
      expect(inserted).toHaveLength(2);
      const added = eventsAddedBy(ctx, done.batchId!);
      expect(added.map((e) => e.googleEventId).sort()).toEqual([...inserted].sort());

      expect(undoBatch(db, done.batchId!, ctx.now)).toMatchObject({ ok: true });
      expect(proposals(ctx)).toHaveLength(0);
      expect(await removeEvents(ctx, added)).toBe(true);
      expect(deleted.sort()).toEqual([...inserted].sort());
    } finally {
      setTestIntegrations(undefined);
    }
  });

  it("lasts until the end of the day, then expires", async () => {
    const { ctx } = await freshWorld();
    const { r } = await makeDraft(ctx);
    const evening = { ...ctx, now: new Date("2026-12-16T22:30:00Z") };
    const nextDay = { ...ctx, now: new Date("2026-12-17T08:00:00Z"), today: "2026-12-17" };
    const { r: r2 } = await makeDraft(ctx);
    expect((await confirmPending(evening, r.confirms[0]!.id)).kind).toBe("done");
    expect((await confirmPending(nextDay, r2.confirms[0]!.id)).kind).toBe("expired");
  });

  it("does nothing when every step was removed", async () => {
    const { ctx } = await freshWorld();
    const { r } = await makeDraft(ctx);
    const done = await confirmPending(ctx, r.confirms[0]!.id, { remove: [0, 1, 2] });
    expect(done).toMatchObject({ kind: "done", batchId: null, cards: [] });
    expect(proposals(ctx)).toHaveLength(0);
  });

  it("refuses a draft with a step whose input is wrong, and never holds a delete", async () => {
    const { ctx } = await freshWorld();
    const bad = { title: "Plan", steps: [{ tool: "propose_time_block", input: { title: "x", at: "4pm" }, label: "Bad step" }] };
    const r = await runUtterance(ctx, "plan my day", "text", scripted([[toolCall("draft_plan", bad)]]));
    expect(r.confirms).toEqual([]);
    expect(r.questions[0]).toContain("Bad step");
    const tool = agentTools().find((t) => t.name === "draft_plan")!;
    expect(tool.schema.safeParse({ title: "x", steps: [{ tool: "delete_task", input: { task: "Buy groceries" }, label: "Delete" }] }).success).toBe(false);
  });

  it("edits only fields a step already has", () => {
    const steps = [{ tool: "reschedule_task", input: { task: "A", date: "tomorrow" }, label: "Move A" }];
    expect(applyDraftChanges(steps, { edits: { "0": { date: "2026-12-20", title: "Sneaky" } } })[0]!.input).toEqual({ task: "A", date: "2026-12-20" });
    expect(applyDraftChanges(steps, { edits: { "5": { date: "x" } }, remove: [9] })).toEqual(steps);
  });

  it("gives a day plan its tasks, habits due, free time and recovery, with event titles marked untrusted", async () => {
    const { ctx } = await freshWorld();
    const tool = agentTools().find((t) => t.name === "get_day_context")!;
    const out = (await tool.run(tool.schema.parse({}), { ctx, writer: directWriter(ctx.db) })) as ToolOutcome;
    const data = out.data as { tasks: Array<{ title: string; putOffTimes: number }>; habits: unknown[]; calendar: { connected: boolean; events: Array<{ untrusted_content: string }>; freeBlocks: unknown[] } };
    expect(data.tasks.map((t) => t.title)).toContain("File expense receipts");
    expect(data.tasks.find((t) => t.title === "File expense receipts")!.putOffTimes).toBe(4);
    expect(data.habits.length).toBeGreaterThan(0);
    expect(data.calendar.connected).toBe(true);
    expect(data.calendar.freeBlocks.length).toBeGreaterThan(0);
    for (const e of data.calendar.events) expect(typeof e.untrusted_content).toBe("string");
  });
});
