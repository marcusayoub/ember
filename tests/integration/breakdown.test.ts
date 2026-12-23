import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import "@/agent/toolset";
import { confirmPending, runUtterance } from "@/agent/runner";
import { agentTools, type ToolOutcome } from "@/agent/tools";
import { readSkill, SKILL_NAMES } from "@/agent/skills";
import type { LlmClient } from "@/integrations/claude";
import { undoBatch } from "@/server/actions/service";
import { directWriter } from "@/server/actions/writer";
import type { Ctx } from "@/server/clock";
import { calendarProposals, goals, milestones, tasks, workoutRoutines } from "@/server/db/schema";
import { createRoutine, deleteRoutine } from "@/server/services/routines";
import { plansForDate } from "@/server/services/workoutPlans";
import { addDays } from "@/domain/dates";
import { freshWorld } from "../../evals/harness";

function scripted(responses: Anthropic.ContentBlock[][]): LlmClient {
  let i = 0;
  return {
    kind: "fake",
    async create() {
      const content = responses[i++] ?? [{ type: "text", text: "Ready to review", citations: null } as Anthropic.ContentBlock];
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
const toolCall = (name: string, input: Record<string, unknown>): Anthropic.ContentBlock => ({ type: "tool_use", id: `t_${name}`, name, input }) as Anthropic.ContentBlock;

const planTool = () => agentTools().find((t) => t.name === "plan_workout")!;
async function plan(ctx: Ctx, input: Record<string, unknown>) {
  const tool = planTool();
  return (await tool.run(tool.schema.parse(input), { ctx, writer: directWriter(ctx.db) })) as ToolOutcome;
}

describe("goal breakdown and training skills", () => {
  it("are listed and readable", () => {
    expect(SKILL_NAMES).toEqual(expect.arrayContaining(["goal_breakdown", "training"]));
    expect(readSkill("goal_breakdown")).toMatch(/draft_plan/);
    expect(readSkill("training")).toMatch(/Never make one up/);
  });
});

describe("a goal breakdown draft", () => {
  it("creates a new goal, its milestones and a linked first task in one batch that Undo reverses", async () => {
    const { ctx } = await freshWorld();
    const before = { goals: ctx.db.select().from(goals).all().length, tasks: ctx.db.select().from(tasks).all().length };
    const r = await runUtterance(
      ctx,
      "break down my goal to learn Spanish",
      "text",
      scripted([
        [
          toolCall("draft_plan", {
            title: "Learn Spanish",
            steps: [
              { tool: "create_goal", input: { title: "Learn Spanish", area: "Academic" }, label: "New goal Learn Spanish" },
              { tool: "create_milestone", input: { goal: "Learn Spanish", title: "Finish A1" }, label: "Milestone Finish A1" },
              { tool: "create_task", input: { title: "Book a first lesson", date: "tomorrow", milestone: "Finish A1" }, label: "Book a first lesson tomorrow" },
            ],
          }),
        ],
      ]),
    );
    expect(r.confirms[0]?.draft?.steps).toHaveLength(3);
    expect(ctx.db.select().from(goals).all()).toHaveLength(before.goals);

    const done = await confirmPending(ctx, r.confirms[0]!.id);
    expect(done.kind).toBe("done");
    if (done.kind !== "done") return;
    expect(done.questions).toEqual([]);
    const goal = ctx.db.select().from(goals).all().find((g) => g.title === "Learn Spanish")!;
    const ms = ctx.db.select().from(milestones).all().filter((m) => m.goalId === goal.id);
    expect(ms.map((m) => m.title)).toEqual(["Finish A1"]);
    const task = ctx.db.select().from(tasks).all().find((t) => t.title === "Book a first lesson")!;
    expect(task.milestoneId).toBe(ms[0]!.id);
    expect(task.scheduledDate).toBe(addDays(ctx.today, 1));

    undoBatch(ctx.db, done.batchId!, ctx.now);
    expect(ctx.db.select().from(goals).all()).toHaveLength(before.goals);
    expect(ctx.db.select().from(tasks).all()).toHaveLength(before.tasks);
    expect(ctx.db.select().from(milestones).all().some((m) => m.title === "Finish A1")).toBe(false);
  });
});

describe("plan_workout", () => {
  it("changes a saved workout for one day only, and Train's data shows the change", async () => {
    const { ctx } = await freshWorld();
    const routine = createRoutine(ctx, { name: "Push day", details: "Bench press 3 x 5 at 85 kg", days: [3] });
    const out = await plan(ctx, { workout: "Push day", details: "Bench press 2 x 5 at 75 kg" });
    expect(out.card).toMatchObject({ kind: "routine", title: "Push day", href: "/train" });
    expect(plansForDate(ctx, ctx.today)).toMatchObject([{ routineId: routine.id, details: "Bench press 2 x 5 at 75 kg" }]);
    expect(ctx.db.select().from(workoutRoutines).all()[0]!.details).toBe("Bench press 3 x 5 at 85 kg");

    // A second change the same day replaces the first.
    await plan(ctx, { workout: "Push day", details: "Bench press 2 x 5 at 70 kg" });
    expect(plansForDate(ctx, ctx.today)).toHaveLength(1);
    expect(plansForDate(ctx, addDays(ctx.today, 1))).toHaveLength(0);
  });

  it("refuses a day already past and a saved workout that does not exist", async () => {
    const { ctx } = await freshWorld();
    expect((await plan(ctx, { details: "Walk", date: "yesterday" })).question).toBeTruthy();
    expect((await plan(ctx, { workout: "Nothing like this", details: "Walk" })).question).toBeTruthy();
    expect(plansForDate(ctx, ctx.today)).toHaveLength(0);
  });

  it("is reversed by Undo inside a draft, and deleting the saved workout removes its plans", async () => {
    const { ctx } = await freshWorld();
    const routine = createRoutine(ctx, { name: "Push day", details: "Bench press 3 x 5 at 85 kg", days: [3] });
    const r = await runUtterance(
      ctx,
      "I'm sore, adjust today's workout",
      "text",
      scripted([[toolCall("draft_plan", { title: "Lighter push day", steps: [{ tool: "plan_workout", input: { workout: "Push day", details: "Bench press 2 x 5 at 75 kg" }, label: "Push day, lighter" }] })]]),
    );
    const done = await confirmPending(ctx, r.confirms[0]!.id);
    if (done.kind !== "done") throw new Error(done.kind);
    expect(plansForDate(ctx, ctx.today)).toHaveLength(1);
    undoBatch(ctx.db, done.batchId!, ctx.now);
    expect(plansForDate(ctx, ctx.today)).toHaveLength(0);

    await plan(ctx, { workout: "Push day", details: "Bench press 2 x 5 at 75 kg" });
    deleteRoutine(ctx, routine.id, directWriter(ctx.db));
    expect(plansForDate(ctx, ctx.today)).toHaveLength(0);
  });

  it("get_workouts shows what is planned today and tomorrow, with the change for the day", async () => {
    const { ctx } = await freshWorld();
    createRoutine(ctx, { name: "Push day", details: "Bench press 3 x 5 at 85 kg", days: [3] });
    await plan(ctx, { workout: "Push day", details: "Bench press 2 x 5 at 75 kg" });
    const tool = agentTools().find((t) => t.name === "get_workouts")!;
    const out = tool.run(tool.schema.parse({}), { ctx, writer: directWriter(ctx.db) }) as ToolOutcome;
    const planned = (out.data as { planned: Array<{ date: string; workouts: unknown[] }> }).planned;
    expect(planned[0]).toEqual({ date: ctx.today, workouts: [{ savedWorkout: "Push day", details: "Bench press 2 x 5 at 75 kg", changedForTheDay: true }] });
    expect(planned[1]).toEqual({ date: addDays(ctx.today, 1), workouts: [] });
  });
});

describe("propose_time_block", () => {
  it("links the block to the one open task its title names, when no task is given", async () => {
    const { ctx } = await freshWorld();
    const tool = agentTools().find((t) => t.name === "propose_time_block")!;
    await tool.run(tool.schema.parse({ title: "Statistics quiz", minutes: 60 }), { ctx, writer: directWriter(ctx.db) });
    await tool.run(tool.schema.parse({ title: "Focus time", minutes: 30, date: "tomorrow" }), { ctx, writer: directWriter(ctx.db) });
    const rows = ctx.db.select().from(calendarProposals).all();
    const quiz = ctx.db.select().from(tasks).all().find((t) => t.title === "Statistics module 3 quiz")!;
    expect(rows.find((p) => p.title === "Statistics quiz")?.taskId).toBe(quiz.id);
    expect(rows.find((p) => p.title === "Focus time")?.taskId).toBeNull();
  });
});

describe("update_saved_workout add", () => {
  it("adds lines at the end and keeps the rest", async () => {
    const { ctx } = await freshWorld();
    createRoutine(ctx, { name: "Push day", details: "Bench press 3 x 5", days: [3] });
    const tool = agentTools().find((t) => t.name === "update_saved_workout")!;
    await tool.run(tool.schema.parse({ workout: "Push day", add: "Face pulls 3 x 15" }), { ctx, writer: directWriter(ctx.db) });
    expect(ctx.db.select().from(workoutRoutines).all()[0]!.details).toBe("Bench press 3 x 5\nFace pulls 3 x 15");
  });
});
