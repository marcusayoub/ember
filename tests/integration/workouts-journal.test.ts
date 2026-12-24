import { describe, expect, it } from "vitest";
import { runUtterance } from "@/agent/runner";
import { agentTools } from "@/agent/tools";
import "@/agent/toolset";
import type { LlmClient, LlmRequest } from "@/integrations/claude";
import { fakeClaude } from "@/integrations/fakeClaude";
import { undoBatch } from "@/server/actions/service";
import { directWriter } from "@/server/actions/writer";
import { ensureExerciseCatalog } from "@/server/services/exerciseCatalog";
import { createJournalEntry, listJournal, setJournalShared } from "@/server/services/journal";
import { updateSettings } from "@/server/settings";
import { createExercise, createWorkout, getWorkout, lastSessionFor, listExercises, listWorkouts, trainingCharts, updateWorkout } from "@/server/services/workouts";
import { ctxAt, testDb } from "./helpers";

const NOW = "2026-12-18T12:00:00Z";

function setup() {
  const db = testDb();
  ensureExerciseCatalog(db);
  return { db, ctx: ctxAt(db, NOW) };
}

const byName = (ctx: ReturnType<typeof setup>["ctx"], name: string) => listExercises(ctx).find((e) => e.name === name)!;

describe("workouts", () => {
  it("seeds about 40 exercises, each with one muscle group, and lets the user add their own", () => {
    const { ctx } = setup();
    const list = listExercises(ctx);
    expect(list.length).toBeGreaterThanOrEqual(38);
    const mine = createExercise(ctx, { name: "Landmine press", muscleGroup: "Shoulders" });
    expect(mine.isCustom).toBe(true);
    // The same name returns the same exercise.
    expect(createExercise(ctx, { name: "landmine press", muscleGroup: "Shoulders" }).id).toBe(mine.id);
  });

  it("stores every set in order and shows the last session while logging", () => {
    const { ctx } = setup();
    const bench = byName(ctx, "Bench press");
    createWorkout(ctx, {
      date: "2026-12-15",
      exercises: [{ exerciseId: bench.id, sets: [{ reps: 8, weightKg: 40, isWarmup: true }, { reps: 5, weightKg: 80 }, { reps: 5, weightKg: 80 }] }],
    });
    const last = lastSessionFor(ctx, bench.id, ctx.today);
    expect(last?.date).toBe("2026-12-15");
    expect(last?.sets.map((s) => s.reps)).toEqual([8, 5, 5]);
    expect(last?.sets[0]?.isWarmup).toBe(true);
  });

  it("replaces a workout on edit in one transaction", () => {
    const { ctx } = setup();
    const squat = byName(ctx, "Back squat");
    const w = createWorkout(ctx, { date: ctx.today, exercises: [{ exerciseId: squat.id, sets: [{ reps: 5, weightKg: 100 }] }] });
    updateWorkout(ctx, w.id, { date: ctx.today, notes: "Felt strong", exercises: [{ exerciseId: squat.id, sets: [{ reps: 3, weightKg: 110 }, { reps: 3, weightKg: 110 }] }] });
    const got = getWorkout(ctx, w.id)!;
    expect(got.notes).toBe("Felt strong");
    expect(got.exercises[0]?.sets).toHaveLength(2);
    expect(() => updateWorkout(ctx, w.id, { date: ctx.today, exercises: [{ exerciseId: 99999, sets: [{ reps: 1, weightKg: 1 }] }] })).toThrow();
    // The failed edit left the workout as it was.
    expect(getWorkout(ctx, w.id)!.exercises[0]?.sets).toHaveLength(2);
  });

  it("builds the strength line and radar from working sets only", () => {
    const { ctx } = setup();
    const bench = byName(ctx, "Bench press");
    createWorkout(ctx, { date: "2026-12-10", exercises: [{ exerciseId: bench.id, sets: [{ reps: 10, weightKg: 60, isWarmup: true }, { reps: 5, weightKg: 90 }] }] });
    createWorkout(ctx, { date: "2026-12-17", exercises: [{ exerciseId: bench.id, sets: [{ reps: 1, weightKg: 100 }] }] });
    const charts = trainingCharts(ctx, { exerciseId: bench.id, range: "3m" });
    expect(charts.strength?.points.map((p) => p.value)).toEqual([105, 100]);
    expect(charts.radar.current.Chest).toBe(2);
  });

  it("the agent logs a workout in the user's unit, stores kilograms, and undo removes it", async () => {
    const { db } = setup();
    updateSettings(db, { weightUnit: "lb" });
    const ctx = ctxAt(db, NOW);
    const res = await runUtterance(ctx, "I benched 185 for 3 sets of 5", "text", fakeClaude());
    expect(res.saved).toHaveLength(1);
    const [w] = listWorkouts(ctx);
    expect(w?.exercises[0]?.exercise.name).toBe("Bench press");
    expect(w?.exercises[0]?.sets).toHaveLength(3);
    expect(w?.exercises[0]?.sets[0]?.weightKg).toBeCloseTo(83.91, 1);
    undoBatch(db, res.batchId!, new Date(NOW));
    expect(listWorkouts(ctx)).toHaveLength(0);
  });

  it("the agent asks for a missing weight instead of inventing one", async () => {
    const { ctx } = setup();
    const llm: LlmClient = {
      kind: "fake",
      async create(req) {
        const last = req.messages.at(-1);
        const done = Array.isArray(last?.content);
        return {
          id: "m",
          type: "message",
          role: "assistant",
          model: "fake",
          stop_reason: done ? "end_turn" : "tool_use",
          stop_sequence: null,
          usage: { input_tokens: 0, output_tokens: 0 },
          content: done ? [{ type: "text", text: "ok", citations: null }] : [{ type: "tool_use", id: "t", name: "log_workout", input: { exercises: [{ name: "deadlift", sets: [{ reps: 5 }] }] } }],
        } as never;
      },
    };
    const res = await runUtterance(ctx, "deadlifts for 5", "text", llm);
    expect(res.questions[0]).toMatch(/What weight/);
    expect(listWorkouts(ctx)).toHaveLength(0);
  });
});

