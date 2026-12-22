import type Anthropic from "@anthropic-ai/sdk";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { cancelPending, chatHistorySchema, confirmPending, runChat } from "@/agent/runner";
import type { LlmClient, LlmRequest } from "@/integrations/claude";
import { undoBatch } from "@/server/actions/service";
import { habitLogs, pendingActions } from "@/server/db/schema";
import { createGoal, createMilestone, getGoal } from "@/server/services/goals";
import { createHabit, getHabit, listHabits, logHabit } from "@/server/services/habits";
import { listCategories } from "@/server/services/taskCategories";
import { createTask, getTask, tasksForDate } from "@/server/services/tasks";
import { createRoutine, listRoutines, logRoutine } from "@/server/services/routines";
import { getWorkout, listWorkouts } from "@/server/services/workouts";
import { getSettings } from "@/server/settings";
import { ctxAt, testDb } from "./helpers";

const NOW = "2026-12-18T12:00:00Z";
const LATER = "2026-12-18T12:30:00Z";

type Call = { name: string; input: Record<string, unknown> };

/** A model that replies with the given tool calls, then a short text, and records every request. */
function scripted(turns: Call[][], finalText = "Done"): LlmClient & { requests: LlmRequest[] } {
  let i = 0;
  const requests: LlmRequest[] = [];
  return {
    kind: "fake",
    requests,
    async create(req) {
      requests.push(structuredClone(req));
      const calls = turns[i++];
      const content = calls
        ? calls.map((c, j) => ({ type: "tool_use", id: `t${i}_${j}`, name: c.name, input: c.input }))
        : [{ type: "text", text: finalText, citations: null }];
      return {
        id: `m${i}`,
        type: "message",
        role: "assistant",
        model: "fake",
        content,
        stop_reason: calls ? "tool_use" : "end_turn",
        stop_sequence: null,
        usage: { input_tokens: 0, output_tokens: 0 },
      } as unknown as Anthropic.Message;
    },
  };
}

function setup() {
  const db = testDb();
  const ctx = ctxAt(db, NOW);
  const meditate = createHabit(ctx, { name: "Meditation", schedule: { kind: "yes_no", frequency: "daily" } });
  const reading = createHabit(ctx, { name: "Reading", schedule: { kind: "measured", target: 20, unit: "pages", frequency: "daily" } });
  const cats = listCategories(ctx);
  const academics = cats.find((c) => c.name === "Academics")!;
  const lab = createTask(ctx, { title: "Lab report", categoryId: academics.id });
  const groceries = createTask(ctx, { title: "Buy groceries" });
  const bank = createTask(ctx, { title: "Call the bank" });
  return { db, ctx, meditate, reading, cats, lab, groceries, bank };
}

const say = (ctx: ReturnType<typeof setup>["ctx"], text: string, llm: LlmClient, history: Array<{ role: "user" | "assistant"; text: string }> = []) =>
  runChat(ctx, { text, history, source: "text" }, llm);

