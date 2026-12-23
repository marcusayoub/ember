// Ember's journal, library, train, health and settings tools. Each calls the same service its page calls.
import { act, card, when } from "../cards";
import { z } from "zod";
import { copy, formatWeekdays } from "@/copy";
import { formatDate } from "@/domain/dates";
import { MUSCLE_GROUPS } from "@/domain/training";
import type { Ctx } from "@/server/clock";
import { getWhoop } from "@/integrations/registry";
import { hasTokens } from "@/integrations/tokens";
import { syncWhoop } from "@/server/services/health";
import { deleteLibraryItem, listLibraryItems, rateResurfaced, updateLibraryItem } from "@/server/services/library";
import { createRoutine, deleteRoutine, listRoutines, updateRoutine } from "@/server/services/routines";
import { createExercise, deleteWorkout, listWorkouts } from "@/server/services/workouts";
import { updateSettings, type SettingsUpdate } from "@/server/settings";
import { addPrivateJournalEntry } from "../journalAccess";
import { dateField, defineTool, parseDate, pick, registerTool, type AgentTool } from "../tools";

const WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const;
const weekday = z.enum(WEEKDAYS);
const dayNumbers = (days: Array<(typeof WEEKDAYS)[number]>) => days.map((d) => WEEKDAYS.indexOf(d) + 1);

// Journal

const addJournalEntry = defineTool({
  name: "add_journal_entry",
  description:
    "Save a journal entry in the person's own words. It is always private: you cannot read it back, share it, edit it or delete it. Use it only when they ask you to journal something.",
  writes: true,
  schema: z.object({ text: z.string().min(1).max(50_000).describe("Their words, as they said them"), date: dateField }),
  run(input, { ctx, writer }) {
    const date = parseDate(ctx, input.date);
    if (!date || date > ctx.today) return { question: copy.ask.badDate };
    addPrivateJournalEntry(ctx, { text: input.text, date }, writer);
    return { summary: copy.agent.journalSaved, card: card("journal", act.journal, copy.ember.cards.privateEntry, { detail: when(ctx, date) }) };
  },
});

// Library

function libraryList(ctx: Ctx) {
  return listLibraryItems(ctx, { limit: 1000 }).map((i) => ({ ...i, name: i.title }));
}

const rateLibraryItem = defineTool({
  name: "rate_library_item",
  description: "Mark a library item as useful, so it comes back more often, or as less useful, so it comes back less often.",
  writes: true,
  schema: z.object({ item: z.string().min(1).max(300).describe("Title of the library item"), rating: z.enum(["useful", "less"]) }),
  run(input, { ctx, writer }) {
    const p = pick("library item", input.item, libraryList(ctx));
    if ("question" in p) return p;
    rateResurfaced(ctx, p.item.id, input.rating, writer);
    return {
      summary: input.rating === "useful" ? copy.saved.libraryUseful(p.item.title) : copy.saved.libraryLess(p.item.title),
      card: card("library", input.rating === "useful" ? act.libraryUseful : act.libraryLess, p.item.title, { id: p.item.id }),
    };
  },
});

const updateLibraryItemTool = defineTool({
  name: "update_library_item",
  description: "Change a library item's title, author, comment or note text. Give only what changes. Saved sources such as web pages and PDFs keep their text.",
  writes: true,
  schema: z.object({
    item: z.string().min(1).max(300),
    title: z.string().min(1).max(300).optional(),
    author: z.string().max(200).optional(),
    comment: z.string().max(5000).optional(),
    note_text: z.string().max(20_000).optional().describe("Only for a note the person wrote"),
  }),
  run(input, { ctx, writer }) {
    const p = pick("library item", input.item, libraryList(ctx));
    if ("question" in p) return p;
    if (input.note_text !== undefined && p.item.type !== "note") return { question: copy.ask.onlyNotes };
    if ([input.title, input.author, input.comment, input.note_text].every((v) => v === undefined)) return { question: copy.ask.whatToChange };
    updateLibraryItem(ctx, p.item.id, { title: input.title, author: input.author, comment: input.comment, body: input.note_text }, writer);
    return { summary: copy.saved.libraryUpdated(input.title?.trim() || p.item.title), card: card("library", act.libraryUpdated, input.title?.trim() || p.item.title, { id: p.item.id }) };
  },
});

const deleteLibraryItemTool = defineTool({
  name: "delete_library_item",
  description: "Delete a library item. The person sees a confirm card first.",
  writes: true,
  schema: z.object({ item: z.string().min(1).max(300) }),
  confirm(input, ctx) {
    const p = pick("library item", input.item, libraryList(ctx));
    if ("question" in p) return p;
    return { prompt: copy.ember.confirm.deleteLibraryItem(p.item.title) };
  },
  run(input, { ctx, writer }) {
    const p = pick("library item", input.item, libraryList(ctx));
    if ("question" in p) return p;
    // The stored file stays on disk so Undo can bring the item back whole.
    deleteLibraryItem(ctx, p.item.id, writer);
    return { summary: copy.saved.libraryDeleted(p.item.title), card: card("library", act.libraryDeleted, p.item.title, { removed: true }) };
  },
});

