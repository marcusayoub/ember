import { describe, expect, it } from "vitest";
import "@/agent/toolset";
import { agentTools } from "@/agent/tools";
import { directWriter } from "@/server/actions/writer";
import { seedDemo } from "@/server/seed";
import { consistencyFor, listHabits } from "@/server/services/habits";
import { ctxAt, testDb } from "./helpers";

const NOW = "2026-12-16T09:00:00Z";

function world() {
  const db = testDb();
  seedDemo(db, new Date(NOW));
  return ctxAt(db, NOW);
}

type Data = Record<string, unknown> & { habits?: Array<Record<string, unknown>>; lifts?: Array<Record<string, unknown>> };

async function stats(ctx: ReturnType<typeof world>, input: Record<string, unknown>): Promise<Data> {
  const tool = agentTools().find((t) => t.name === "get_stats")!;
  const out = await tool.run(tool.schema.parse(input), { ctx, writer: directWriter(ctx.db) });
  return out.data as Data;
}

describe("get_stats", () => {
  it("gives the same habit consistency as the Habits page, for 7, 30 and 90 days", async () => {
    const ctx = world();
    for (const days of [7, 30, 90] as const) {
      const page = consistencyFor(ctx, days);
      const data = await stats(ctx, { topic: "habits", days });
      expect(data.overallPercent).toBe(page.average === null ? null : Math.round(page.average));
      for (const row of page.rows) {
        const h = data.habits!.find((x) => x.name === row.name)!;
        expect(h.consistencyPercent).toBe(row.pct === null ? null : Math.round(row.pct));
        expect([h.done, h.outOf]).toEqual([row.done, row.due]);
      }
    }
  });

  it("gives one habit's streaks and day by day amounts", async () => {
    const ctx = world();
    const prayer = listHabits(ctx).find((h) => h.name === "Morning prayer")!;
    const data = await stats(ctx, { topic: "habits", habit: "prayer" });
    expect(data.habits).toHaveLength(1);
    expect(data.habits![0]).toMatchObject({ name: "Morning prayer", currentStreak: prayer.streak.current, bestStreak: prayer.streak.best });
    const reading = await stats(ctx, { topic: "habits", habit: "reading", days: 7 });
    const days = reading.habits![0]!.lastDays as Array<{ date: string; amount: number }>;
    expect(days[0]).toEqual({ date: "16 Dec 2026", amount: 12 });
    expect(days).toHaveLength(7);
  });

  it("says when a habit does not exist instead of giving a number", async () => {
    const data = await stats(world(), { topic: "habits", habit: "flying lessons" });
    expect(data.missing).toMatch(/No habit called flying lessons/);
    expect([...(data.habits as unknown as string[])].sort()).toEqual(["Deep work", "Morning prayer", "Reading", "Run", "Stretch"]);
  });

  it("counts tasks done over a range and lists tasks put off", async () => {
    const ctx = world();
    const data = await stats(ctx, { topic: "tasks", days: 7 });
    const expected = ctx.db.$client
      .prepare("select count(*) n from tasks where completed_at is not null and deleted_at is null and scheduled_date between ? and ?")
      .get("2026-12-10", "2026-12-16") as { n: number };
    expect(data.doneInRange).toBe(expected.n);
    expect(data.openToday).toBe(5);
    expect(data.putOffAtLeast3Times).toEqual([{ title: "File expense receipts", timesPutOff: 4 }]);
  });

  it("gives an exercise's top weight and last session in the person's unit", async () => {
    const ctx = world();
    const data = await stats(ctx, { topic: "training", exercise: "bench", days: 90 });
    const bench = data.lifts![0]!;
    expect(bench.exercise).toBe("Bench press");
    expect((bench.lastSession as { date: string; sets: Array<{ weight: number }> }).date).toBe("15 Dec 2026");
    expect((bench.lastSession as { sets: Array<{ weight: number; reps: number }> }).sets).toEqual([
      { reps: 5, weight: 85 },
      { reps: 5, weight: 85 },
      { reps: 5, weight: 85 },
    ]);
    expect(data.unit).toBe("kg");
  });

  it("averages health over the range, and says so when there is no data", async () => {
    const ctx = world();
    const data = await stats(ctx, { topic: "health", days: 7 });
    expect(data.scoredDays).toBeGreaterThan(0);
    expect(typeof data.averageSleep).toBe("string");
    const empty = testDb();
    const none = await stats(ctxAt(empty, NOW), { topic: "health" });
    expect(none.missing).toMatch(/No health data/);
    expect(none.notTracked).toMatch(/Steps/);
  });
});