describe("Ember chat", () => {
  it("adds a task to a named category and says what it did in one line", async () => {
    const { ctx } = setup();
    const res = await say(ctx, "add email Kayla to Entrepreneurship", scripted([[{ name: "create_task", input: { title: "email Kayla", category: "Entrepreneurship" } }]]));
    expect(res.saved).toEqual(["Task added to Entrepreneurship / Career: email Kayla"]);
    expect(tasksForDate(ctx, ctx.today).find((t) => t.title === "email Kayla")?.categoryName).toBe("Entrepreneurship / Career");
    expect(res.batchId).not.toBeNull();
  });

  it("logs a habit check off made by Ember with source agent", async () => {
    const { ctx, db, meditate } = setup();
    const res = await say(ctx, "check off meditation", scripted([[{ name: "log_habit", input: { habit: "meditation" } }]]));
    expect(res.saved).toEqual(["Meditation done"]);
    const log = db.select().from(habitLogs).where(eq(habitLogs.habitId, meditate.id)).get();
    expect(log?.source).toBe("agent");
  });

  it("moves one task to tomorrow without asking", async () => {
    const { ctx, lab } = setup();
    const res = await say(ctx, "move my lab report to tomorrow", scripted([[{ name: "move_tasks", input: { tasks: ["lab report"], date: "tomorrow" } }]]));
    expect(res.confirms).toEqual([]);
    expect(res.saved).toEqual(["Lab report moved to tomorrow"]);
    expect(getTask(ctx, lab.id)?.scheduledDate).toBe("2026-12-19");
  });

  it("sends earlier turns as plain text, newest message last, and never sends journal text", async () => {
    const { ctx } = setup();
    const llm = scripted([]);
    const history = chatHistorySchema.parse([
      { role: "assistant", text: "Hello" },
      { role: "user", text: "journal I felt low today" },
      { role: "user", text: "add buy milk" },
      { role: "assistant", text: "Task added: buy milk" },
    ]);
    await say(ctx, "and eggs too", llm, history);
    const messages = llm.requests[0]!.messages;
    expect(messages.map((m) => [m.role, m.content])).toEqual([
      ["user", "add buy milk"],
      ["assistant", "Task added: buy milk"],
      ["user", "and eggs too"],
    ]);
  });

  it("caps history at 20 turns of 4000 characters", () => {
    expect(chatHistorySchema.safeParse(Array.from({ length: 21 }, () => ({ role: "user", text: "x" }))).success).toBe(false);
    expect(chatHistorySchema.safeParse([{ role: "user", text: "x".repeat(4001) }]).success).toBe(false);
  });

  it("saves a message starting with journal before any model call", async () => {
    const { ctx } = setup();
    const llm = scripted([]);
    const res = await say(ctx, "journal quiet morning", llm);
    expect(res.kind).toBe("journal");
    expect(llm.requests).toHaveLength(0);
  });

  it("sends a stable cached system block and today's details after it", async () => {
    const { ctx } = setup();
    const llm = scripted([]);
    await say(ctx, "what is left today", llm);
    const system = llm.requests[0]!.system as Anthropic.TextBlockParam[];
    expect(system[0]?.cache_control).toEqual({ type: "ephemeral" });
    expect(system[0]?.text).toContain("You are Ember");
    expect(system[0]?.text).not.toContain("2026-12-18");
    expect(system[1]?.text).toContain("2026-12-18");
  });
});

