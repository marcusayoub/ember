import type Anthropic from "@anthropic-ai/sdk";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { runUtterance } from "@/agent/runner";
import type { LlmClient } from "@/integrations/claude";
import { undoBatch } from "@/server/actions/service";
import { workouts, workoutSets } from "@/server/db/schema";
import {
  createRoutine,
  deleteRoutine,
  listRoutines,
  loggedRoutineIds,
  logRoutine,
  routinesForDate,
  trainingConsistency,
  updateRoutine,
} from "@/server/services/routines";
import { consistencyFor, createHabit } from "@/server/services/habits";
import { trackingStart } from "@/server/services/tracking";
import { createExercise, createWorkout, getWorkout, updateWorkout } from "@/server/services/workouts";
import { ctxAt, testDb } from "./helpers";

// Monday 21 Dec 2026, midday in London.
const MONDAY = "2026-12-21T12:00:00Z";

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

const toolUse = (input: Record<string, unknown>) => ({ type: "tool_use", id: "t1", name: "log_saved_workout", input }) as Anthropic.ContentBlock;

function setup() {
  const db = testDb();
  const ctx = ctxAt(db, MONDAY);
  const back = createRoutine(ctx, { name: "Back + Biceps", details: "+ Rear Delts / Rotator Cuff\nSauna", days: [1] });
  const kb = createRoutine(ctx, { name: "Kettlebells", details: "Rogan routine + Basketball", days: [4, 2, 2] });
  return { db, ctx, back, kb };
}

describe("saved workouts", () => {
  it("keeps name, details and usual days, sorted and without repeats", () => {
    const { ctx, kb } = setup();
    expect(kb.days).toEqual([2, 4]);
    expect(listRoutines(ctx).map((r) => r.name)).toEqual(["Back + Biceps", "Kettlebells"]);
    expect(() => createRoutine(ctx, { name: "  ", days: [] })).toThrow();
    expect(() => createRoutine(ctx, { name: "Legs", days: [8] })).toThrow();
  });

  it("finds the ones planned for a date by weekday in the user's time zone", () => {
    const { ctx } = setup();
    expect(routinesForDate(ctx, "2026-12-21").map((r) => r.name)).toEqual(["Back + Biceps"]);
    expect(routinesForDate(ctx, "2026-12-24").map((r) => r.name)).toEqual(["Kettlebells"]);
    expect(routinesForDate(ctx, "2026-12-26")).toEqual([]);
  });

  it("logs one for a day with no sets, once, and never in the future", () => {
    const { db, ctx, back } = setup();
    const first = logRoutine(ctx, { routineId: back.id, date: ctx.today });
    expect(first.created).toBe(true);
    expect(first.workout).toMatchObject({ date: "2026-12-21", routineId: back.id, title: "Back + Biceps" });
    expect(db.select().from(workoutSets).all()).toHaveLength(0);
    // A double tap returns the same workout.
    const again = logRoutine(ctx, { routineId: back.id, date: ctx.today });
    expect(again.created).toBe(false);
    expect(again.workout.id).toBe(first.workout.id);
    expect(db.select().from(workouts).all()).toHaveLength(1);
    expect([...loggedRoutineIds(ctx, ctx.today)]).toEqual([back.id]);
    expect(() => logRoutine(ctx, { routineId: back.id, date: "2026-12-22" })).toThrow();
  });

  it("keeps history as it was when a saved workout is renamed or deleted", () => {
    const { db, ctx, back } = setup();
    const { workout } = logRoutine(ctx, { routineId: back.id, date: ctx.today });
    updateRoutine(ctx, back.id, { name: "Pull day", details: "", days: [1] });
    expect(getWorkout(ctx, workout.id)?.title).toBe("Back + Biceps");
    deleteRoutine(ctx, back.id);
    const row = db.select().from(workouts).where(eq(workouts.id, workout.id)).get();
    expect(row).toMatchObject({ title: "Back + Biceps", routineId: null, date: "2026-12-21" });
  });

  it("saves a workout with a saved workout and no exercises, and sets stay optional when editing", () => {
    const { ctx, kb } = setup();
    const w = createWorkout(ctx, { date: ctx.today, routineId: kb.id, exercises: [] });
    expect(getWorkout(ctx, w.id)).toMatchObject({ title: "Kettlebells", routineId: kb.id, exercises: [] });
    const swing = createExercise(ctx, { name: "Kettlebell swing", muscleGroup: "Legs" });
    updateWorkout(ctx, w.id, { date: ctx.today, routineId: kb.id, exercises: [{ exerciseId: swing.id, sets: [{ reps: 10, weightKg: 16 }] }] });
    expect(getWorkout(ctx, w.id)?.exercises).toHaveLength(1);
    expect(getWorkout(ctx, w.id)?.title).toBe("Kettlebells");
  });

  it("fills today on the week view when a saved workout is logged with no sets, planned from the day it was saved", () => {
    const { ctx, back } = setup();
    const before = trainingConsistency(ctx);
    expect(before).toMatchObject({ start: "2026-12-21", plannedSoFar: 0 });
    expect(before.thisWeek.days.map((d) => d.state)).toEqual(["due", "planned", "rest", "planned", "rest", "rest", "rest"]);
    logRoutine(ctx, { routineId: back.id, date: ctx.today });
    const after = trainingConsistency(ctx);
    expect(after.thisWeek.days[0]).toMatchObject({ date: "2026-12-21", plan: ["Back + Biceps"], state: "done", today: true });
    expect(after.thisWeek).toMatchObject({ planned: 3, trained: 1, done: 1 });
    expect(after).toMatchObject({ plannedDone: 1, plannedSoFar: 1 });
  });
});

