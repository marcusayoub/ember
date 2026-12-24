import { describe, expect, it } from "vitest";
import {
  tryReview,
  blockMinutes,
  fitBlocks,
  FORMAT_SPOTS,
  type FormatMark,
  LIST_FORMATS,
  type ListFormat,
  UNPLACED,
  layoutFormat,
  layoutIds,
  layoutWithExtras,
  tryDay,
  tryEndDate,
} from "@/domain/listFormats";

/** A small seeded random generator, so failures repeat. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

interface T {
  id: number;
  title: string;
  categoryId: number | null;
  done: boolean;
}

const DAY = "2026-12-24";
const SPOT_POOL = ["big3", "quick", "big", "medium", "small", "six", "block", "do_now", "schedule", "drop", "action", "nonsense"];

function randomCase(seed: number) {
  const r = rng(seed);
  const n = Math.floor(r() * 25);
  const tasks: T[] = Array.from({ length: n }, (_, i) => ({ id: 100 + i * 3, title: `Task ${i}`, categoryId: r() < 0.3 ? null : Math.floor(r() * 4), done: r() < 0.3 }));
  const marks: FormatMark[] = [];
  for (const t of tasks) {
    for (const f of LIST_FORMATS) {
      if (r() < 0.6) {
        marks.push({
          taskId: t.id,
          format: f,
          spot: r() < 0.8 ? (FORMAT_SPOTS[f][Math.floor(r() * Math.max(1, FORMAT_SPOTS[f].length))]?.key ?? "x") : SPOT_POOL[Math.floor(r() * SPOT_POOL.length)]!,
          rank: Math.floor(r() * 10),
          date: r() < 0.85 ? DAY : "2026-12-23",
          startAt: r() < 0.5 ? `${String(8 + Math.floor(r() * 10)).padStart(2, "0")}:${r() < 0.5 ? "00" : "30"}` : null,
          minutes: 30,
        });
      }
    }
  }
  // Marks for tasks that no longer exist must not invent tasks.
  marks.push({ taskId: 9999, format: "big3", spot: "big3", rank: 0, date: DAY });
  return { tasks, marks, hardest: tasks.length && r() < 0.5 ? tasks[Math.floor(r() * tasks.length)]!.id : r() < 0.5 ? 9999 : null };
}

describe("list formats never lose a task", () => {
  it("shows every task exactly once, unchanged, in every format, for 500 random lists", () => {
    for (let seed = 1; seed <= 500; seed++) {
      const { tasks, marks, hardest } = randomCase(seed);
      const want = tasks.map((t) => t.id).sort((a, b) => a - b);
      for (const f of LIST_FORMATS) {
        for (const sections of [layoutFormat(f, tasks, marks, DAY), layoutWithExtras(f, tasks, marks, DAY, { hardestTaskId: hardest })]) {
          const got = layoutIds(sections).sort((a, b) => a - b);
          expect(got, `seed ${seed}, ${f}`).toEqual(want);
          // The very same task objects come back: title, category and done state untouched.
          for (const s of sections) for (const t of s.tasks) expect(tasks).toContain(t);
          // Sections with room never hold more than their room.
          for (const s of sections) if (s.room !== undefined) expect(s.tasks.length).toBeLessThanOrEqual(s.room);
          expect(sections.at(-1)!.key).toBe(UNPLACED);
        }
      }
    }
  });

  it("puts tasks past a section's room in Not placed yet, not out of sight", () => {
    const tasks = [1, 2, 3, 4, 5].map((id) => ({ id }));
    const marks = tasks.map((t, i) => ({ taskId: t.id, format: "big3", spot: "big3", rank: i, date: DAY }));
    const s = layoutFormat("big3", tasks, marks, DAY);
    expect(s.find((x) => x.key === "big3")!.tasks.map((t) => t.id)).toEqual([1, 2, 3]);
    expect(s.find((x) => x.key === UNPLACED)!.tasks.map((t) => t.id)).toEqual([4, 5]);
  });

  it("treats a mark from another day, or a spot that doesn't exist, as not placed", () => {
    const tasks = [{ id: 1 }, { id: 2 }, { id: 3 }];
    const marks = [
      { taskId: 1, format: "six", spot: "six", rank: 0, date: "2026-12-23" },
      { taskId: 2, format: "six", spot: "nowhere", rank: 0, date: DAY },
      { taskId: 3, format: "six", spot: "six", rank: 0, date: DAY },
    ];
    const s = layoutFormat("six", tasks, marks, DAY);
    expect(s[0]!.tasks.map((t) => t.id)).toEqual([3]);
    expect(s[1]!.tasks.map((t) => t.id)).toEqual([1, 2]);
  });

  it("keeps the simple list as one section in the given order", () => {
    const tasks = [{ id: 3 }, { id: 1 }, { id: 2 }];
    expect(layoutFormat("simple", tasks, [{ taskId: 1, format: "big3", spot: "big3", rank: 0, date: DAY }], DAY)).toEqual([{ key: UNPLACED, tasks }]);
  });

  it("ranks Six in order and sorts Day blocks by start time, untimed last", () => {
    const tasks = [{ id: 1 }, { id: 2 }, { id: 3 }];
    const six = layoutFormat(
      "six",
      tasks,
      [
        { taskId: 1, format: "six", spot: "six", rank: 2, date: DAY },
        { taskId: 2, format: "six", spot: "six", rank: 0, date: DAY },
        { taskId: 3, format: "six", spot: "six", rank: 1, date: DAY },
      ],
      DAY,
    );
    expect(six[0]!.tasks.map((t) => t.id)).toEqual([2, 3, 1]);
    const blocks = layoutFormat(
      "blocks",
      tasks,
      [
        { taskId: 1, format: "blocks", spot: "block", rank: 0, date: DAY, startAt: null },
        { taskId: 2, format: "blocks", spot: "block", rank: 0, date: DAY, startAt: "14:00" },
        { taskId: 3, format: "blocks", spot: "block", rank: 0, date: DAY, startAt: "09:30" },
      ],
      DAY,
    );
    expect(blocks[0]!.tasks.map((t) => t.id)).toEqual([3, 2, 1]);
  });

  it("moves the hardest task to the top, once", () => {
    const tasks = [{ id: 1 }, { id: 2 }];
    const s = layoutWithExtras("big3" as ListFormat, tasks, [{ taskId: 2, format: "big3", spot: "big3", rank: 0, date: DAY }], DAY, { hardestTaskId: 2 });
    expect(s[0]).toEqual({ key: "hardest", room: 1, tasks: [{ id: 2 }] });
    expect(layoutIds(s).sort()).toEqual([1, 2]);
  });

  it("counts the days of a 7 day try", () => {
    expect(tryEndDate("2026-12-28")).toBe("2027-01-03");
    expect(tryDay("2026-12-28", "2026-12-28")).toBe(1);
    expect(tryDay("2026-12-28", "2027-01-03")).toBe(7);
    expect(tryDay("2026-12-28", "2027-01-04")).toBeNull();
    expect(tryDay("2026-12-28", "2026-12-27")).toBeNull();
  });
});

describe("fitBlocks", () => {
  const base = { date: "2026-12-16", tz: "UTC", windowStart: "09:00", windowEnd: "13:00", bufferMinutes: 0 };
  const at = (hhmm: string) => new Date(`2026-12-16T${hhmm}:00Z`);

  it("places tasks in order into the gaps around events", () => {
    const plan = fitBlocks({ ...base, busy: [{ start: at("09:30"), end: at("10:30") }], tasks: [{ id: 1, minutes: 30 }, { id: 2, minutes: 60 }] });
    expect(plan).toEqual([
      { taskId: 1, startAt: "09:00", minutes: 30 },
      { taskId: 2, startAt: "10:30", minutes: 60 },
    ]);
  });

  it("keeps one break after about 90 minutes of work", () => {
    const plan = fitBlocks({ ...base, busy: [], tasks: [{ id: 1, minutes: 60 }, { id: 2, minutes: 30 }, { id: 3, minutes: 30 }, { id: 4, minutes: 30 }] });
    expect(plan.map((p) => p.startAt)).toEqual(["09:00", "10:00", "10:45", "11:15"]);
  });

  it("leaves out a task that fits nowhere instead of squeezing it in", () => {
    const plan = fitBlocks({ ...base, windowEnd: "10:00", busy: [], tasks: [{ id: 1, minutes: 90 }, { id: 2, minutes: 30 }] });
    expect(plan).toEqual([{ taskId: 2, startAt: "09:00", minutes: 30 }]);
  });

  it("gives big tasks more time", () => {
    const marks = [{ taskId: 1, format: "big3", spot: "big3", rank: 0, date: "2026-12-16" }, { taskId: 2, format: "o135", spot: "medium", rank: 0, date: "2026-12-16" }];
    expect([1, 2, 3].map((id) => blockMinutes(id, marks, "2026-12-16"))).toEqual([60, 45, 30]);
  });
});

describe("tryReview", () => {
  it("counts tasks done per day for the try and the week before, with None where there were no tasks", () => {
    const r = tryReview({
      start: "2026-12-10",
      format: "big3",
      doneDates: ["2026-12-10", "2026-12-10", "2026-12-12", "2026-12-05"],
      taskDates: ["2026-12-10", "2026-12-11", "2026-12-12", "2026-12-05"],
      markDates: ["2026-12-10", "2026-12-12", "2026-12-01"],
    });
    expect(r.during.donePerDay).toEqual([2, 0, 1, null, null, null, null]);
    expect(r.during.done).toBe(3);
    expect(r.during.placedDays).toBe(2);
    expect(r.before.done).toBe(1);
    expect(r.before.placedDays).toBe(0);
  });

  it("says None for a week with no tasks at all and for places in the Simple list", () => {
    const r = tryReview({ start: "2026-12-10", format: "simple", doneDates: [], taskDates: [], markDates: [] });
    expect(r.before.done).toBeNull();
    expect(r.during.placedDays).toBeNull();
  });
});