describe("Ember confirmations", () => {
  it("never deletes without a confirm, and confirm deletes in its own undoable batch", async () => {
    const { ctx, db, lab } = setup();
    const res = await say(ctx, "delete my lab report", scripted([[{ name: "delete_task", input: { task: "lab report" } }]]));
    expect(res.saved).toEqual([]);
    expect(res.confirms).toHaveLength(1);
    expect(res.confirms[0]?.prompt).toBe("Delete the task Lab report?");
    expect(getTask(ctx, lab.id)?.deletedAt).toBeNull();
    // The model is told a card was shown, not that it was done.
    expect(db.select().from(pendingActions).all()).toHaveLength(1);

    const done = await confirmPending(ctx, res.confirms[0]!.id);
    expect(done).toMatchObject({ kind: "done", summary: "Task deleted: Lab report" });
    expect(getTask(ctx, lab.id)?.deletedAt).not.toBeNull();
    expect(db.select().from(pendingActions).all()).toHaveLength(0);

    // A second tap does nothing.
    expect(await confirmPending(ctx, res.confirms[0]!.id)).toEqual({ kind: "expired" });

    if (done.kind !== "done" || !done.batchId) throw new Error("no batch");
    expect(undoBatch(db, done.batchId, ctx.now).ok).toBe(true);
    expect(getTask(ctx, lab.id)?.deletedAt).toBeNull();
  });

  it("tells the model a confirm card was shown", async () => {
    const { ctx } = setup();
    const llm = scripted([[{ name: "delete_task", input: { task: "lab report" } }]]);
    await say(ctx, "delete my lab report", llm);
    const results = llm.requests[1]!.messages.at(-1)!.content as Anthropic.ToolResultBlockParam[];
    expect(JSON.parse(results[0]!.content as string)).toEqual({ confirm_shown: true, prompt: "Delete the task Lab report?" });
  });

  it("cancel leaves the data alone", async () => {
    const { ctx, db, lab } = setup();
    const res = await say(ctx, "delete my lab report", scripted([[{ name: "delete_task", input: { task: "lab report" } }]]));
    cancelPending(ctx, res.confirms[0]!.id);
    expect(db.select().from(pendingActions).all()).toHaveLength(0);
    expect(await confirmPending(ctx, res.confirms[0]!.id)).toEqual({ kind: "expired" });
    expect(getTask(ctx, lab.id)?.deletedAt).toBeNull();
  });

  it("a pending request expires after 10 minutes", async () => {
    const { db, ctx, lab } = setup();
    const res = await say(ctx, "delete my lab report", scripted([[{ name: "delete_task", input: { task: "lab report" } }]]));
    const later = ctxAt(db, LATER);
    expect(await confirmPending(later, res.confirms[0]!.id)).toEqual({ kind: "expired" });
    expect(getTask(later, lab.id)?.deletedAt).toBeNull();
  });

  it("asks before moving more than one task, then moves them all in one batch", async () => {
    const { ctx, db, lab, groceries, bank } = setup();
    const res = await say(ctx, "move everything left today to tomorrow", scripted([[{ name: "move_tasks", input: { all_open_today: true, date: "tomorrow" } }]]));
    expect(res.confirms[0]?.prompt).toBe("Move 3 tasks to tomorrow?");
    expect(tasksForDate(ctx, "2026-12-19")).toHaveLength(0);
    const done = await confirmPending(ctx, res.confirms[0]!.id);
    expect(done).toMatchObject({ kind: "done", summary: "3 tasks moved to tomorrow" });
    expect([lab, groceries, bank].map((t) => getTask(ctx, t.id)?.scheduledDate)).toEqual(["2026-12-19", "2026-12-19", "2026-12-19"]);
    if (done.kind === "done" && done.batchId) undoBatch(db, done.batchId, ctx.now);
    expect([lab, groceries, bank].map((t) => getTask(ctx, t.id)?.scheduledDate)).toEqual(["2026-12-18", "2026-12-18", "2026-12-18"]);
  });

  it("an unmatched delete asks a question instead of showing a card", async () => {
    const { ctx } = setup();
    const res = await say(ctx, "delete the dentist task", scripted([[{ name: "delete_task", input: { task: "dentist" } }]]));
    expect(res.confirms).toEqual([]);
    expect(res.questions).toEqual(["I could not find a task called dentist"]);
  });

  it("deleting a category moves its tasks, and undo puts the category and links back", async () => {
    const { ctx, db, lab } = setup();
    const res = await say(ctx, "delete academics and put its tasks in life", scripted([[{ name: "delete_category", input: { category: "academics", move_to: "life" } }]]));
    expect(res.confirms[0]?.prompt).toBe("Delete the category Academics?\nIts 1 task move to Life");
    const done = await confirmPending(ctx, res.confirms[0]!.id);
    expect(listCategories(ctx).map((c) => c.name)).not.toContain("Academics");
    expect(tasksForDate(ctx, ctx.today).find((t) => t.id === lab.id)?.categoryName).toBe("Life");
    if (done.kind === "done" && done.batchId) undoBatch(db, done.batchId, ctx.now);
    expect(listCategories(ctx).map((c) => c.name)).toContain("Academics");
    expect(tasksForDate(ctx, ctx.today).find((t) => t.id === lab.id)?.categoryName).toBe("Academics");
  });

  it("archiving a habit happens at once and can be undone", async () => {
    const { ctx, db, reading } = setup();
    const res = await say(ctx, "archive reading", scripted([[{ name: "archive_habit", input: { habit: "reading" } }]]));
    expect(res.confirms).toHaveLength(0);
    expect(getHabit(ctx, reading.id)?.status).toBe("archived");
    undoBatch(db, res.batchId!, ctx.now);
    expect(getHabit(ctx, reading.id)?.status).toBe("active");
  });

  it("deleting a logged workout and undoing it brings back every set", async () => {
    const { ctx, db } = setup();
    const r = createRoutine(ctx, { name: "Legs", days: [5] });
    logRoutine(ctx, { routineId: r.id, date: ctx.today });
    const before = listWorkouts(ctx, { date: ctx.today });
    expect(before).toHaveLength(1);
    const res = await say(ctx, "delete today's workout", scripted([[{ name: "delete_workout", input: { date: "today" } }]]));
    const done = await confirmPending(ctx, res.confirms[0]!.id);
    expect(listWorkouts(ctx, { date: ctx.today })).toHaveLength(0);
    if (done.kind === "done" && done.batchId) undoBatch(db, done.batchId, ctx.now);
    expect(getWorkout(ctx, before[0]!.id)?.title).toBe("Legs");
  });

  it("settings change at once, and undo restores them", async () => {
    const { ctx, db } = setup();
    const res = await say(ctx, "use pounds", scripted([[{ name: "update_settings", input: { weight_unit: "lb" } }]]));
    expect(res.confirms).toHaveLength(0);
    expect(getSettings(db).weightUnit).toBe("lb");
    undoBatch(db, res.batchId!, ctx.now);
    expect(getSettings(db).weightUnit).toBe("kg");
  });
});

