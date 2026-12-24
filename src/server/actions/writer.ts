import { eq } from "drizzle-orm";
import type { Db } from "../db";
import * as s from "../db/schema";
import { actions } from "../db/schema";

/** Tables the action service may write. Undo restores rows in these tables only. */
export const TABLES = {
  tasks: s.tasks,
  habit_logs: s.habitLogs,
  workouts: s.workouts,
  workout_sets: s.workoutSets,
  exercises: s.exercises,
  journal_entries: s.journalEntries,
  library_items: s.libraryItems,
  calendar_proposals: s.calendarProposals,
  tags: s.tags,
  habit_groups: s.habitGroups,
  habits: s.habits,
  habit_versions: s.habitVersions,
  habit_pauses: s.habitPauses,
  goals: s.goals,
  milestones: s.milestones,
  task_categories: s.taskCategories,
  workout_routines: s.workoutRoutines,
  library_pages: s.libraryPages,
  library_item_tags: s.libraryItemTags,
  settings: s.settings,
  checkins: s.checkins,
  memories: s.memories,
  workout_plans: s.workoutPlans,
  task_marks: s.taskMarks,
  day_plans: s.dayPlans,
  format_tries: s.formatTries,
} as const;

export type TableName = keyof typeof TABLES;

type Row = Record<string, unknown>;

/** Every service mutation goes through a Writer. A recording writer also logs before and after states. */
export interface Writer {
  readonly db: Db;
  insert(table: TableName, values: Row): Row & { id: number };
  update(table: TableName, id: number, patch: Row): Row & { id: number };
  /** Deletes one row. A recording writer keeps the row so Undo can put it back. */
  delete(table: TableName, id: number): void;
  setTool(tool: string): void;
}

// The table registry is typed loosely on purpose: the writer is generic over tables.
/* eslint-disable @typescript-eslint/no-explicit-any */
function tableOf(name: TableName): any {
  return TABLES[name];
}

export function readRow(db: Db, table: TableName, id: number): (Row & { id: number }) | null {
  const t = tableOf(table);
  return (db.select().from(t).where(eq(t.id, id)).get() as (Row & { id: number }) | undefined) ?? null;
}
/* eslint-enable @typescript-eslint/no-explicit-any */

function plainDelete(db: Db, table: TableName, id: number): void {
  const t = tableOf(table);
  db.delete(t).where(eq(t.id, id)).run();
}

function plainWrite(db: Db, table: TableName, kind: "insert" | "update", values: Row, id?: number) {
  const t = tableOf(table);
  if (kind === "insert") {
    const row = db.insert(t).values(values).returning().get() as Row & { id: number };
    return row;
  }
  db.update(t)
    .set(values)
    .where(eq(t.id, id as number))
    .run();
  const row = readRow(db, table, id as number);
  if (!row) throw new Error(`Row ${table} ${id} not found`);
  return row;
}

export function directWriter(db: Db): Writer {
  return {
    db,
    insert: (table, values) => plainWrite(db, table, "insert", values),
    update: (table, id, patch) => plainWrite(db, table, "update", patch, id),
    delete: (table, id) => plainDelete(db, table, id),
    setTool: () => {},
  };
}

/** Writes and records each change in the given batch, so the batch can be undone. */
export function recordingWriter(db: Db, batchId: () => number): Writer {
  let tool = "unknown";
  return {
    db,
    setTool: (t) => {
      tool = t;
    },
    insert(table, values) {
      const row = plainWrite(db, table, "insert", values);
      db.insert(actions).values({ batchId: batchId(), tool, targetTable: table, targetId: row.id, before: null, after: row }).run();
      return row;
    },
    update(table, id, patch) {
      const before = readRow(db, table, id);
      if (!before) throw new Error(`Row ${table} ${id} not found`);
      const row = plainWrite(db, table, "update", patch, id);
      db.insert(actions).values({ batchId: batchId(), tool, targetTable: table, targetId: id, before, after: row }).run();
      return row;
    },
    delete(table, id) {
      const before = readRow(db, table, id);
      if (!before) return;
      plainDelete(db, table, id);
      db.insert(actions).values({ batchId: batchId(), tool, targetTable: table, targetId: id, before, after: null }).run();
    },
  };
}