// Train

const createExerciseTool = defineTool({
  name: "create_exercise",
  description: "Add an exercise to the person's exercise list, so it can be logged.",
  writes: true,
  schema: z.object({ name: z.string().min(1).max(100), muscle_group: z.enum(MUSCLE_GROUPS), bodyweight: z.boolean().optional() }),
  run(input, { ctx, writer }) {
    const e = createExercise(ctx, { name: input.name, muscleGroup: input.muscle_group, isBodyweight: input.bodyweight ?? false }, writer);
    return { summary: copy.saved.exerciseCreated(e.name), card: card("exercise", act.exerciseCreated, e.name) };
  },
});

function routineList(ctx: Ctx) {
  return listRoutines(ctx);
}

const createSavedWorkout = defineTool({
  name: "create_saved_workout",
  description: "Create a saved workout: a routine the person repeats, with optional details and the weekdays they usually do it.",
  writes: true,
  schema: z.object({ name: z.string().min(1).max(80), details: z.string().max(4000).optional(), days: z.array(weekday).max(7).optional() }),
  run(input, { ctx, writer }) {
    const r = createRoutine(ctx, { name: input.name, details: input.details ?? "", days: dayNumbers(input.days ?? []) }, writer);
    return { summary: copy.saved.routineCreated(r.name, formatWeekdays(r.days)), card: card("routine", act.routineCreated, r.name, { id: r.id, detail: formatWeekdays(r.days) }) };
  },
});

const updateSavedWorkout = defineTool({
  name: "update_saved_workout",
  description:
    "Change a saved workout's name, details or usual weekdays (its schedule). Give only what changes. details replaces all of its details; to add exercises and keep the rest, use add instead. An empty days list clears its schedule, so it is planned on no day.",
  writes: true,
  schema: z.object({
    workout: z.string().min(1).max(80),
    name: z.string().min(1).max(80).optional(),
    details: z.string().max(4000).optional(),
    add: z.string().max(1000).optional().describe("Lines added at the end of its details, such as Face pulls 3 x 15, keeping what is there"),
    days: z.array(weekday).max(7).optional(),
  }),
  run(input, { ctx, writer }) {
    const p = pick("saved workout", input.workout, routineList(ctx));
    if ("question" in p) return p;
    if (input.name === undefined && input.details === undefined && input.add === undefined && input.days === undefined) return { question: copy.ask.whatToChange };
    const r = p.item;
    const base = input.details ?? r.details;
    const details = input.add?.trim() ? [base.trimEnd(), input.add.trim()].filter(Boolean).join("\n") : base;
    updateRoutine(ctx, r.id, { name: input.name ?? r.name, details, days: input.days ? dayNumbers(input.days) : r.days }, writer);
    return { summary: copy.saved.routineUpdated(input.name?.trim() || r.name), card: card("routine", act.routineUpdated, input.name?.trim() || r.name, { id: r.id }) };
  },
});

const deleteSavedWorkout = defineTool({
  name: "delete_saved_workout",
  description: "Delete a saved workout. Workouts already logged keep their date and sets. The person sees a confirm card first.",
  writes: true,
  schema: z.object({ workout: z.string().min(1).max(80) }),
  confirm(input, ctx) {
    const p = pick("saved workout", input.workout, routineList(ctx));
    if ("question" in p) return p;
    return { prompt: copy.ember.confirm.deleteRoutine(p.item.name) };
  },
  run(input, { ctx, writer }) {
    const p = pick("saved workout", input.workout, routineList(ctx));
    if ("question" in p) return p;
    deleteRoutine(ctx, p.item.id, writer);
    return { summary: copy.saved.routineDeleted(p.item.name), card: card("routine", act.routineDeleted, p.item.name, { removed: true }) };
  },
});

const deleteWorkoutSchema = z.object({
  date: z.string().min(1).max(20).describe("YYYY-MM-DD, today or yesterday"),
  saved_workout: z.string().max(80).optional().describe("Only when two workouts were logged that day"),
});

function findWorkout(ctx: Ctx, input: z.infer<typeof deleteWorkoutSchema>) {
  const date = parseDate(ctx, input.date);
  if (!date) return { question: copy.ask.badDate };
  const list = listWorkouts(ctx, { date });
  if (list.length === 0) return { question: copy.ask.noWorkoutThatDay(formatDate(date)) };
  if (list.length === 1) return { workout: list[0]!, date };
  const named = list.map((w) => ({ ...w, name: w.title || copy.train.workout }));
  if (!input.saved_workout) return { question: copy.ask.which("workout", named[0]!.name, named[1]!.name) };
  const p = pick("workout", input.saved_workout, named);
  if ("question" in p) return p;
  return { workout: p.item, date };
}