describe("start date for consistency", () => {
  it("is the first day a habit, workout or saved workout exists, and both views start there", () => {
    const { db, ctx, kb } = setup();
    expect(trackingStart(ctx)).toBe("2026-12-21");
    const later = ctxAt(db, "2026-12-30T12:00:00Z");
    createWorkout(later, { date: "2026-12-19", routineId: kb.id, exercises: [] });
    expect(trackingStart(later)).toBe("2026-12-19");
    createHabit(ctxAt(db, "2026-12-18T12:00:00Z"), { name: "Read", schedule: { kind: "yes_no", frequency: "daily" } });
    const now = ctxAt(db, "2026-12-30T12:00:00Z");
    expect(trackingStart(now)).toBe("2026-12-18");
    expect(trainingConsistency(now).start).toBe("2026-12-18");
    const habitsView = consistencyFor(now, 90);
    expect(habitsView.start).toBe("2026-12-18");
    expect(habitsView.days[0]?.date).toBe("2026-12-18");
  });
});

describe("agent log_saved_workout", () => {
  it("logs the workout planned for today when no name is given, and undo removes it", async () => {
    const { db, ctx } = setup();
    const res = await runUtterance(ctx, "did my workout today", "voice", scripted([[toolUse({})]]));
    expect(res.saved).toEqual(["Workout logged: Back + Biceps"]);
    expect(db.select().from(workouts).all()).toHaveLength(1);
    undoBatch(db, res.batchId as number, new Date(MONDAY));
    expect(db.select().from(workouts).all()).toHaveLength(0);
  });

  it("matches a spoken name, and says which day when it is not today", async () => {
    const { ctx } = setup();
    const res = await runUtterance(ctx, "I did kettlebells yesterday", "voice", scripted([[toolUse({ routine: "kettlebell", date: "yesterday" })]]));
    expect(res.saved).toEqual(["Workout logged for 20 Dec 2026: Kettlebells"]);
  });

  it("asks instead of guessing when nothing is planned or the name is unknown", async () => {
    const { ctx } = setup();
    const sunday = ctxAt(ctx.db, "2026-12-20T12:00:00Z");
    const rest = await runUtterance(sunday, "did my workout", "voice", scripted([[toolUse({})]]));
    expect(rest.saved).toEqual([]);
    expect(rest.questions[0]).toMatch(/Nothing is saved for Sunday/);
    const unknown = await runUtterance(ctx, "did swimming", "voice", scripted([[toolUse({ routine: "swimming" })]]));
    expect(unknown.questions[0]).toMatch(/could not find a saved workout called swimming/);
  });

  it("does not log the same saved workout twice for a day", async () => {
    const { db, ctx, back } = setup();
    logRoutine(ctx, { routineId: back.id, date: ctx.today });
    const res = await runUtterance(ctx, "did back and biceps", "voice", scripted([[toolUse({ routine: "back and biceps" })]]));
    expect(res.saved).toEqual(["Back + Biceps was already logged for that day"]);
    expect(db.select().from(workouts).all()).toHaveLength(1);
  });
});
