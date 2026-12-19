import { describe, expect, it } from "vitest";
import { linkedPercentage } from "@/domain/alignment";
import { createGoal, createMilestone, findNextMilestone, getGoal, setMilestoneAchieved } from "@/server/services/goals";
import { createHabit, getHabit, logHabit, pauseHabit, resumeHabit, updateHabit } from "@/server/services/habits";
import { allTasksForAlignment, createTask, deleteTask, getTask, rescheduleTask, restoreTask, runRollover, setTaskDone, tasksForDate, upcomingTasks } from "@/server/services/tasks";
import { ctxAt, testDb } from "./helpers";

describe("habit service", () => {
  it("computes streaks from logs after a sequence of days", () => {
    const db = testDb();
    const h = createHabit(ctxAt(db, "2026-12-14T09:00:00Z"), { name: "Run", area: "Physical", schedule: { kind: "yes_no", frequency: "daily" } });
    for (const day of ["2026-12-14", "2026-12-15", "2026-12-16"]) {
      logHabit(ctxAt(db, `${day}T20:00:00Z`), { habitId: h.id }, "tap");
    }
    const view = getHabit(ctxAt(db, "2026-12-17T09:00:00Z"), h.id);
    expect(view?.streak.current).toBe(3);
    expect(view?.streak.best).toBe(3);
  });

  it("does not double count a yes/no habit tapped twice", () => {
    const db = testDb();
    const ctx = ctxAt(db, "2026-12-14T09:00:00Z");
    const h = createHabit(ctx, { name: "Pray", area: "Spiritual", schedule: { kind: "yes_no", frequency: "daily" } });
    logHabit(ctx, { habitId: h.id }, "tap");
    const again = logHabit(ctx, { habitId: h.id }, "tap");
    expect(again.alreadyDone).toBe(true);
    expect(getHabit(ctx, h.id)?.logs).toHaveLength(1);
  });

  it("requires an amount for a measured habit and sums partial logs", () => {
    const db = testDb();
    const ctx = ctxAt(db, "2026-12-18T09:00:00Z");
    const h = createHabit(ctx, { name: "Reading", area: "Academic", schedule: { kind: "measured", target: 20, unit: "pages", frequency: "daily" } });
    expect(() => logHabit(ctx, { habitId: h.id }, "tap")).toThrow("amount_required");
    logHabit(ctx, { habitId: h.id, amount: 12 }, "tap");
    expect(getHabit(ctx, h.id)?.streak.today).toMatchObject({ amount: 12, target: 20, complete: false });
    logHabit(ctx, { habitId: h.id, amount: 8 }, "tap");
    expect(getHabit(ctx, h.id)?.streak.today.complete).toBe(true);
  });

  it("allows edits to the last 7 days only", () => {
    const db = testDb();
    const h = createHabit(ctxAt(db, "2026-12-01T09:00:00Z"), { name: "Run", area: "Physical", schedule: { kind: "yes_no", frequency: "daily" } });
    const ctx = ctxAt(db, "2026-12-18T09:00:00Z");
    expect(() => logHabit(ctx, { habitId: h.id, date: "2026-12-12" }, "manual")).not.toThrow();
    expect(() => logHabit(ctx, { habitId: h.id, date: "2026-12-11" }, "manual")).toThrow("too_old");
    expect(() => logHabit(ctx, { habitId: h.id, date: "2026-12-19" }, "manual")).toThrow("future_date");
  });

  it("creates a new version from today when the target changes and keeps the old rules for earlier days", () => {
    const db = testDb();
    const h = createHabit(ctxAt(db, "2026-12-10T09:00:00Z"), { name: "Reading", area: "Academic", schedule: { kind: "measured", target: 10, unit: "pages", frequency: "daily" } });
    for (const d of ["2026-12-10", "2026-12-11", "2026-12-12"]) logHabit(ctxAt(db, `${d}T20:00:00Z`), { habitId: h.id, amount: 10 }, "tap");
    const ctx = ctxAt(db, "2026-12-13T09:00:00Z");
    updateHabit(ctx, h.id, { schedule: { kind: "measured", target: 20, unit: "pages", frequency: "daily" } });
    const view = getHabit(ctx, h.id);
    expect(view?.versions).toHaveLength(2);
    expect(view?.version.target).toBe(20);
    expect(view?.streak.best).toBe(3);
    expect(view?.streak.current).toBe(0);
  });

  it("pausing removes a habit from due and resuming restores it", () => {
    const db = testDb();
    const ctx = ctxAt(db, "2026-12-18T09:00:00Z");
    const h = createHabit(ctx, { name: "Run", area: "Physical", schedule: { kind: "yes_no", frequency: "daily" } });
    pauseHabit(ctx, h.id);
    expect(getHabit(ctx, h.id)?.streak.today.due).toBe(false);
    resumeHabit(ctx, h.id);
    expect(getHabit(ctx, h.id)?.streak.today.due).toBe(true);
    expect(getHabit(ctx, h.id)?.pauses).toHaveLength(0);
  });
});