const deleteWorkoutTool = defineTool({
  name: "delete_workout",
  description: "Delete a logged workout and its sets. The person sees a confirm card first.",
  writes: true,
  schema: deleteWorkoutSchema,
  confirm(input, ctx) {
    const f = findWorkout(ctx, input);
    if ("question" in f) return f;
    const sets = f.workout.exercises.reduce((a, e) => a + e.sets.length, 0);
    return { prompt: copy.ember.confirm.deleteWorkout(formatDate(f.date), sets) };
  },
  run(input, { ctx, writer }) {
    const f = findWorkout(ctx, input);
    if ("question" in f) return f;
    deleteWorkout(ctx, f.workout.id, writer);
    return { summary: copy.saved.workoutDeleted(formatDate(f.date)), card: card("workout", act.workoutDeleted, f.workout.title || copy.train.workout, { removed: true, detail: when(ctx, f.date) }) };
  },
});

const syncWhoopTool = defineTool({
  name: "sync_whoop",
  description: "Fetch the latest sleep, recovery and strain from Whoop.",
  writes: true,
  async: true,
  schema: z.object({}),
  async run(_input, { ctx }) {
    if (!getWhoop() || !hasTokens(ctx.db, "whoop")) return { question: copy.ask.whoopNotConnected };
    try {
      const days = await syncWhoop(ctx);
      return { summary: copy.saved.whoopSynced(days), card: card("health", act.whoopSynced, copy.ember.cards.whoop, { detail: copy.ember.cards.days(days) }) };
    } catch {
      return { question: copy.ask.whoopFailed };
    }
  },
});

// Settings

const settingsSchema = z.object({
  weight_unit: z.enum(["kg", "lb"]).optional(),
  week_start: weekday.optional(),
  timezone: z.string().max(60).optional().describe("IANA time zone such as Europe/London"),
  morning_checkin_time: z.string().max(5).optional().describe("HH:MM, 24 hour"),
  morning_checkin_enabled: z.boolean().optional(),
  night_checkin_time: z.string().max(5).optional().describe("HH:MM, 24 hour"),
  night_checkin_enabled: z.boolean().optional(),
  weekly_review_time: z.string().max(5).optional().describe("HH:MM, 24 hour, on Sundays"),
  weekly_review_enabled: z.boolean().optional(),
});

function settingsPatch(input: z.infer<typeof settingsSchema>): { patch: SettingsUpdate; lines: string[] } | { question: string } {
  const patch: SettingsUpdate = {};
  const lines: string[] = [];
  const s = copy.ember.settingNames;
  if (input.weight_unit) {
    patch.weightUnit = input.weight_unit;
    lines.push(s.weightUnit(input.weight_unit));
  }
  if (input.week_start) {
    patch.weekStart = WEEKDAYS.indexOf(input.week_start) + 1;
    lines.push(s.weekStart(copy.train.weekday(patch.weekStart)));
  }
  if (input.timezone) {
    patch.timezone = input.timezone;
    lines.push(s.timezone(input.timezone));
  }
  if (input.morning_checkin_time) {
    patch.morningCheckinTime = input.morning_checkin_time;
    lines.push(s.morningTime(input.morning_checkin_time));
  }
  if (input.morning_checkin_enabled !== undefined) {
    patch.morningCheckinEnabled = input.morning_checkin_enabled;
    lines.push(s.morningOn(input.morning_checkin_enabled));
  }
  if (input.night_checkin_time) {
    patch.nightCheckinTime = input.night_checkin_time;
    lines.push(s.nightTime(input.night_checkin_time));
  }
  if (input.night_checkin_enabled !== undefined) {
    patch.nightCheckinEnabled = input.night_checkin_enabled;
    lines.push(s.nightOn(input.night_checkin_enabled));
  }
  if (input.weekly_review_time) {
    patch.weeklyReviewTime = input.weekly_review_time;
    lines.push(s.reviewTime(input.weekly_review_time));
  }
  if (input.weekly_review_enabled !== undefined) {
    patch.weeklyReviewEnabled = input.weekly_review_enabled;
    lines.push(s.reviewOn(input.weekly_review_enabled));
  }
  if (lines.length === 0) return { question: copy.ask.whatToChange };
  return { patch, lines };
}

const updateSettingsTool = defineTool({
  name: "update_settings",
  description: "Change the person's settings: weight unit, week start, time zone, check in times, the Sunday weekly review time, and whether each is on. The person can undo it from your reply.",
  writes: true,
  schema: settingsSchema,
  run(input, { ctx, writer }) {
    const p = settingsPatch(input);
    if ("question" in p) return p;
    try {
      updateSettings(ctx.db, p.patch, writer);
    } catch {
      return { question: copy.ask.badSetting };
    }
    return { summary: copy.saved.settingsUpdated(p.lines), card: card("settings", act.settingsUpdated, copy.ember.cards.settings, { detail: p.lines.join(", ") }) };
  },
});

for (const t of [
  addJournalEntry,
  rateLibraryItem,
  updateLibraryItemTool,
  deleteLibraryItemTool,
  createExerciseTool,
  createSavedWorkout,
  updateSavedWorkout,
  deleteSavedWorkout,
  deleteWorkoutTool,
  syncWhoopTool,
  updateSettingsTool,
]) {
  registerTool(t as unknown as AgentTool);
}
