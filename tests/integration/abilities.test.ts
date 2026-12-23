import type Anthropic from "@anthropic-ai/sdk";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import "@/agent/toolset";
import { confirmPending, runUtterance } from "@/agent/runner";
import { agentTools, type ToolOutcome } from "@/agent/tools";
import { addDays } from "@/domain/dates";
import type { LlmClient } from "@/integrations/claude";
import { undoBatch } from "@/server/actions/service";
import { directWriter } from "@/server/actions/writer";
import type { Ctx } from "@/server/clock";
import { calendarProposals, checkins } from "@/server/db/schema";
import { listGroups } from "@/server/services/habitGroups";
import { listHabits } from "@/server/services/habits";
import { deleteTask, openTasks, tasksForDate } from "@/server/services/tasks";
import { appendToWorkout, listExercises, listWorkouts } from "@/server/services/workouts";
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
const use = (name: string, input: Record<string, unknown>, id = `t_${name}`): Anthropic.ContentBlock => ({ type: "tool_use", id, name, input }) as Anthropic.ContentBlock;

async function run(ctx: Ctx, name: string, input: Record<string, unknown>): Promise<ToolOutcome> {
  const tool = agentTools().find((t) => t.name === name)!;
  return (await tool.run(tool.schema.parse(input), { ctx, writer: directWriter(ctx.db) })) as ToolOutcome;
}

const yesterday = (ctx: Ctx) => addDays(ctx.today, -1);
const bench = (ctx: Ctx) => {
  const w = listWorkouts(ctx, { date: yesterday(ctx) })[0]!;
  return { workout: w, bench: w.exercises.find((e) => e.exercise.name === "Bench press")! };
};

