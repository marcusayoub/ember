import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { describe, expect, it } from "vitest";
import { recordChange, undoBatch } from "@/server/actions/service";
import { actions, habitVersions } from "@/server/db/schema";
import {
  arrangeHabits,
  createGroup,
  deleteGroup,
  findGroupByName,
  groupHabitCount,
  listGroups,
  moveGroup,
  renameGroup,
} from "@/server/services/habitGroups";
import { createHabit, getHabit, listHabits, setHabitStatus, updateHabit } from "@/server/services/habits";
import { ctxAt, testDb } from "./helpers";

const NOW = "2026-12-21T09:00:00Z";
const daily = { kind: "yes_no", frequency: "daily" } as const;

function setup() {
  const db = testDb();
  const ctx = ctxAt(db, NOW);
  const id = (name: string) => findGroupByName(ctx, name)!.id;
  return { db, ctx, id };
}

describe("migration 0007", () => {
  it("turns each habit's life area into a group of the same name and keeps every log, version and pause", () => {
    // A database as it was before 0007: migrations 0000 to 0006 only.
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pp-mig-"));
    try {
      fs.cpSync(path.join(process.cwd(), "drizzle"), dir, { recursive: true });
      const journalFile = path.join(dir, "meta", "_journal.json");
      const journal = JSON.parse(fs.readFileSync(journalFile, "utf8"));
      const full = structuredClone(journal);
      journal.entries = journal.entries.filter((e: { tag: string }) => e.tag < "0007");
      fs.writeFileSync(journalFile, JSON.stringify(journal));

      const sqlite = new Database(":memory:");
      sqlite.pragma("foreign_keys = ON");
      const db = drizzle(sqlite);
      migrate(db, { migrationsFolder: dir });
      sqlite.exec(`
        INSERT INTO habits (id, name, area, position) VALUES (1, 'Run', 'Physical', 0), (2, 'Pray', 'Spiritual', 1), (3, 'Build', 'Entrepreneurship', 2), (4, 'Study', 'Academic', 3), (5, 'Walk', 'Physical', 4);
        INSERT INTO habit_versions (habit_id, effective_from, kind, frequency) VALUES (1, '2026-12-01', 'yes_no', 'daily'), (2, '2026-12-01', 'yes_no', 'daily'), (3, '2026-12-01', 'yes_no', 'daily'), (4, '2026-12-01', 'yes_no', 'daily'), (5, '2026-12-01', 'yes_no', 'daily');
        INSERT INTO habit_logs (habit_id, date, amount, source) VALUES (1, '2026-12-02', 1, 'tap'), (2, '2026-12-02', 1, 'tap'), (5, '2026-12-03', 1, 'tap');
        INSERT INTO habit_pauses (habit_id, start_date, end_date) VALUES (4, '2026-12-05', '2026-12-07');
      `);
      const counts = () => sqlite.prepare("SELECT (SELECT count(*) FROM habits) h, (SELECT count(*) FROM habit_logs) l, (SELECT count(*) FROM habit_versions) v, (SELECT count(*) FROM habit_pauses) p").get();
      const before = counts();

      fs.writeFileSync(journalFile, JSON.stringify(full));
      migrate(db, { migrationsFolder: dir });

      expect(counts()).toEqual(before);
      expect(sqlite.prepare("SELECT name, position FROM habit_groups ORDER BY position").all()).toEqual([
        { name: "Physical", position: 0 },
        { name: "Spiritual", position: 1 },
        { name: "Entrepreneurship", position: 2 },
        { name: "Academic", position: 3 },
      ]);
      const placed = sqlite.prepare("SELECT h.name habit, g.name grp FROM habits h JOIN habit_groups g ON g.id = h.group_id ORDER BY h.id").all();
      expect(placed).toEqual([
        { habit: "Run", grp: "Physical" },
        { habit: "Pray", grp: "Spiritual" },
        { habit: "Build", grp: "Entrepreneurship" },
        { habit: "Study", grp: "Academic" },
        { habit: "Walk", grp: "Physical" },
      ]);
      const columns = (sqlite.prepare("PRAGMA table_info(habits)").all() as Array<{ name: string }>).map((c) => c.name);
      expect(columns).toContain("note");
      expect(columns).not.toContain("area");
      expect(sqlite.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("habit groups", () => {
  it("a new database starts with the four groups, in order", () => {
    const { ctx } = setup();
    expect(listGroups(ctx).map((g) => g.name)).toEqual(["Physical", "Spiritual", "Entrepreneurship", "Academic"]);
  });

  it("creates, renames and reorders groups, and refuses a name already used", () => {
    const { ctx, id } = setup();
    createGroup(ctx, "  Social ");
    expect(listGroups(ctx).at(-1)?.name).toBe("Social");
    expect(() => createGroup(ctx, "physical")).toThrow("group_exists");
    renameGroup(ctx, id("Social"), "Friends");
    expect(() => renameGroup(ctx, id("Friends"), "Academic")).toThrow("group_exists");
    moveGroup(ctx, id("Friends"), "up");
    moveGroup(ctx, id("Physical"), "up");
    expect(listGroups(ctx).map((g) => g.name)).toEqual(["Physical", "Spiritual", "Entrepreneurship", "Friends", "Academic"]);
  });

  it("deleting a group moves its habits, archived ones too, and never deletes a habit", () => {
    const { ctx, id } = setup();
    const run = createHabit(ctx, { name: "Run", groupId: id("Physical"), schedule: daily });
    const old = createHabit(ctx, { name: "Old", groupId: id("Physical"), schedule: daily });
    setHabitStatus(ctx, old.id, "archived");
    expect(groupHabitCount(ctx, id("Physical"))).toBe(2);
    expect(() => deleteGroup(ctx, id("Physical"), null)).toThrow("group_move_required");
    deleteGroup(ctx, id("Physical"), id("Spiritual"));
    expect(findGroupByName(ctx, "Physical")).toBeNull();
    expect(getHabit(ctx, run.id)?.group?.name).toBe("Spiritual");
    expect(getHabit(ctx, old.id)?.group?.name).toBe("Spiritual");
  });

  it("deleting the last group puts its habits under No group", () => {
    const { ctx, id } = setup();
    for (const name of ["Physical", "Spiritual", "Entrepreneurship"]) deleteGroup(ctx, id(name), null);
    const h = createHabit(ctx, { name: "Study", groupId: id("Academic"), schedule: daily });
    deleteGroup(ctx, id("Academic"), null);
    expect(listGroups(ctx)).toEqual([]);
    expect(getHabit(ctx, h.id)?.groupId).toBeNull();
  });

  it("Undo brings a deleted group back with its habits in it", () => {
    const { db, ctx, id } = setup();
    const run = createHabit(ctx, { name: "Run", groupId: id("Physical"), schedule: daily });
    const physical = id("Physical");
    const { batchId } = recordChange(db, ctx, (c, w) => {
      deleteGroup(c, physical, id("Academic"), w);
      return "Deleted Physical";
    });
    expect(getHabit(ctx, run.id)?.group?.name).toBe("Academic");
    undoBatch(db, batchId!, ctx.now);
    expect(listGroups(ctx).map((g) => g.name)).toEqual(["Physical", "Spiritual", "Entrepreneurship", "Academic"]);
    expect(getHabit(ctx, run.id)?.group?.id).toBe(physical);
  });
});

describe("habits in groups", () => {
  it("lists habits by group in the user's order, No group last", () => {
    const { ctx, id } = setup();
    createHabit(ctx, { name: "Loose", schedule: daily });
    createHabit(ctx, { name: "Study", groupId: id("Academic"), schedule: daily });
    createHabit(ctx, { name: "Run", groupId: id("Physical"), schedule: daily });
    createHabit(ctx, { name: "Pray", groupId: id("Spiritual"), schedule: daily });
    expect(listHabits(ctx).map((h) => h.name)).toEqual(["Run", "Pray", "Study", "Loose"]);
    moveGroup(ctx, id("Academic"), "up");
    moveGroup(ctx, id("Academic"), "up");
    expect(listHabits(ctx).map((h) => h.name)).toEqual(["Run", "Study", "Pray", "Loose"]);
  });

  it("arranging writes only the habits whose place or group changed, and can move a habit between groups", () => {
    const { db, ctx, id } = setup();
    const run = createHabit(ctx, { name: "Run", groupId: id("Physical"), schedule: daily });
    const walk = createHabit(ctx, { name: "Walk", groupId: id("Physical"), schedule: daily });
    const pray = createHabit(ctx, { name: "Pray", groupId: id("Spiritual"), schedule: daily });
    const { batchId } = recordChange(db, ctx, (c, w) => {
      arrangeHabits(c, [{ groupId: id("Physical"), ids: [run.id] }, { groupId: id("Spiritual"), ids: [walk.id, pray.id] }], w);
      return "Arranged";
    });
    // Run keeps its place; Walk changes group only; Pray keeps its place.
    expect(db.select().from(actions).where(eq(actions.batchId, batchId!)).all()).toHaveLength(1);
    expect(listHabits(ctx).map((h) => `${h.group?.name} ${h.name}`)).toEqual(["Physical Run", "Spiritual Walk", "Spiritual Pray"]);
    arrangeHabits(ctx, [{ groupId: null, ids: [pray.id] }]);
    expect(getHabit(ctx, pray.id)?.groupId).toBeNull();
    expect(() => arrangeHabits(ctx, [{ groupId: 999, ids: [run.id] }])).toThrow("group_not_found");
    expect(() => arrangeHabits(ctx, [{ groupId: null, ids: [run.id, run.id] }])).toThrow("habit_order_mismatch");
  });

  it("keeps a note, and changing the kind starts a new version from today without touching the old one", () => {
    const { ctx, id } = setup();
    const h = createHabit(ctxAt(ctx.db, "2026-12-10T09:00:00Z"), { name: "Read", groupId: id("Academic"), note: "  Any book ", schedule: daily });
    expect(getHabit(ctx, h.id)?.note).toBe("Any book");
    updateHabit(ctx, h.id, { note: "", schedule: { kind: "measured", target: 10, unit: "pages", frequency: "daily" } });
    const versions = ctx.db.select().from(habitVersions).where(eq(habitVersions.habitId, h.id)).all();
    expect(versions.map((v) => [v.effectiveFrom, v.kind])).toEqual([
      ["2026-12-10", "yes_no"],
      ["2026-12-21", "measured"],
    ]);
    expect(getHabit(ctx, h.id)?.note).toBeNull();
    expect(() => updateHabit(ctx, h.id, { groupId: 999 })).toThrow("group_not_found");
  });
});
