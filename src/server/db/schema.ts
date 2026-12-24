import { sql } from "drizzle-orm";
import { index, integer, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

const id = () => integer("id").primaryKey({ autoIncrement: true });
const createdAt = () =>
  text("created_at")
    .notNull()
    .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`);
const bool = (name: string) => integer(name, { mode: "boolean" });

export const settings = sqliteTable("settings", {
  id: integer("id").primaryKey(),
  passphraseHash: text("passphrase_hash"),
  timezone: text("timezone").notNull().default("UTC"),
  weekStart: integer("week_start").notNull().default(1),
  weightUnit: text("weight_unit", { enum: ["kg", "lb"] }).notNull().default("kg"),
  morningCheckinTime: text("morning_checkin_time").notNull().default("08:00"),
  morningCheckinEnabled: bool("morning_checkin_enabled").notNull().default(true),
  nightCheckinTime: text("night_checkin_time").notNull().default("21:30"),
  nightCheckinEnabled: bool("night_checkin_enabled").notNull().default(true),
  /** The weekly review, on Sunday evening at this time. */
  weeklyReviewTime: text("weekly_review_time").notNull().default("18:00"),
  weeklyReviewEnabled: bool("weekly_review_enabled").notNull().default(true),
  /** How the Tasks page lays out today's tasks. Every format is a view of the same tasks; simple is the page as it was. */
  taskFormat: text("task_format", { enum: ["simple", "outcome", "big3", "o135", "six", "blocks", "boxes"] }).notNull().default("simple"),
  /** The two extras that work with any format. */
  extraToBe: bool("extra_to_be").notNull().default(false),
  extraHardest: bool("extra_hardest").notNull().default(false),
  blockStart: text("block_start").notNull().default("08:00"),
  blockEnd: text("block_end").notNull().default("22:00"),
  blockBufferMinutes: integer("block_buffer_minutes").notNull().default(10),
  selectedCalendars: text("selected_calendars", { mode: "json" }).$type<string[]>().notNull().default(sql`'["primary"]'`),
  isDemo: bool("is_demo").notNull().default(false),
  createdAt: createdAt(),
});

export const sessions = sqliteTable("sessions", {
  id: id(),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: text("expires_at").notNull(),
  createdAt: createdAt(),
});

export const LIFE_AREAS = ["Physical", "Spiritual", "Academic", "Entrepreneurship"] as const;
export type LifeArea = (typeof LIFE_AREAS)[number];

export const goals = sqliteTable("goals", {
  id: id(),
  title: text("title").notNull(),
  area: text("area", { enum: LIFE_AREAS }).notNull(),
  why: text("why").notNull().default(""),
  targetDate: text("target_date"),
  status: text("status", { enum: ["active", "achieved", "dropped"] }).notNull().default("active"),
  createdAt: createdAt(),
});

export const milestones = sqliteTable(
  "milestones",
  {
    id: id(),
    goalId: integer("goal_id")
      .notNull()
      .references(() => goals.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    measure: text("measure").notNull().default(""),
    targetDate: text("target_date"),
    achievedAt: text("achieved_at"),
    position: integer("position").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index("milestones_goal_idx").on(t.goalId)],
);

/** User defined groups for tasks. collapsed is stored so every device opens the Tasks page the same way. */
export const taskCategories = sqliteTable("task_categories", {
  id: id(),
  name: text("name").notNull(),
  position: integer("position").notNull().default(0),
  collapsed: bool("collapsed").notNull().default(false),
  createdAt: createdAt(),
});

export const tasks = sqliteTable(
  "tasks",
  {
    id: id(),
    title: text("title").notNull(),
    milestoneId: integer("milestone_id").references(() => milestones.id, { onDelete: "set null" }),
    /** Cleared or moved by deleteCategory in the same transaction; SQLite cannot add the column with ON DELETE SET NULL. */
    categoryId: integer("category_id").references(() => taskCategories.id),
    /** The user's order within a list; ties fall back to id. New tasks go last. */
    position: integer("position").notNull().default(0),
    scheduledDate: text("scheduled_date").notNull(),
    originalDate: text("original_date").notNull(),
    rolloverCount: integer("rollover_count").notNull().default(0),
    lastRolloverDate: text("last_rollover_date"),
    completedAt: text("completed_at"),
    deletedAt: text("deleted_at"),
    createdAt: createdAt(),
  },
  (t) => [index("tasks_scheduled_idx").on(t.scheduledDate), index("tasks_milestone_idx").on(t.milestoneId)],
);

/** The user's own habit groups, in their order. They began as the four life areas (migration 0007). */
export const habitGroups = sqliteTable("habit_groups", {
  id: id(),
  name: text("name").notNull(),
  position: integer("position").notNull().default(0),
  createdAt: createdAt(),
});

export const habits = sqliteTable(
  "habits",
  {
    id: id(),
    name: text("name").notNull(),
    /** Null puts the habit under No group. Deleting a group moves its habits first, so this never dangles. */
    groupId: integer("group_id").references(() => habitGroups.id),
    /** A short line under the name, the user's own words. */
    note: text("note"),
    status: text("status", { enum: ["active", "archived"] }).notNull().default("active"),
    /** Order across all habits; the page shows them by group, then by this. */
    position: integer("position").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index("habits_group_idx").on(t.groupId)],
);

export const habitVersions = sqliteTable(
  "habit_versions",
  {
    id: id(),
    habitId: integer("habit_id")
      .notNull()
      .references(() => habits.id, { onDelete: "cascade" }),
    effectiveFrom: text("effective_from").notNull(),
    kind: text("kind", { enum: ["yes_no", "measured"] }).notNull(),
    target: real("target"),
    unit: text("unit"),
    frequency: text("frequency", { enum: ["daily", "weekly"] }).notNull(),
    timesPerWeek: integer("times_per_week"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("habit_versions_unique").on(t.habitId, t.effectiveFrom)],
);

export const habitPauses = sqliteTable(
  "habit_pauses",
  {
    id: id(),
    habitId: integer("habit_id")
      .notNull()
      .references(() => habits.id, { onDelete: "cascade" }),
    startDate: text("start_date").notNull(),
    endDate: text("end_date"),
    createdAt: createdAt(),
  },
  (t) => [index("habit_pauses_habit_idx").on(t.habitId)],
);

export const habitLogs = sqliteTable(
  "habit_logs",
  {
    id: id(),
    habitId: integer("habit_id")
      .notNull()
      .references(() => habits.id, { onDelete: "cascade" }),
    date: text("date").notNull(),
    amount: real("amount").notNull(),
    source: text("source", { enum: ["tap", "agent", "manual", "seed"] }).notNull().default("tap"),
    createdAt: createdAt(),
  },
  (t) => [index("habit_logs_habit_date_idx").on(t.habitId, t.date)],
);

export const exercises = sqliteTable("exercises", {
  id: id(),
  name: text("name").notNull().unique(),
  muscleGroup: text("muscle_group", { enum: ["Chest", "Back", "Shoulders", "Arms", "Legs", "Core"] }).notNull(),
  isBodyweight: bool("is_bodyweight").notNull().default(false),
  isCustom: bool("is_custom").notNull().default(false),
  createdAt: createdAt(),
});

/** A workout the user repeats, such as a weekly split day, logged in one step without sets. */
export const workoutRoutines = sqliteTable("workout_routines", {
  id: id(),
  name: text("name").notNull(),
  details: text("details").notNull().default(""),
  /** ISO days it is usually done, Monday 1 to Sunday 7. */
  days: text("days", { mode: "json" }).$type<number[]>().notNull().default(sql`'[]'`),
  position: integer("position").notNull().default(0),
  createdAt: createdAt(),
});

export const workouts = sqliteTable(
  "workouts",
  {
    id: id(),
    date: text("date").notNull(),
    notes: text("notes").notNull().default(""),
    /** The saved workout this was logged from, if any. */
    routineId: integer("routine_id").references(() => workoutRoutines.id, { onDelete: "set null" }),
    /** The saved workout's name when logged, so renaming it later keeps history as it was. */
    title: text("title").notNull().default(""),
    createdAt: createdAt(),
  },
  (t) => [index("workouts_date_idx").on(t.date)],
);

export const workoutSets = sqliteTable(
  "workout_sets",
  {
    id: id(),
    workoutId: integer("workout_id")
      .notNull()
      .references(() => workouts.id, { onDelete: "cascade" }),
    exerciseId: integer("exercise_id")
      .notNull()
      .references(() => exercises.id),
    exercisePosition: integer("exercise_position").notNull(),
    setPosition: integer("set_position").notNull(),
    reps: integer("reps").notNull(),
    weightKg: real("weight_kg").notNull().default(0),
    isWarmup: bool("is_warmup").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index("workout_sets_workout_idx").on(t.workoutId), index("workout_sets_exercise_idx").on(t.exerciseId)],
);

export const journalEntries = sqliteTable(
  "journal_entries",
  {
    id: id(),
    date: text("date").notNull(),
    text: text("text").notNull(),
    sharedWithAgent: bool("shared_with_agent").notNull().default(false),
    updatedAt: text("updated_at"),
    createdAt: createdAt(),
  },
  (t) => [index("journal_date_idx").on(t.date)],
);

export const LIBRARY_TYPES = ["note", "link", "highlight", "pdf"] as const;
export type LibraryType = (typeof LIBRARY_TYPES)[number];

export const libraryItems = sqliteTable("library_items", {
  id: id(),
  type: text("type", { enum: LIBRARY_TYPES }).notNull(),
  title: text("title").notNull(),
  body: text("body").notNull().default(""),
  url: text("url"),
  author: text("author"),
  /** Book for a highlight, course or topic for a PDF, site name for a link. */
  source: text("source"),
  /** Reason for saving a link, or a comment on a highlight. */
  comment: text("comment"),
  area: text("area", { enum: LIFE_AREAS }),
  goalId: integer("goal_id").references(() => goals.id, { onDelete: "set null" }),
  filePath: text("file_path"),
  status: text("status", { enum: ["ok", "unreadable", "no_text"] }).notNull().default("ok"),
  statusDetail: text("status_detail"),
  lastResurfacedOn: text("last_resurfaced_on"),
  resurfacingWeight: real("resurfacing_weight").notNull().default(1),
  createdAt: createdAt(),
});

export const libraryPages = sqliteTable(
  "library_pages",
  {
    id: id(),
    itemId: integer("item_id")
      .notNull()
      .references(() => libraryItems.id, { onDelete: "cascade" }),
    pageNumber: integer("page_number").notNull(),
    text: text("text").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("library_pages_item_idx").on(t.itemId)],
);

export const tags = sqliteTable("tags", {
  id: id(),
  name: text("name").notNull().unique(),
  createdAt: createdAt(),
});

/** Has its own id so the action service can record and undo a link like any other row. */
export const libraryItemTags = sqliteTable(
  "library_item_tags",
  {
    id: id(),
    itemId: integer("item_id")
      .notNull()
      .references(() => libraryItems.id, { onDelete: "cascade" }),
    tagId: integer("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("library_item_tags_pair").on(t.itemId, t.tagId)],
);

export const whoopDays = sqliteTable("whoop_days", {
  id: id(),
  date: text("date").notNull().unique(),
  sleepMinutes: real("sleep_minutes"),
  sleepPerformance: real("sleep_performance"),
  hrvMs: real("hrv_ms"),
  restingHr: real("resting_hr"),
  strain: real("strain"),
  /** scored when every value present was scored, otherwise pending or unscorable. */
  scoreState: text("score_state").notNull().default("scored"),
  updatedAt: text("updated_at"),
  createdAt: createdAt(),
});

export const calendarProposals = sqliteTable("calendar_proposals", {
  id: id(),
  taskId: integer("task_id").references(() => tasks.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  startAt: text("start_at").notNull(),
  endAt: text("end_at").notNull(),
  status: text("status", { enum: ["pending", "approved", "dismissed"] }).notNull().default("pending"),
  calendarId: text("calendar_id").notNull().default("primary"),
  googleEventId: text("google_event_id"),
  approvedAt: text("approved_at"),
  createdAt: createdAt(),
});

export const oauthTokens = sqliteTable("oauth_tokens", {
  id: id(),
  provider: text("provider", { enum: ["google", "whoop"] }).notNull().unique(),
  accessTokenEnc: text("access_token_enc").notNull(),
  refreshTokenEnc: text("refresh_token_enc"),
  expiresAt: text("expires_at").notNull(),
  scope: text("scope"),
  updatedAt: text("updated_at"),
  createdAt: createdAt(),
});

export const integrationStatus = sqliteTable("integration_status", {
  id: id(),
  provider: text("provider").notNull().unique(),
  lastSuccessAt: text("last_success_at"),
  lastErrorAt: text("last_error_at"),
  lastError: text("last_error"),
  createdAt: createdAt(),
});

export const actionBatches = sqliteTable("action_batches", {
  id: id(),
  /** Omitted for journal entries. */
  transcript: text("transcript"),
  /** app: the user's own taps and forms; the others are the agent. */
  source: text("source", { enum: ["voice", "text", "checkin", "app"] }).notNull(),
  summary: text("summary", { mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
  undoneAt: text("undone_at"),
  createdAt: createdAt(),
});

export const actions = sqliteTable(
  "actions",
  {
    id: id(),
    batchId: integer("batch_id")
      .notNull()
      .references(() => actionBatches.id, { onDelete: "cascade" }),
    tool: text("tool").notNull(),
    targetTable: text("target_table").notNull(),
    targetId: integer("target_id").notNull(),
    before: text("before", { mode: "json" }).$type<Record<string, unknown> | null>(),
    after: text("after", { mode: "json" }).$type<Record<string, unknown> | null>(),
    undoneAt: text("undone_at"),
    createdAt: createdAt(),
  },
  (t) => [index("actions_batch_idx").on(t.batchId)],
);

/**
 * A delete or bulk change Ember asked for and the person has not confirmed yet.
 * Only the confirm route runs it; no agent tool can resolve one. Expires after 10 minutes.
 */
export const pendingActions = sqliteTable("pending_actions", {
  id: id(),
  tool: text("tool").notNull(),
  input: text("input", { mode: "json" }).$type<Record<string, unknown>>().notNull(),
  /** The question shown on the confirm card. */
  prompt: text("prompt").notNull(),
  /** The message that led to it, for the undo batch. */
  transcript: text("transcript"),
  createdAt: createdAt(),
});

export const checkins = sqliteTable(
  "checkins",
  {
    id: id(),
    kind: text("kind", { enum: ["morning", "night"] }).notNull(),
    date: text("date").notNull(),
    content: text("content", { mode: "json" }).$type<CheckinContent>().notNull(),
    completedAt: text("completed_at"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("checkins_kind_date").on(t.kind, t.date)],
);

export interface CheckinContent {
  source: "model" | "template";
  lines: string[];
  avoidanceTaskIds: number[];
  /** The morning brief laid out as reply blocks; numbers are filled in by code. Older check ins have only lines. */
  blocks?: import("@/domain/replyBlocks").ReplyBlock[];
}

export const pushSubscriptions = sqliteTable("push_subscriptions", {
  id: id(),
  endpoint: text("endpoint").notNull().unique(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  createdAt: createdAt(),
});

export const jobRuns = sqliteTable("job_runs", {
  id: id(),
  job: text("job").notNull(),
  runKey: text("run_key").notNull().unique(),
  status: text("status", { enum: ["running", "done", "failed"] }).notNull().default("running"),
  error: text("error"),
  finishedAt: text("finished_at"),
  createdAt: createdAt(),
});

export const MEMORY_TOPICS = ["routine", "preference", "goal", "people", "other"] as const;
export type MemoryTopic = (typeof MEMORY_TOPICS)[number];

/** Short lasting facts Ember keeps about the person, shown and edited on What Ember knows. Never journal text or health numbers. */
export const memories = sqliteTable("memories", {
  id: id(),
  text: text("text").notNull(),
  topic: text("topic", { enum: MEMORY_TOPICS }).notNull().default("other"),
  /** Who wrote it: Ember from a chat, or the person on the page. */
  source: text("source", { enum: ["ember", "user"] }).notNull(),
  createdAt: createdAt(),
  updatedAt: text("updated_at"),
});

/** A workout changed for one day, such as a lighter session when sore. Shown on Train for that day; the saved workout itself stays as it is. */
export const workoutPlans = sqliteTable(
  "workout_plans",
  {
    id: id(),
    date: text("date").notNull(),
    /** The saved workout it changes for that day, or none for a workout planned on its own. */
    routineId: integer("routine_id").references(() => workoutRoutines.id, { onDelete: "cascade" }),
    details: text("details").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("workout_plans_date_idx").on(t.date)],
);

/**
 * Where a task sits in one list format, for one day. Formats never write to tasks: they only save these marks, so
 * switching formats can't lose or change a task. A mark set on another day counts as not placed, and a deleted task's
 * marks go with it.
 */
export const taskMarks = sqliteTable(
  "task_marks",
  {
    id: id(),
    taskId: integer("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    format: text("format", { enum: ["outcome", "big3", "o135", "six", "blocks", "boxes"] }).notNull(),
    /** The section within the format, such as big3 or quick for Big 3 and quick wins. */
    spot: text("spot").notNull(),
    /** Order within the spot; Six in order ranks by it. */
    rank: integer("rank").notNull().default(0),
    /** The local day the mark was set for. */
    date: text("date").notNull(),
    /** Day blocks only: the start, as HH:MM local time, and the length. */
    startAt: text("start_at"),
    minutes: integer("minutes"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("task_marks_task_format_idx").on(t.taskId, t.format), index("task_marks_date_idx").on(t.date)],
);

/** One day's plan around the list: the To be words, the Outcome list's result and why, and the hardest task. */
export const dayPlans = sqliteTable("day_plans", {
  id: id(),
  date: text("date").notNull().unique(),
  toBe: text("to_be"),
  outcome: text("outcome"),
  outcomeWhy: text("outcome_why"),
  goalId: integer("goal_id").references(() => goals.id, { onDelete: "set null" }),
  hardestTaskId: integer("hardest_task_id").references(() => tasks.id, { onDelete: "set null" }),
  createdAt: createdAt(),
});

/** A 7 day try of a format, and how it felt at the end. */
export const formatTries = sqliteTable("format_tries", {
  id: id(),
  format: text("format", { enum: ["simple", "outcome", "big3", "o135", "six", "blocks", "boxes"] }).notNull(),
  /** The format in use before the try, for Go back. */
  previousFormat: text("previous_format", { enum: ["simple", "outcome", "big3", "o135", "six", "blocks", "boxes"] }).notNull(),
  startDate: text("start_date").notNull(),
  /** The last day of the try, six days after the start. */
  endDate: text("end_date").notNull(),
  status: text("status", { enum: ["active", "finished", "stopped"] }).notNull().default("active"),
  feeling: text("feeling", { enum: ["good", "okay", "hard"] }),
  note: text("note"),
  decision: text("decision", { enum: ["keep", "back", "another"] }),
  createdAt: createdAt(),
});