describe("task service", () => {
  it("rolls a Monday task to Thursday with count 3 when the app opens after an outage", () => {
    const db = testDb();
    const t = createTask(ctxAt(db, "2026-12-14T09:00:00Z"), { title: "Write report" });
    const thursday = ctxAt(db, "2026-12-17T07:00:00Z");
    expect(runRollover(thursday)).toBe(1);
    expect(getTask(thursday, t.id)).toMatchObject({ scheduledDate: "2026-12-17", originalDate: "2026-12-14", rolloverCount: 3 });
    expect(runRollover(thursday)).toBe(0);
    expect(getTask(thursday, t.id)?.rolloverCount).toBe(3);
  });

  it("rolls over at local midnight across a daylight saving change", () => {
    const db = testDb("Europe/London");
    const t = createTask(ctxAt(db, "2026-03-29T12:00:00Z"), { title: "Plan week" });
    // 23:30 UTC on 29 Mar is 00:30 on 30 Mar in London after the clocks go forward
    const justAfterMidnight = ctxAt(db, "2026-03-29T23:30:00Z");
    expect(justAfterMidnight.today).toBe("2026-03-30");
    runRollover(justAfterMidnight);
    expect(getTask(justAfterMidnight, t.id)).toMatchObject({ scheduledDate: "2026-03-30", rolloverCount: 1 });
  });

  it("resets the count when rescheduled by hand to a future date", () => {
    const db = testDb();
    const t = createTask(ctxAt(db, "2026-12-14T09:00:00Z"), { title: "Call bank" });
    const ctx = ctxAt(db, "2026-12-18T09:00:00Z");
    runRollover(ctx);
    expect(getTask(ctx, t.id)?.rolloverCount).toBe(4);
    rescheduleTask(ctx, t.id, "2026-12-20");
    expect(getTask(ctx, t.id)).toMatchObject({ scheduledDate: "2026-12-20", rolloverCount: 0 });
  });

  it("does not roll completed tasks and lists today's open tasks first", () => {
    const db = testDb();
    const ctx = ctxAt(db, "2026-12-18T09:00:00Z");
    const a = createTask(ctx, { title: "A" });
    createTask(ctx, { title: "B" });
    setTaskDone(ctx, a.id, true);
    expect(tasksForDate(ctx, "2026-12-18").map((t) => t.title)).toEqual(["B", "A"]);
  });

  it("deletes a task from today and upcoming, and restores it with undo", () => {
    const db = testDb();
    const ctx = ctxAt(db, "2026-12-18T09:00:00Z");
    const today = createTask(ctx, { title: "Water plants" });
    const later = createTask(ctx, { title: "Call mom", scheduledDate: "2026-12-19" });
    deleteTask(ctx, today.id);
    deleteTask(ctx, later.id);
    expect(tasksForDate(ctx, "2026-12-18")).toHaveLength(0);
    expect(upcomingTasks(ctx)).toHaveLength(0);
    restoreTask(ctx, today.id);
    restoreTask(ctx, later.id);
    expect(tasksForDate(ctx, "2026-12-18").map((t) => t.title)).toEqual(["Water plants"]);
    expect(upcomingTasks(ctx).map((t) => t.title)).toEqual(["Call mom"]);
    expect(() => restoreTask(ctx, 999)).toThrow("task_not_found");
  });
});

describe("goals and alignment", () => {
  it("links tasks through a milestone and reports linked percentage and next milestone", () => {
    const db = testDb();
    const ctx = ctxAt(db, "2026-12-18T09:00:00Z");
    const g = createGoal(ctx, { title: "Launch the business", area: "Entrepreneurship", why: "Freedom", targetDate: "2027-06-01" });
    const m = createMilestone(ctx, { goalId: g.id, title: "Ship MVP", targetDate: "2026-12-30" });
    createTask(ctx, { title: "Build landing page", milestoneId: m.id });
    createTask(ctx, { title: "Laundry" });
    expect(linkedPercentage(allTasksForAlignment(ctx), ctx.today)).toEqual({ linked: 1, total: 2, percent: 50 });
    expect(findNextMilestone(ctx)).toEqual({ title: "Ship MVP", goalTitle: "Launch the business", daysRemaining: 12 });
    setMilestoneAchieved(ctx, m.id, true);
    expect(getGoal(ctx, g.id)?.progress).toEqual({ achieved: 1, total: 1 });
    expect(getGoal(ctx, g.id)?.milestones[0]?.progress).toEqual({ done: 0, total: 1 });
  });

  it("refuses to link a task to a milestone that does not exist", () => {
    const db = testDb();
    expect(() => createTask(ctxAt(db, "2026-12-18T09:00:00Z"), { title: "X", milestoneId: 999 })).toThrow("milestone_not_found");
  });
});