describe("journal", () => {
  it("creates every entry private and searches only the user's own entries", () => {
    const { ctx } = setup();
    const e = createJournalEntry(ctx, { text: "Long walk by the river" });
    expect(e.sharedWithAgent).toBe(false);
    expect(listJournal(ctx, "river")).toHaveLength(1);
    expect(listJournal(ctx, "mountain")).toHaveLength(0);
  });

  it("acceptance: private text appears in no agent read tool result and no model request", async () => {
    const { ctx } = setup();
    const SECRET = "PRIVATE_ENTRY_TEXT_5531";
    createJournalEntry(ctx, { text: `${SECRET} about a hard day` });
    const shared = createJournalEntry(ctx, { text: "Shared entry about a good run" });
    setJournalShared(ctx, shared.id, true);

    const readTools = agentTools().filter((t) => !t.writes);
    expect(readTools.map((t) => t.name)).toEqual(expect.arrayContaining(["get_today", "get_goals", "get_workouts", "search_library", "read_shared_journal"]));
    const samples: Record<string, unknown[]> = {
      search_library: [{ query: "hard day" }],
      open_skill: [{ name: "habit_coaching" }],
      explain_format: [{ format: "four boxes" }],
      get_stats: [{ topic: "habits" }, { topic: "tasks" }, { topic: "training" }, { topic: "health" }],
    };
    const outputs: string[] = [];
    for (const tool of readTools) {
      for (const sample of samples[tool.name] ?? [{}]) {
        const input = tool.schema.parse(sample);
        outputs.push(JSON.stringify(tool.run(input, { ctx, writer: directWriter(ctx.db) })));
      }
    }
    const all = outputs.join("\n");
    expect(all).toContain("Shared entry about a good run");
    expect(all).not.toContain(SECRET);

    const requests: LlmRequest[] = [];
    const inner = fakeClaude();
    const llm: LlmClient = { kind: "fake", create: (r) => (requests.push(structuredClone(r)), inner.create(r)) };
    for (const q of ["how do I feel in my journal", "what is on today", "what did I save about a hard day"]) await runUtterance(ctx, q, "text", llm);
    expect(JSON.stringify(requests)).not.toContain(SECRET);
  });
});
