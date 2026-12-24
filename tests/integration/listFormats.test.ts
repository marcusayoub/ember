import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { LIST_FORMATS, UNPLACED, layoutIds } from "@/domain/listFormats";
import { recordChange, undoBatch } from "@/server/actions/service";
import type { Ctx } from "@/server/clock";
import type { Db } from "@/server/db";
import { dayPlans, formatTries, goals, settings, taskMarks, tasks } from "@/server/db/schema";
import {
  activeTry,
  finishTry,
  fitDayBlocks,
  tryDueForReview,
  formatState,
  myTutorialData,
  timedBlocks,
  layoutForDate,
  placeTask,
  rankSpot,
  setDayPlan,
  setFormatExtras,
  setListFormat,
  startTry,
  stopTry,
  unplaceTask,
} from "@/server/services/listFormats";
import { createTask, deleteTask, rescheduleTask } from "@/server/services/tasks";
import { createCategory } from "@/server/services/taskCategories";
import { ctxAt, testDb } from "./helpers";

let db: Db;
let ctx: Ctx;
const NOW = "2026-12-24T09:00:00Z";

/** The whole tasks table as text, to prove a format action left it byte for byte the same. */
const snapshot = (d: Db) => JSON.stringify(d.select().from(tasks).orderBy(tasks.id).all());

beforeEach(() => {
  db = testDb();
  ctx = ctxAt(db, NOW);
});

function seed(n = 8) {
  const cat = createCategory(ctx, "Side project");
  return Array.from({ length: n }, (_, i) => createTask(ctx, { title: `Task ${i + 1}`, categoryId: i % 2 ? cat.id : null }));
}

