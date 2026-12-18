import { describe, expect, it } from "vitest";
import { planRollover, rescheduleTask } from "@/domain/rollover";
import { goalProgress, linkedPercentage, milestoneProgress, nextMilestone } from "@/domain/alignment";

const task = (over: Partial<Parameters<typeof planRollover>[0][number]> = {}) => ({
  id: 1,
  scheduledDate: "2026-12-14",
  rolloverCount: 0,
  completedAt: null,
  deletedAt: null,
  ...over,
});

describe("rollover", () => {
  it("a task dated Monday opened on Thursday after the server was off shows Thursday, count 3", () => {
    const plan = planRollover([task()], "2026-12-17");
    expect(plan).toEqual([{ id: 1, scheduledDate: "2026-12-17", rolloverCount: 3, lastRolloverDate: "2026-12-17" }]);
  });

  it("running the job twice on one day changes nothing the second time", () => {
    const first = planRollover([task()], "2026-12-17");
    const after = first.map((p) => task({ ...p }));
    expect(planRollover(after, "2026-12-17")).toEqual([]);
  });

  it("rolls one more each night and adds to an existing count", () => {
    expect(planRollover([task({ scheduledDate: "2026-12-16", rolloverCount: 2 })], "2026-12-17")[0]?.rolloverCount).toBe(3);
  });

  it("leaves completed, deleted, today and future tasks alone", () => {
    const tasks = [
      task({ id: 1, completedAt: "2026-12-14T10:00:00Z" }),
      task({ id: 2, deletedAt: "2026-12-14T10:00:00Z" }),
      task({ id: 3, scheduledDate: "2026-12-17" }),
      task({ id: 4, scheduledDate: "2026-12-20" }),
    ];
    expect(planRollover(tasks, "2026-12-17")).toEqual([]);
  });

  it("rescheduling to a future date by hand resets the count", () => {
    expect(rescheduleTask({ rolloverCount: 4 }, "2026-12-20", "2026-12-17")).toEqual({ scheduledDate: "2026-12-20", rolloverCount: 0 });
    expect(rescheduleTask({ rolloverCount: 4 }, "2026-12-17", "2026-12-17")).toEqual({ scheduledDate: "2026-12-17", rolloverCount: 4 });
  });
});

describe("alignment", () => {
  const t = (scheduledDate: string, milestoneId: number | null, deletedAt: string | null = null) => ({ scheduledDate, milestoneId, deletedAt });

  it("counts linked tasks over all tasks in the last 7 days including today", () => {
    const r = linkedPercentage(
      [
        t("2026-12-18", 1),
        t("2026-12-12", 1),
        t("2026-12-12", null),
        t("2026-12-11", 1), // outside window
        t("2026-12-19", 1), // future
        t("2026-12-15", null, "2026-12-15T00:00:00Z"), // deleted
      ],
      "2026-12-18",
    );
    expect(r).toEqual({ linked: 2, total: 3, percent: 67 });
  });

  it("returns null with no tasks, so the UI shows No tasks yet and not 0 percent", () => {
    expect(linkedPercentage([], "2026-12-18")).toBeNull();
    expect(linkedPercentage([t("2026-12-01", 1)], "2026-12-18")).toBeNull();
  });

  it("finds the next milestone of an active goal with days remaining", () => {
    const r = nextMilestone(
      [
        { title: "Later", goalTitle: "A", goalStatus: "active", targetDate: "2027-02-01", achievedAt: null },
        { title: "Done", goalTitle: "A", goalStatus: "active", targetDate: "2026-12-20", achievedAt: "2026-12-10T00:00:00Z" },
        { title: "Dropped goal", goalTitle: "B", goalStatus: "dropped", targetDate: "2026-12-19", achievedAt: null },
        { title: "Soon", goalTitle: "C", goalStatus: "active", targetDate: "2026-12-30", achievedAt: null },
        { title: "No date", goalTitle: "C", goalStatus: "active", targetDate: null, achievedAt: null },
      ],
      "2026-12-18",
    );
    expect(r).toEqual({ title: "Soon", goalTitle: "C", daysRemaining: 12 });
  });

  it("milestone progress is completed tasks over total, ignoring deleted tasks", () => {
    expect(
      milestoneProgress([
        { completedAt: "x", deletedAt: null },
        { completedAt: null, deletedAt: null },
        { completedAt: null, deletedAt: "x" },
      ]),
    ).toEqual({ done: 1, total: 2 });
  });

  it("goal progress is achieved milestones over total milestones", () => {
    expect(goalProgress([{ achievedAt: "x" }, { achievedAt: null }, { achievedAt: null }])).toEqual({ achieved: 1, total: 3 });
  });
});
