import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import "@/agent/toolset";
import { confirmPending, runUtterance } from "@/agent/runner";
import { agentTools, type ToolOutcome } from "@/agent/tools";
import { isAppHref } from "@/domain/replyBlocks";
import type { LlmClient } from "@/integrations/claude";
import { directWriter } from "@/server/actions/writer";
import { checkins } from "@/server/db/schema";
import { listHabits } from "@/server/services/habits";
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

describe("action cards", () => {
  it("every saving tool returns a card that knows its kind and where Edit goes", async () => {
    const { ctx } = await freshWorld();
    ctx.db.insert(checkins).values({ kind: "night", date: ctx.today, content: { source: "template", lines: ["Good night"], avoidanceTaskIds: [] } }).run();
    const calls: Array<[string, Record<string, unknown>]> = [
      ["log_habit", { habit: "Reading", amount: 5 }],
      ["clear_habit_day", { habit: "Morning prayer" }],
      ["create_habit", { name: "Card test habit" }],
      ["update_habit", { habit: "Card test habit", note: "A note" }],
      ["pause_habit", { habit: "Card test habit" }],
      ["resume_habit", { habit: "Card test habit" }],
      ["archive_habit", { habit: "Card test habit" }],
      ["create_task", { title: "Card test task", date: "tomorrow", category: "Life" }],
      ["complete_task", { task: "Buy groceries" }],
      ["complete_task", { task: "Buy groceries", done: false }],
      ["reschedule_task", { task: "Card test task", date: "today" }],
      ["update_task", { task: "Card test task", title: "Card test task renamed" }],
      ["move_tasks", { tasks: ["Card test task renamed"], date: "tomorrow" }],
      ["move_tasks", { tasks: ["Buy groceries", "Card test task renamed"], date: "tomorrow" }],
      ["delete_task", { task: "Card test task renamed" }],
      ["create_category", { name: "Card category" }],
      ["rename_category", { category: "Card category", name: "Card category two" }],
      ["reorder_category", { category: "Card category two", direction: "up" }],
      ["delete_category", { category: "Card category two" }],
      ["create_goal", { title: "Card test goal", area: "Physical" }],
      ["update_goal", { goal: "Card test goal", why: "Because" }],
      ["create_milestone", { goal: "Card test goal", title: "Card milestone" }],
      ["update_milestone", { milestone: "Card milestone", measure: "Done when done" }],
      ["set_milestone_achieved", { milestone: "Card milestone", achieved: true }],
      ["delete_milestone", { milestone: "Card milestone" }],
      ["save_learning", { type: "note", title: "Card test note", body: "Body" }],
      ["rate_library_item", { item: "Card test note", rating: "useful" }],
      ["update_library_item", { item: "Card test note", comment: "Why" }],
      ["delete_library_item", { item: "Card test note" }],
      ["create_exercise", { name: "Card curl", muscle_group: "Arms" }],
      ["log_workout", { exercises: [{ name: "Bench press", sets: [{ reps: 5, weight: 80 }] }] }],
      ["create_saved_workout", { name: "Card routine", days: ["monday"] }],
      ["update_saved_workout", { workout: "Card routine", details: "Easy" }],
      ["plan_workout", { workout: "Card routine", details: "Bench press 3 x 5 at 75 kg" }],
      ["plan_workout", { details: "Easy walk, 30 minutes" }],
      ["log_saved_workout", { routine: "Card routine" }],
      ["delete_saved_workout", { workout: "Card routine" }],
      ["edit_logged_workout", { date: "yesterday", exercise: "Bench press", sets: [{ reps: 5 }, { reps: 5 }, { reps: 5 }] }],
      ["create_habit_group", { name: "Card group" }],
      ["rename_habit_group", { group: "Card group", name: "Card group two" }],
      ["move_habit_group", { group: "Card group two", direction: "up" }],
      ["delete_habit_group", { group: "Card group two" }],
      ["reorder_task", { task: "Northwind", position: "last" }],
      ["restore_task", { task: "Card test task renamed" }],
      ["handle_put_off_task", { task: "File expense receipts", choice: "tomorrow_block", time: "09:00" }],
      ["finish_checkin", {}],
      ["suggest_habit_change", { habit: "Run", note: "After coffee" }],
      ["remember", { text: "Trains before work", topic: "routine" }],
      ["suggest_memory", { text: "Reads before bed", topic: "routine" }],
      ["update_memory", { memory: "Trains before work", text: "Trains before work, around 6:30" }],
      ["forget", { memory: "Trains before work" }],
      ["draft_plan", { title: "Plan", steps: [{ tool: "create_task", input: { title: "Draft card task" }, label: "Add Draft card task" }] }],
      ["delete_workout", { date: "yesterday" }],
      ["add_journal_entry", { text: "PRIVATE_CARD_WORDS about my day" }],
      ["propose_time_block", { title: "Focus", minutes: 30, date: "tomorrow" }],
      ["sync_whoop", {}],
      ["set_list_format", { format: "big 3" }],
      ["place_task", { task: "Northwind", section: "big 3" }],
      ["set_format_extras", { to_be: true, hardest_first: true }],
      ["set_to_be", { words: "Calm" }],
      ["set_hardest_task", { task: "Northwind" }],
      ["update_settings", { weight_unit: "kg" }],
    ];
    const tools = agentTools();
    const covered = new Set<string>();
    for (const [name, input] of calls) {
      const tool = tools.find((t) => t.name === name)!;
      const out = (await tool.run(tool.schema.parse(input), { ctx, writer: directWriter(ctx.db) })) as ToolOutcome;
      expect(out.question, `${name} asked: ${out.question}`).toBeUndefined();
      expect(out.summary, name).toBeTruthy();
      const card = out.card!;
      expect(card, name).toBeDefined();
      expect(card.kind, name).not.toBe("saved");
      expect(card.title, name).toBeTruthy();
      if (card.removed) expect(card.href, name).toBeUndefined();
      if (card.href) expect(isAppHref(card.href), `${name} ${card.href}`).toBe(true);
      expect(JSON.stringify(card), name).not.toContain("PRIVATE_CARD_WORDS");
      covered.add(name);
    }
    // A new saving tool must be added here, with its card.
    expect([...covered].sort()).toEqual(tools.filter((t) => t.writes).map((t) => t.name).sort());
  });

  it("shows two cards for check off meditation and add call mom tomorrow, each with its own Edit", async () => {
    const { ctx } = await freshWorld();
    const r = await runUtterance(
      ctx,
      "check off morning prayer and add call mom tomorrow",
      "text",
      scripted([[use("clear_habit_day", { habit: "Morning prayer" }, "c")], [use("log_habit", { habit: "Morning prayer" }, "a"), use("create_task", { title: "call mom", date: "tomorrow" }, "b")]]),
    );
    const prayer = listHabits(ctx).find((h) => h.name === "Morning prayer")!;
    expect(r.cards).toHaveLength(r.saved.length);
    expect(r.cards.at(-2)).toEqual({ kind: "habit", action: "Checked off", title: "Morning prayer", detail: "Today", href: `/habits/${prayer.id}` });
    expect(r.cards.at(-1)).toMatchObject({ kind: "task", action: "New task", title: "call mom", detail: "Tomorrow" });
    expect(r.cards.at(-1)!.href).toMatch(/^\/tasks\/\d+$/);
  });

  it("gives a confirmed delete a card with no Edit", async () => {
    const { ctx } = await freshWorld();
    const r = await runUtterance(ctx, "delete buy groceries", "text", scripted([[use("delete_task", { task: "Buy groceries" })]]));
    const done = await confirmPending(ctx, r.confirms[0]!.id);
    expect(done.kind).toBe("done");
    if (done.kind === "done") expect(done.card).toEqual({ kind: "task", action: "Task deleted", title: "Buy groceries", removed: true });
  });

  it("keeps a journal entry's words off its card", async () => {
    const { ctx } = await freshWorld();
    const r = await runUtterance(ctx, "journal PRIVATE_BYPASS_WORDS today was long", "text", null);
    expect(r.cards).toHaveLength(1);
    expect(JSON.stringify(r.cards)).not.toContain("PRIVATE_BYPASS_WORDS");
    expect(r.cards[0]).toMatchObject({ kind: "journal", href: "/journal" });
  });
});
