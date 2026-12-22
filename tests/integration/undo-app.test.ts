import { getTableName } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { recordChange, undoBatch } from "@/server/actions/service";
import { TABLES } from "@/server/actions/writer";
import { actionBatches } from "@/server/db/schema";
import { getSettings, updateSettings } from "@/server/settings";
import { dismissProposal } from "@/server/services/calendar";
import { ensureExerciseCatalog } from "@/server/services/exerciseCatalog";
import { createHabit, getHabit, logHabit, setHabitDayAmount } from "@/server/services/habits";
import { createJournalEntry, deleteJournalEntry, getJournalEntry, updateJournalText } from "@/server/services/journal";
import { createLibraryItem, deleteLibraryItem, getLibraryItem, updateLibraryItem } from "@/server/services/library";
import { createProposal, pendingProposals } from "@/server/services/proposals";
import { createRoutine, loggedRoutineIds, logRoutine, todaysRoutineWorkouts } from "@/server/services/routines";
import { createCategory, deleteCategory, listCategories } from "@/server/services/taskCategories";
import { createTask, getTask } from "@/server/services/tasks";
import { createWorkout, deleteWorkout, getWorkout, listExercises, updateWorkout } from "@/server/services/workouts";
import { ctxAt, testDb } from "./helpers";

const NOW = "2026-12-21T09:00:00Z";
const setup = () => {
  const db = testDb();
  ensureExerciseCatalog(db);
  return { db, ctx: ctxAt(db, NOW) };
};
type Setup = ReturnType<typeof setup>;

/** Records one change the way a server action does, then returns a function that undoes it. */
function change({ db, ctx }: Setup, fn: Parameters<typeof recordChange>[2]) {
  const { batchId, message } = recordChange(db, ctx, fn);
  return { batchId, message, undo: () => undoBatch(db, batchId!, ctx.now) };
}