describe("Ember tools do what the app does", () => {
  it("unchecks a habit, and undo checks it again", async () => {
    const { ctx, db, meditate } = setup();
    logHabit(ctx, { habitId: meditate.id }, "tap");
    const res = await say(ctx, "uncheck meditation", scripted([[{ name: "clear_habit_day", input: { habit: "meditation" } }]]));
    expect(res.saved).toEqual(["Meditation unchecked"]);
    expect(getHabit(ctx, meditate.id)?.streak.today.complete).toBe(false);
    undoBatch(db, res.batchId!, ctx.now);
    expect(getHabit(ctx, meditate.id)?.streak.today.complete).toBe(true);
  });

  it("creates, pauses and resumes a habit, all undoable", async () => {
    const { ctx, db } = setup();
    const res = await say(
      ctx,
      "add a habit to stretch daily and pause meditation",
      scripted([
        [
          { name: "create_habit", input: { name: "Stretch", group: "Physical" } },
          { name: "pause_habit", input: { habit: "meditation" } },
        ],
      ]),
    );
    expect(res.saved).toEqual(["Habit added: Stretch", "Meditation paused"]);
    expect(listHabits(ctx).map((h) => h.name)).toContain("Stretch");
    undoBatch(db, res.batchId!, ctx.now);
    expect(listHabits(ctx).map((h) => h.name)).not.toContain("Stretch");
    expect(listHabits(ctx).find((h) => h.name === "Meditation")?.pauses).toHaveLength(0);
  });

  it("puts a new habit in the user's group by name, and asks rather than invent a group", async () => {
    const { ctx } = setup();
    const ok = await say(ctx, "add a cold shower habit", scripted([[{ name: "create_habit", input: { name: "Cold shower", group: "physical", note: "Two minutes" } }]]));
    expect(ok.saved).toEqual(["Habit added: Cold shower"]);
    const h = listHabits(ctx).find((x) => x.name === "Cold shower");
    expect([h?.group?.name, h?.note]).toEqual(["Physical", "Two minutes"]);

    const asked = await say(ctx, "add a dance habit", scripted([[{ name: "create_habit", input: { name: "Dance", group: "Fitness" } }]]));
    expect(asked.saved).toEqual([]);
    expect(asked.questions[0]).toBe("Which group should it go in: Physical, Spiritual, Entrepreneurship or Academic?");
    expect(listHabits(ctx).map((x) => x.name)).not.toContain("Dance");
  });

  it("asks for a target when a measured habit has none", async () => {
    const { ctx } = setup();
    const res = await say(ctx, "add a measured pushups habit", scripted([[{ name: "create_habit", input: { name: "Pushups", group: "Physical", kind: "measured" } }]]));
    expect(res.saved).toEqual([]);
    expect(res.questions[0]).toContain("target and unit");
  });

  it("creates a goal with a milestone and marks the milestone achieved", async () => {
    const { ctx, db } = setup();
    const res = await say(
      ctx,
      "new goal run a half marathon with a first milestone run 10k",
      scripted([[{ name: "create_goal", input: { title: "Run a half marathon", area: "Physical", first_milestone: "Run 10k" } }], [{ name: "set_milestone_achieved", input: { milestone: "run 10k", achieved: true } }]]),
    );
    expect(res.saved).toEqual(["Goal added: Run a half marathon", "Milestone achieved: Run 10k"]);
    undoBatch(db, res.batchId!, ctx.now);
    expect(res.batchId).not.toBeNull();
  });

  it("deleting a milestone keeps its tasks and undo relinks them", async () => {
    const { ctx, db } = setup();
    const g = createGoal(ctx, { title: "Ship app", area: "Entrepreneurship" });
    const m = createMilestone(ctx, { goalId: g.id, title: "Beta launch" });
    const t = createTask(ctx, { title: "Write release notes", milestoneId: m.id });
    const res = await say(ctx, "delete the beta launch milestone", scripted([[{ name: "delete_milestone", input: { milestone: "beta launch" } }]]));
    const done = await confirmPending(ctx, res.confirms[0]!.id);
    expect(getGoal(ctx, g.id)?.milestones).toHaveLength(0);
    expect(getTask(ctx, t.id)?.milestoneId).toBeNull();
    if (done.kind === "done" && done.batchId) undoBatch(db, done.batchId, ctx.now);
    expect(getGoal(ctx, g.id)?.milestones.map((x) => x.title)).toEqual(["Beta launch"]);
    expect(getTask(ctx, t.id)?.milestoneId).toBe(m.id);
  });

  it("renames and reorders categories", async () => {
    const { ctx } = setup();
    const res = await say(
      ctx,
      "rename life to personal and move it up",
      scripted([[{ name: "rename_category", input: { category: "life", name: "Personal" } }], [{ name: "reorder_category", input: { category: "personal", direction: "up" } }]]),
    );
    expect(res.saved).toEqual(["Life renamed to Personal", "Personal moved up"]);
    expect(listCategories(ctx).map((c) => c.name)).toEqual(["Entrepreneurship / Career", "Personal", "Academics"]);
  });

  it("reopens a done task", async () => {
    const { ctx, groceries } = setup();
    await say(ctx, "done with groceries", scripted([[{ name: "complete_task", input: { task: "groceries" } }]]));
    const res = await say(ctx, "actually reopen groceries", scripted([[{ name: "complete_task", input: { task: "groceries", done: false } }]]));
    expect(res.saved).toEqual(["Task reopened: Buy groceries"]);
    expect(getTask(ctx, groceries.id)?.completedAt).toBeNull();
  });

  it("creates and edits saved workouts", async () => {
    const { ctx } = setup();
    const res = await say(
      ctx,
      "add a push day on monday and thursday",
      scripted([[{ name: "create_saved_workout", input: { name: "Push day", days: ["monday", "thursday"] } }], [{ name: "update_saved_workout", input: { workout: "push day", days: ["tuesday"] } }]]),
    );
    expect(res.saved).toEqual(["Saved workout added: Push day, Mon and Thu", "Saved workout updated: Push day"]);
    expect(listRoutines(ctx)[0]?.days).toEqual([2]);
  });

  it("writes journal entries as private and offers no way to read them back", async () => {
    const { ctx } = setup();
    const res = await say(ctx, "write in my journal that today was good", scripted([[{ name: "add_journal_entry", input: { text: "Today was good" } }]]));
    expect(res.saved).toEqual(["Saved as a private journal entry"]);
    const read = await say(ctx, "what did I journal", scripted([[{ name: "read_shared_journal", input: {} }]]));
    expect(read.saved).toEqual([]);
  });
});