describe("list formats over the database", () => {
  it("starts on the simple list with both extras off", () => {
    expect(formatState(ctx)).toMatchObject({ format: "simple", extras: { toBe: false, hardest: false }, activeTry: null, plan: null });
  });

  it("never writes to the tasks table, whatever the format does", () => {
    const ts = seed();
    const before = snapshot(db);
    for (const f of LIST_FORMATS) setListFormat(ctx, f);
    setFormatExtras(ctx, { toBe: true, hardest: true });
    placeTask(ctx, { taskId: ts[0]!.id, format: "big3", spot: "big3" });
    placeTask(ctx, { taskId: ts[1]!.id, format: "big3", spot: "quick" });
    placeTask(ctx, { taskId: ts[0]!.id, format: "big3", spot: "quick" });
    placeTask(ctx, { taskId: ts[2]!.id, format: "o135", spot: "big" });
    placeTask(ctx, { taskId: ts[3]!.id, format: "six", spot: "six" });
    placeTask(ctx, { taskId: ts[4]!.id, format: "six", spot: "six" });
    rankSpot(ctx, "six", "six", ctx.today, [ts[4]!.id, ts[3]!.id]);
    placeTask(ctx, { taskId: ts[5]!.id, format: "blocks", spot: "block", startAt: "10:00", minutes: 45 });
    placeTask(ctx, { taskId: ts[6]!.id, format: "boxes", spot: "drop" });
    placeTask(ctx, { taskId: ts[7]!.id, format: "outcome", spot: "action" });
    unplaceTask(ctx, ts[6]!.id, "boxes");
    const g = db.insert(goals).values({ title: "Ship the app", area: "Entrepreneurship", why: "People use it" }).returning().get();
    setDayPlan(ctx, ctx.today, { toBe: "Calm and focused", outcome: "Ship the app", outcomeWhy: "People use it", goalId: g.id, hardestTaskId: ts[2]!.id });
    startTry(ctx, "big3");
    startTry(ctx, "six");
    stopTry(ctx);
    fitDayBlocks(ctx, [{ start: new Date("2026-12-24T11:00:00Z"), end: new Date("2026-12-24T12:00:00Z") }]);
    for (const f of LIST_FORMATS) layoutForDate(ctx, ctx.today, f);
    expect(snapshot(db)).toBe(before);
    // The goal is only referred to, never changed.
    expect(db.select().from(goals).get()).toMatchObject({ title: "Ship the app", why: "People use it" });
  });

  it("shows every one of today's tasks once in every format, after switching back and forth", () => {
    const ts = seed();
    placeTask(ctx, { taskId: ts[0]!.id, format: "big3", spot: "big3" });
    placeTask(ctx, { taskId: ts[1]!.id, format: "boxes", spot: "drop" });
    setFormatExtras(ctx, { hardest: true });
    setDayPlan(ctx, ctx.today, { hardestTaskId: ts[3]!.id });
    const want = ts.map((t) => t.id).sort((a, b) => a - b);
    for (const f of [...LIST_FORMATS, ...LIST_FORMATS.toReversed()]) {
      setListFormat(ctx, f);
      expect(layoutIds(layoutForDate(ctx, ctx.today)).sort((a, b) => a - b)).toEqual(want);
    }
  });

  it("refuses a spot with no room left instead of dropping a task", () => {
    const ts = seed();
    for (const t of ts.slice(0, 3)) placeTask(ctx, { taskId: t.id, format: "big3", spot: "big3" });
    expect(() => placeTask(ctx, { taskId: ts[3]!.id, format: "big3", spot: "big3" })).toThrow("format_full");
    // Moving one already there within its own spot still works.
    placeTask(ctx, { taskId: ts[0]!.id, format: "big3", spot: "big3", rank: 5 });
    expect(() => placeTask(ctx, { taskId: ts[0]!.id, format: "big3", spot: "nowhere" })).toThrow("bad_spot");
  });

  it("forgets a task's place when it moves to another day, and its marks when it is removed", () => {
    const [a, b] = seed(2);
    placeTask(ctx, { taskId: a!.id, format: "six", spot: "six" });
    placeTask(ctx, { taskId: b!.id, format: "six", spot: "six" });
    rescheduleTask(ctx, a!.id, "2026-12-25");
    const tomorrow = layoutForDate(ctx, "2026-12-25", "six");
    expect(tomorrow.find((s) => s.key === UNPLACED)!.tasks.map((t) => t.id)).toEqual([a!.id]);
    // A deleted task leaves today's list; restoring it brings its place back.
    deleteTask(ctx, b!.id);
    expect(layoutIds(layoutForDate(ctx, ctx.today, "six"))).toEqual([]);
    // Removing the row for good takes its marks with it.
    db.delete(tasks).where(eq(tasks.id, b!.id)).run();
    expect(db.select().from(taskMarks).all().map((m) => m.taskId)).toEqual([a!.id]);
  });

  it("undoes a format change as one batch", () => {
    const [a] = seed(1);
    const r = recordChange(db, ctx, (c, w) => {
      setListFormat(c, "big3", w);
      placeTask(c, { taskId: a!.id, format: "big3", spot: "big3" }, w);
      return "Big 3";
    });
    expect(formatState(ctx).format).toBe("big3");
    undoBatch(db, r.batchId!, new Date(NOW));
    expect(formatState(ctx).format).toBe("simple");
    expect(db.select().from(taskMarks).all()).toEqual([]);
  });

  it("runs one 7 day try at a time and remembers the format before it", () => {
    setListFormat(ctx, "boxes");
    const first = startTry(ctx, "big3");
    expect(first).toMatchObject({ format: "big3", previousFormat: "boxes", startDate: "2026-12-24", endDate: "2026-12-30", status: "active" });
    const second = startTry(ctx, "six");
    expect(second.previousFormat).toBe("boxes");
    expect(activeTry(ctx)!.id).toBe(second.id);
    expect(formatState(ctx).format).toBe("six");
  });

  it("fits open tasks into free time around busy time, without overlapping it", () => {
    seed(4);
    const busy = { start: new Date("2026-12-24T10:00:00Z"), end: new Date("2026-12-24T11:00:00Z") };
    const r = fitDayBlocks(ctx, [busy]);
    expect(r.placed).toBe(4);
    const blocks = timedBlocks(ctx, ctx.today);
    expect(blocks).toHaveLength(4);
    for (const b of blocks) expect(b.end <= busy.start || b.start >= busy.end).toBe(true);
    // A second fit finds nothing left to place.
    expect(fitDayBlocks(ctx, [busy]).placed).toBe(0);
  });

  it("reads but never saves anything for See it with my tasks", async () => {
    const ts = seed(3);
    placeTask(ctx, { taskId: ts[0]!.id, format: "big3", spot: "big3" });
    const all = () => JSON.stringify([tasks, taskMarks, dayPlans, formatTries, settings, goals].map((t) => db.select().from(t).all()));
    const before = all();
    const data = await myTutorialData(ctx);
    expect(data.tasks.map((t) => t.title)).toEqual(["Task 1", "Task 2", "Task 3"]);
    expect(all()).toBe(before);
  });

  it("asks for a review from the evening of day 7, and Go back returns to the format from before", () => {
    setListFormat(ctx, "boxes");
    startTry(ctx, "big3");
    const day7Morning = ctxAt(db, "2026-12-30T08:00:00Z");
    expect(tryDueForReview(day7Morning)).toBeNull();
    const day7Night = ctxAt(db, "2026-12-30T22:00:00Z");
    expect(tryDueForReview(day7Night)?.format).toBe("big3");
    finishTry(day7Night, { feeling: "okay", decision: "back", note: "Too strict" });
    expect(formatState(ctx).format).toBe("boxes");
    expect(activeTry(ctx)).toBeNull();
    expect(tryDueForReview(day7Night)).toBeNull();
  });
});