describe("Ember can do what the app does", () => {
  it("makes a group called Mind, moves Reading into it, and one Undo puts it all back", async () => {
    const { ctx, db } = await freshWorld();
    const before = listHabits(ctx).find((h) => h.name === "Reading")!.group?.name ?? null;
    const r = await runUtterance(
      ctx,
      "make a group called Mind and move reading into it",
      "text",
      scripted([[use("create_habit_group", { name: "Mind" }, "a")], [use("update_habit", { habit: "Reading", group: "Mind" }, "b")]]),
    );
    expect(r.saved).toHaveLength(2);
    expect(r.cards[0]).toMatchObject({ kind: "group", action: "New group", title: "Mind", href: "/habits" });
    expect(listHabits(ctx).find((h) => h.name === "Reading")!.group?.name).toBe("Mind");

    expect(undoBatch(db, r.batchId!, ctx.now).ok).toBe(true);
    expect(listGroups(ctx).some((g) => g.name === "Mind")).toBe(false);
    expect(listHabits(ctx).find((h) => h.name === "Reading")!.group?.name ?? null).toBe(before);
  });

  it("changes yesterday's bench to 3 sets of 5, keeping its weight and warm ups, and Undo restores the old sets", async () => {
    const { ctx, db } = await freshWorld();
    const old = bench(ctx);
    const kg = old.bench.sets.find((s) => !s.isWarmup)!.weightKg;
    const warmups = old.bench.sets.filter((s) => s.isWarmup);
    const r = await runUtterance(
      ctx,
      "change yesterday's bench to 3 sets of 5",
      "text",
      scripted([[use("edit_logged_workout", { date: "yesterday", exercise: "bench", sets: [{ reps: 5 }, { reps: 5 }, { reps: 5 }] })]]),
    );
    expect(r.questions).toEqual([]);
    const now = bench(ctx);
    expect(now.bench.sets.filter((s) => !s.isWarmup)).toEqual([1, 2, 3].map(() => ({ reps: 5, weightKg: kg, isWarmup: false })));
    expect(now.bench.sets.filter((s) => s.isWarmup)).toEqual(warmups);
    // The other exercises in that workout are untouched.
    expect(now.workout.exercises.filter((e) => e.exercise.name !== "Bench press")).toEqual(old.workout.exercises.filter((e) => e.exercise.name !== "Bench press"));
    expect(r.cards[0]).toMatchObject({ kind: "workout", action: "Workout changed", title: "Bench press", detail: `Yesterday, 3 sets of 5 at ${kg} kg`, href: `/train/${old.workout.id}` });

    expect(undoBatch(db, r.batchId!, ctx.now).ok).toBe(true);
    expect(bench(ctx).bench.sets).toEqual(old.bench.sets);
  });

  it("asks for the weight rather than guess when the sets had two weights", async () => {
    const { ctx } = await freshWorld();
    const curl = listExercises(ctx).find((e) => !e.isBodyweight && e.name !== "Bench press")!;
    appendToWorkout(ctx, ctx.today, [{ exerciseId: curl.id, sets: [{ reps: 8, weightKg: 10, isWarmup: false }, { reps: 8, weightKg: 12, isWarmup: false }] }], directWriter(ctx.db));
    const out = await run(ctx, "edit_logged_workout", { date: "today", exercise: curl.name, sets: [{ reps: 10 }] });
    expect(out.question).toMatch(/weight/i);
    expect(out.summary).toBeUndefined();
  });

  it("says an exercise is not in that workout instead of adding it", async () => {
    const { ctx } = await freshWorld();
    const before = bench(ctx).workout;
    const other = listExercises(ctx).find((e) => !before.exercises.some((x) => x.exercise.id === e.id))!;
    const out = await run(ctx, "edit_logged_workout", { date: "yesterday", exercise: other.name, sets: [{ reps: 5, weight: 20 }] });
    expect(out.question).toContain(other.name);
    expect(bench(ctx).workout.exercises).toEqual(before.exercises);
  });

  it("deletes a habit group only after Confirm, moving its habits to the group the person names", async () => {
    const { ctx } = await freshWorld();
    const group = listGroups(ctx).find((g) => listHabits(ctx).some((h) => h.group?.id === g.id))!;
    const target = listGroups(ctx).find((g) => g.id !== group.id)!;
    const members = listHabits(ctx).filter((h) => h.group?.id === group.id).map((h) => h.id);

    // With habits in it and no group named for them, Ember asks where they go.
    const ask = await runUtterance(ctx, `delete the ${group.name} group`, "text", scripted([[use("delete_habit_group", { group: group.name })]]));
    expect(ask.confirms).toEqual([]);
    expect(ask.questions[0]).toContain(target.name);

    const r = await runUtterance(ctx, `delete ${group.name}, move them to ${target.name}`, "text", scripted([[use("delete_habit_group", { group: group.name, move_to: target.name })]]));
    expect(r.saved).toEqual([]);
    expect(r.confirms).toHaveLength(1);
    expect(listGroups(ctx).some((g) => g.id === group.id)).toBe(true);

    const done = await confirmPending(ctx, r.confirms[0]!.id);
    expect(done.kind).toBe("done");
    expect(listGroups(ctx).some((g) => g.id === group.id)).toBe(false);
    const after = listHabits(ctx).filter((h) => members.includes(h.id));
    expect(after).toHaveLength(members.length);
    expect(after.every((h) => h.group?.id === target.id)).toBe(true);
  });

  it("moves a task to the top of its day", async () => {
    const { ctx } = await freshWorld();
    const list = tasksForDate(ctx, ctx.today).filter((t) => !t.completedAt);
    const last = list.at(-1)!;
    const out = await run(ctx, "reorder_task", { task: last.title, position: "first" });
    expect(out.card).toMatchObject({ kind: "task", action: "Moved to the top", title: last.title });
    expect(tasksForDate(ctx, ctx.today).filter((t) => !t.completedAt)[0]!.id).toBe(last.id);
  });

  it("restores a deleted task, and says so when there is none", async () => {
    const { ctx } = await freshWorld();
    expect((await run(ctx, "restore_task", { task: "groceries" })).question).toBeTruthy();
    const t = openTasks(ctx).find((x) => x.title === "Buy groceries")!;
    deleteTask(ctx, t.id, directWriter(ctx.db));
    const out = await run(ctx, "restore_task", { task: "groceries" });
    expect(out.card).toMatchObject({ kind: "task", action: "Restored", title: "Buy groceries" });
    expect(openTasks(ctx).some((x) => x.id === t.id)).toBe(true);
  });

  it("gives a put off task a block tomorrow as a pending proposal only, and asks for the time if missing", async () => {
    const { ctx, db } = await freshWorld();
    const ask = await run(ctx, "handle_put_off_task", { task: "expense receipts", choice: "tomorrow_block" });
    expect(ask.question).toMatch(/time/i);
    const out = await run(ctx, "handle_put_off_task", { task: "expense receipts", choice: "tomorrow_block", time: "10:00" });
    expect(out.card).toMatchObject({ kind: "task", title: "File expense receipts", detail: "Block at 10:00 waiting for your approval" });
    const task = tasksForDate(ctx, addDays(ctx.today, 1)).find((x) => x.title === "File expense receipts")!;
    expect(task).toBeDefined();
    const proposals = db.select().from(calendarProposals).where(eq(calendarProposals.taskId, task.id)).all();
    expect(proposals).toHaveLength(1);
    expect(proposals[0]!.status).toBe("pending");
    expect(proposals[0]!.googleEventId ?? null).toBeNull();
  });

  it("deletes a put off task only after Confirm", async () => {
    const { ctx } = await freshWorld();
    const r = await runUtterance(ctx, "just delete the receipts task", "text", scripted([[use("handle_put_off_task", { task: "expense receipts", choice: "delete" })]]));
    expect(r.confirms).toHaveLength(1);
    expect(openTasks(ctx).some((t) => t.title === "File expense receipts")).toBe(true);
    await confirmPending(ctx, r.confirms[0]!.id);
    expect(openTasks(ctx).some((t) => t.title === "File expense receipts")).toBe(false);
  });

  it("finishes the open check in, Undo reopens it, and with none open it says so", async () => {
    const { ctx, db } = await freshWorld();
    expect((await run(ctx, "finish_checkin", {})).question).toBe("There is no open check in today");
    const row = db.insert(checkins).values({ kind: "night", date: ctx.today, content: { source: "template", lines: ["Good night"], avoidanceTaskIds: [] } }).returning().get();
    const r = await runUtterance(ctx, "done with my check in", "text", scripted([[use("finish_checkin", {})]]));
    expect(r.cards[0]).toMatchObject({ kind: "checkin", title: "Night check in", href: "/checkin/night" });
    expect(db.select().from(checkins).where(eq(checkins.id, row.id)).get()!.completedAt).toBeTruthy();
    expect(undoBatch(db, r.batchId!, ctx.now).ok).toBe(true);
    expect(db.select().from(checkins).where(eq(checkins.id, row.id)).get()!.completedAt).toBeNull();
  });

  it("has no tool that approves calendar time, disconnects a service, deletes everything or reads private journal entries", () => {
    const names = agentTools().map((t) => t.name);
    for (const n of names) expect(n).not.toMatch(/approve|dismiss|disconnect|delete_all|everything|export|passphrase|private/);
    expect(names.filter((n) => n.includes("journal"))).toEqual(expect.arrayContaining(["add_journal_entry", "read_shared_journal"]));
    expect(names.filter((n) => n.includes("journal")).sort()).toEqual(["add_journal_entry", "read_shared_journal"]);
  });
});
