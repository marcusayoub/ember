import { describe, expect, it } from "vitest";
import { createHabit, listHabits } from "@/server/services/habits";
import { tasksForDate } from "@/server/services/tasks";
import { SeedRefused, seedDemo } from "@/server/seed";
import { getSettings } from "@/server/settings";
import { ctxAt, testDb } from "./helpers";

describe("demo seed", () => {
  const now = new Date("2026-12-18T12:00:00Z");

  it("creates five habits, three goals and five tasks for today, one rolled four times", () => {
    const db = testDb();
    seedDemo(db, now);
    const ctx = ctxAt(db, now.toISOString());
    const tasks = tasksForDate(ctx, ctx.today);
    expect(listHabits(ctx).filter((h) => h.streak.today.due)).toHaveLength(5);
    expect(tasks).toHaveLength(5);
    expect(tasks.some((t) => t.rolloverCount === 4)).toBe(true);
    expect(getSettings(db).isDemo).toBe(true);
  });

  it("is deterministic and can be run again over demo data", () => {
    const a = testDb();
    const b = testDb();
    seedDemo(a, now);
    seedDemo(b, now);
    seedDemo(b, now);
    const count = (db: typeof a) => db.$client.prepare("select count(*) n from habit_logs").get();
    expect(count(a)).toEqual(count(b));
  });

  it("refuses a database that already holds real data", () => {
    const db = testDb();
    createHabit(ctxAt(db, now.toISOString()), { name: "Real", schedule: { kind: "yes_no", frequency: "daily" } });
    expect(() => seedDemo(db, now)).toThrow(SeedRefused);
  });
});