describe("undo for the user's own changes", () => {
  it("records a change as one batch from the app, named by its line, and undoes all of it", () => {
    const s = setup();
    const c = change(s, (ctx, w) => {
      createTask(ctx, { title: "Gym" }, w);
      createTask(ctx, { title: "Groceries" }, w);
      return "Added two tasks";
    });
    const batch = s.db.select().from(actionBatches).all().find((b) => b.id === c.batchId)!;
    expect(batch.source).toBe("app");
    expect(batch.summary).toEqual(["Added two tasks"]);
    expect(c.undo()).toMatchObject({ ok: true, reversed: 2 });
    expect(getTask(s.ctx, 1)).toBeNull();
  });

  it("names every table it can undo by its real name, so links between rows are found", () => {
    for (const [name, table] of Object.entries(TABLES)) expect(getTableName(table)).toBe(name);
  });

  it("keeps a new habit and its schedule once it has been logged, and says so", () => {
    const s = setup();
    const add = change(s, (ctx, w) => createHabit(ctx, { name: "Sauna", schedule: { kind: "yes_no", frequency: "daily" } }, w).name);
    const sauna = getHabit(s.ctx, 1)!;
    logHabit(s.ctx, { habitId: sauna.id }, "tap");
    const res = add.undo();
    expect(res.reversed).toBe(0);
    expect(res.skipped.map((x) => x.table).sort()).toEqual(["habit_versions", "habits"]);
    expect(getHabit(s.ctx, sauna.id)!.version.kind).toBe("yes_no");
  });

  it("removes a new habit and its schedule together when nothing uses it yet", () => {
    const s = setup();
    const add = change(s, (ctx, w) => createHabit(ctx, { name: "Sauna", schedule: { kind: "yes_no", frequency: "daily" } }, w).name);
    expect(add.undo()).toMatchObject({ ok: true, skipped: [] });
    expect(getHabit(s.ctx, 1)).toBeNull();
  });

  it("leaves no batch when nothing was written, and none when the change fails", () => {
    const s = setup();
    expect(change(s, () => "Nothing").batchId).toBeNull();
    expect(() =>
      change(s, (ctx, w) => {
        createTask(ctx, { title: "Half done" }, w);
        throw new Error("boom");
      }),
    ).toThrow("boom");
    expect(s.db.select().from(actionBatches).all()).toHaveLength(0);
    expect(getTask(s.ctx, 1)).toBeNull();
  });

  it("logs a saved workout, unlogs it with its sets, and Undo brings each step back", () => {
    const s = setup();
    const push = createRoutine(s.ctx, { name: "Push", days: [1] });
    const logged = change(s, (ctx, w) => logRoutine(ctx, { routineId: push.id, date: ctx.today }, w).routine.name);
    expect(loggedRoutineIds(s.ctx, s.ctx.today).has(push.id)).toBe(true);
    // Sets added to it later go with it when it is unlogged, and come back on Undo.
    const bench = listExercises(s.ctx).find((e) => e.name === "Bench press")!;
    const workout = todaysRoutineWorkouts(s.ctx, push.id)[0]!;
    updateWorkout(s.ctx, workout.id, { date: s.ctx.today, routineId: push.id, exercises: [{ exerciseId: bench.id, sets: [{ reps: 5, weightKg: 80 }] }] });
    const unlogged = change(s, (ctx, w) => {
      for (const x of todaysRoutineWorkouts(ctx, push.id)) deleteWorkout(ctx, x.id, w);
      return "Removed Push from today";
    });
    expect(loggedRoutineIds(s.ctx, s.ctx.today).has(push.id)).toBe(false);
    unlogged.undo();
    expect(getWorkout(s.ctx, workout.id)!.exercises[0]!.sets).toEqual([{ reps: 5, weightKg: 80, isWarmup: false }]);
    // Undoing the log itself is refused while the workout has changed since; the edit is never lost.
    expect(logged.undo().skipped).toHaveLength(1);
    expect(getWorkout(s.ctx, workout.id)).not.toBeNull();
  });

  it("undoes a one tap log straight away", () => {
    const s = setup();
    const legs = createRoutine(s.ctx, { name: "Legs", days: [1] });
    const logged = change(s, (ctx, w) => logRoutine(ctx, { routineId: legs.id, date: ctx.today }, w).routine.name);
    expect(logged.message).toBe("Legs");
    logged.undo();
    expect(loggedRoutineIds(s.ctx, s.ctx.today).has(legs.id)).toBe(false);
  });

  it("puts a workout's old sets back after an edit", () => {
    const s = setup();
    const squat = listExercises(s.ctx).find((e) => e.name === "Back squat")!;
    const w0 = createWorkout(s.ctx, { date: s.ctx.today, exercises: [{ exerciseId: squat.id, sets: [{ reps: 5, weightKg: 100 }] }] });
    const edit = change(s, (ctx, w) => {
      updateWorkout(ctx, w0.id, { date: ctx.today, notes: "Heavy", exercises: [{ exerciseId: squat.id, sets: [{ reps: 3, weightKg: 120 }, { reps: 3, weightKg: 120 }] }] }, w);
      return "Saved";
    });
    edit.undo();
    const back = getWorkout(s.ctx, w0.id)!;
    expect(back.notes).toBe("");
    expect(back.exercises[0]!.sets).toEqual([{ reps: 5, weightKg: 100, isWarmup: false }]);
  });

  it("puts a past habit day back after it was edited", () => {
    const s = setup();
    const water = createHabit(s.ctx, { name: "Water", schedule: { kind: "measured", target: 3, unit: "L", frequency: "daily" } });
    logHabit(s.ctx, { habitId: water.id, amount: 1 }, "tap");
    logHabit(s.ctx, { habitId: water.id, amount: 1 }, "tap");
    const amount = () => getHabit(s.ctx, water.id)!.streak.today.amount;
    expect(amount()).toBe(2);
    const edit = change(s, (ctx, w) => {
      setHabitDayAmount(ctx, water.id, ctx.today, 3, w);
      return "Changed";
    });
    expect(amount()).toBe(3);
    edit.undo();
    expect(amount()).toBe(2);
  });

  it("brings back a journal entry's words and a deleted entry, without naming its text", () => {
    const s = setup();
    const e = createJournalEntry(s.ctx, { text: "First draft" });
    const edit = change(s, (ctx, w) => {
      updateJournalText(ctx, e.id, "Second draft", w);
      return "Saved your journal changes";
    });
    edit.undo();
    expect(getJournalEntry(s.ctx, e.id)!.text).toBe("First draft");
    const del = change(s, (ctx, w) => {
      deleteJournalEntry(ctx, e.id, w);
      return "Deleted a journal entry";
    });
    expect(getJournalEntry(s.ctx, e.id)).toBeNull();
    del.undo();
    expect(getJournalEntry(s.ctx, e.id)!.text).toBe("First draft");
    expect(s.db.select().from(actionBatches).all().flatMap((b) => b.summary).join(" ")).not.toContain("draft");
  });

  it("brings back a deleted library item with its pages and tags, and old tags after an edit", () => {
    const s = setup();
    const item = createLibraryItem(s.ctx, { type: "note", title: "Deep work", body: "Two hour blocks", tags: ["focus", "work"] });
    const retag = change(s, (ctx, w) => {
      updateLibraryItem(ctx, item.id, { tags: ["focus", "sleep"] }, w);
      return "Saved";
    });
    expect(getLibraryItem(s.ctx, item.id)!.tags.sort()).toEqual(["focus", "sleep"]);
    retag.undo();
    expect(getLibraryItem(s.ctx, item.id)!.tags.sort()).toEqual(["focus", "work"]);

    const pdf = createLibraryItem(s.ctx, { type: "pdf", title: "Stats", tags: ["course"], pages: [{ pageNumber: 1, text: "Mean" }, { pageNumber: 2, text: "Median" }] });
    const del = change(s, (ctx, w) => {
      deleteLibraryItem(ctx, pdf.id, w);
      return "Deleted";
    });
    expect(getLibraryItem(s.ctx, pdf.id)).toBeNull();
    del.undo();
    const back = getLibraryItem(s.ctx, pdf.id)!;
    expect(back.tags).toEqual(["course"]);
    expect(back.pages.map((p) => p.text)).toEqual(["Mean", "Median"]);
  });

  it("removes a new library item with its pages and tag links", () => {
    const s = setup();
    const add = change(s, (ctx, w) => createLibraryItem(ctx, { type: "pdf", title: "Notes", tags: ["a"], pages: [{ pageNumber: 1, text: "x" }] }, w).title);
    const id = getLibraryItem(s.ctx, 1)!.id;
    add.undo();
    expect(getLibraryItem(s.ctx, id)).toBeNull();
  });

  it("brings back a deleted category and moves its tasks back into it", () => {
    const s = setup();
    const health = createCategory(s.ctx, "Health");
    const t = createTask(s.ctx, { title: "Stretch", categoryId: health.id });
    const del = change(s, (ctx, w) => {
      deleteCategory(ctx, health.id, null, w);
      return "Deleted category Health";
    });
    expect(getTask(s.ctx, t.id)!.categoryId).toBeNull();
    del.undo();
    expect(listCategories(s.ctx).map((c) => c.name)).toContain("Health");
    expect(getTask(s.ctx, t.id)!.categoryId).toBe(health.id);
  });

  it("puts a dismissed time block back to waiting, and settings back as they were", () => {
    const s = setup();
    const t = createTask(s.ctx, { title: "Essay" });
    createProposal(s.ctx, { taskId: t.id, title: "Essay", startAt: "2026-12-22T06:00:00Z", endAt: "2026-12-22T07:00:00Z" });
    const p = pendingProposals(s.ctx)[0]!;
    const dismiss = change(s, (ctx, w) => dismissProposal(ctx, p.id, w) ?? "");
    expect(pendingProposals(s.ctx)).toHaveLength(0);
    dismiss.undo();
    expect(pendingProposals(s.ctx)).toHaveLength(1);

    const before = getSettings(s.db).weightUnit;
    const save = change(s, (ctx, w) => {
      updateSettings(ctx.db, { weightUnit: before === "kg" ? "lb" : "kg" }, w);
      return "Saved settings";
    });
    save.undo();
    expect(getSettings(s.db).weightUnit).toBe(before);
  });
});
