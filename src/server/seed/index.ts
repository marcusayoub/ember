import { eq, sql } from "drizzle-orm";
import { addDays, dayOfWeek, localDate } from "@/domain/dates";
import type { Db } from "../db";
import * as s from "../db/schema";
import { ensureExerciseCatalog } from "../services/exerciseCatalog";
import { getSettings } from "../settings";

/** Deterministic random numbers, so the demo data is the same every time. */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const DEMO_DAYS = 120;
const CONTENT_TABLES = [
  s.habits,
  s.goals,
  s.tasks,
  s.workouts,
  s.journalEntries,
  s.libraryItems,
  s.whoopDays,
] as const;

export class SeedRefused extends Error {}

function hasContent(db: Db): boolean {
  return CONTENT_TABLES.some((t) => (db.select({ n: sql<number>`count(*)` }).from(t).get()?.n ?? 0) > 0);
}

function wipeContent(db: Db) {
  db.$client.exec(`
    DELETE FROM actions; DELETE FROM action_batches; DELETE FROM checkins; DELETE FROM calendar_proposals;
    DELETE FROM library_fts; DELETE FROM library_item_tags; DELETE FROM tags; DELETE FROM library_pages; DELETE FROM library_items;
    DELETE FROM workout_sets; DELETE FROM workouts; DELETE FROM journal_entries; DELETE FROM whoop_days;
    DELETE FROM habit_logs; DELETE FROM habit_pauses; DELETE FROM habit_versions; DELETE FROM habits; DELETE FROM habit_groups;
    DELETE FROM tasks; DELETE FROM milestones; DELETE FROM goals; DELETE FROM job_runs;
  `);
}

export interface SeedExtras {
  library?: (db: Db, today: string, rand: () => number) => void;
}

/**
 * Fills the database with about 120 days of believable demo data ending today.
 * Refuses to touch a database that holds real (non demo) data.
 */
export function seedDemo(db: Db, now: Date, extras: SeedExtras = {}) {
  const settings = getSettings(db);
  if (hasContent(db) && !settings.isDemo) {
    throw new SeedRefused("This database already contains data that is not demo data. Refusing to seed.");
  }
  const rand = mulberry32(20261218);
  const today = localDate(now, settings.timezone);
  const start = addDays(today, -(DEMO_DAYS - 1));
  const dayAt = (i: number) => addDays(start, i);
  const iso = (date: string, hour = 9) => `${date}T${String(hour).padStart(2, "0")}:00:00.000Z`;

  db.transaction(() => {
    wipeContent(db);
    db.update(s.settings).set({ isDemo: true }).where(eq(s.settings.id, 1)).run();
    ensureExerciseCatalog(db);

    // Habits
    const groups = new Map(
      ["Physical", "Spiritual", "Entrepreneurship", "Academic"].map((name, position) => [name, db.insert(s.habitGroups).values({ name, position }).returning().get().id]),
    );
    const habit = (name: string, group: string, position: number, note: string | null = null) =>
      db.insert(s.habits).values({ name, groupId: groups.get(group)!, note, position, createdAt: iso(start) }).returning().get();
    const run = habit("Run", "Physical", 0);
    const reading = habit("Reading", "Academic", 1);
    const pray = habit("Morning prayer", "Spiritual", 2, "Before the phone");
    const deep = habit("Deep work", "Entrepreneurship", 3);
    const stretch = habit("Stretch", "Physical", 4);

    db.insert(s.habitVersions)
      .values([
        { habitId: run.id, effectiveFrom: start, kind: "yes_no", frequency: "weekly", timesPerWeek: 3 },
        { habitId: reading.id, effectiveFrom: start, kind: "measured", target: 20, unit: "pages", frequency: "daily" },
        { habitId: pray.id, effectiveFrom: start, kind: "yes_no", frequency: "daily" },
        { habitId: deep.id, effectiveFrom: start, kind: "measured", target: 60, unit: "minutes", frequency: "daily" },
        { habitId: deep.id, effectiveFrom: dayAt(60), kind: "measured", target: 90, unit: "minutes", frequency: "daily" },
        { habitId: stretch.id, effectiveFrom: start, kind: "yes_no", frequency: "daily" },
      ])
      .run();
    db.insert(s.habitPauses).values({ habitId: stretch.id, startDate: dayAt(70), endDate: dayAt(79) }).run();

    const logs: Array<typeof s.habitLogs.$inferInsert> = [];
    const readingDays = new Set<string>();
    const runDays = new Set<string>();
    for (let i = 0; i < DEMO_DAYS; i++) {
      const d = dayAt(i);
      const isToday = d === today;
      // Run: three times most weeks, with a missed week mid way
      const dow = dayOfWeek(d);
      if ([1, 3, 6].includes(dow) && !(i >= 40 && i < 47) && !isToday) {
        logs.push({ habitId: run.id, date: d, amount: 1, source: "seed" });
        runDays.add(d);
      }
      // Reading: often done, broken streak 5 days ago, partial today
      if (isToday) logs.push({ habitId: reading.id, date: d, amount: 12, source: "seed" });
      else if (i !== DEMO_DAYS - 6 && rand() < 0.62) {
        logs.push({ habitId: reading.id, date: d, amount: 20 + Math.floor(rand() * 15), source: "seed" });
        readingDays.add(d);
      } else if (rand() < 0.3) logs.push({ habitId: reading.id, date: d, amount: 5 + Math.floor(rand() * 10), source: "seed" });
      // Prayer: long active streak since day 52
      if (i >= 52 || rand() < 0.75) logs.push({ habitId: pray.id, date: d, amount: 1, source: "seed" });
      // Deep work: amounts around the target
      if (!isToday && rand() < 0.7) logs.push({ habitId: deep.id, date: d, amount: i >= 60 ? 80 + Math.floor(rand() * 40) : 55 + Math.floor(rand() * 20), source: "seed" });
      // Stretch: patchy, paused for ten days
      if (!isToday && (i < 70 || i > 79) && rand() < 0.55) logs.push({ habitId: stretch.id, date: d, amount: 1, source: "seed" });
    }
    db.insert(s.habitLogs).values(logs).run();

    // Goals, milestones, tasks
    const goal = (title: string, area: s.LifeArea, why: string, target: string) =>
      db.insert(s.goals).values({ title, area, why, targetDate: target, createdAt: iso(start) }).returning().get();
    const ms = (goalId: number, title: string, measure: string, target: string, achieved: string | null, position: number) =>
      db.insert(s.milestones).values({ goalId, title, measure, targetDate: target, achievedAt: achieved ? iso(achieved, 18) : null, position }).returning().get();

    const biz = goal("Launch the consulting business", "Entrepreneurship", "Own my time and build something that lasts", addDays(today, 180));
    const bizLanding = ms(biz.id, "Ship the landing page", "Live with a booking form", addDays(today, -20), addDays(today, -22), 0);
    const bizClients = ms(biz.id, "Sign three paying clients", "Three signed contracts", addDays(today, 25), null, 1);
    ms(biz.id, "Reach steady monthly revenue", "Two months in a row above target", addDays(today, 120), null, 2);

    const half = goal("Run a half marathon", "Physical", "Prove I can commit to a long build", addDays(today, 90));
    ms(half.id, "Run 10 km without stopping", "One continuous 10 km run", addDays(today, -30), addDays(today, -33), 0);
    const half16 = ms(half.id, "Run 16 km", "One continuous 16 km run", addDays(today, 30), null, 1);
    ms(half.id, "Race day", "Finish the race", addDays(today, 90), null, 2);

    const stats = goal("Finish the statistics course", "Academic", "Make better decisions with data", addDays(today, 60));
    const statsModules = ms(stats.id, "Complete modules 1 to 4", "Four modules marked complete", addDays(today, 12), null, 0);
    ms(stats.id, "Pass the final exam", "Score above 70%", addDays(today, 60), null, 1);

    const linkable = [bizLanding.id, bizClients.id, half16.id, statsModules.id];
    const chores = ["Groceries", "Reply to emails", "Pay rent", "Call the dentist", "Clean the flat", "Book flights", "Renew passport"];
    const work = ["Draft proposal", "Outreach to five leads", "Long run plan", "Watch lecture", "Problem set", "Update portfolio", "Interval session plan"];
    const taskRows: Array<typeof s.tasks.$inferInsert> = [];
    for (let i = 0; i < DEMO_DAYS - 1; i++) {
      const d = dayAt(i);
      const n = 1 + Math.floor(rand() * 3);
      for (let k = 0; k < n; k++) {
        const linked = rand() < 0.55;
        const title = linked ? work[Math.floor(rand() * work.length)] : chores[Math.floor(rand() * chores.length)];
        taskRows.push({
          title: title ?? "Task",
          scheduledDate: d,
          originalDate: d,
          milestoneId: linked ? (linkable[Math.floor(rand() * linkable.length)] ?? null) : null,
          completedAt: iso(d, 17),
          createdAt: iso(d, 8),
        });
      }
    }
    // Today: five tasks, one avoided for four days
    taskRows.push(
      { title: "Send proposal to Northwind", scheduledDate: today, originalDate: today, milestoneId: bizClients.id, createdAt: iso(today, 7) },
      { title: "Statistics module 3 quiz", scheduledDate: today, originalDate: today, milestoneId: statsModules.id, createdAt: iso(today, 7) },
      { title: "File expense receipts", scheduledDate: today, originalDate: addDays(today, -4), rolloverCount: 4, lastRolloverDate: today, createdAt: iso(addDays(today, -4), 7) },
      { title: "Plan the 14 km long run", scheduledDate: today, originalDate: addDays(today, -1), rolloverCount: 1, lastRolloverDate: today, milestoneId: half16.id, createdAt: iso(addDays(today, -1), 7) },
      { title: "Buy groceries", scheduledDate: today, originalDate: today, createdAt: iso(today, 7) },
    );
    // Today's tasks go into the starting categories from the migration, by name.
    const categoryId = (name: string) => db.select().from(s.taskCategories).all().find((c) => c.name === name)?.id ?? null;
    const categoryOf: Record<string, string> = {
      "Send proposal to Northwind": "Entrepreneurship / Career",
      "Statistics module 3 quiz": "Academics",
      "File expense receipts": "Life",
      "Plan the 14 km long run": "Life",
      "Buy groceries": "Life",
    };
    for (const row of taskRows) if (row.scheduledDate === today && categoryOf[row.title]) row.categoryId = categoryId(categoryOf[row.title]!);
    db.insert(s.tasks).values(taskRows).run();

    // Workouts with gradual progress
    const exerciseId = (name: string) => db.select().from(s.exercises).where(eq(s.exercises.name, name)).get()?.id ?? 0;
    const plans: Array<Array<[string, number, number, number]>> = [
      [["Bench press", 70, 85, 5], ["Overhead press", 40, 47.5, 6], ["Triceps pushdown", 25, 32, 10], ["Lateral raise", 8, 11, 12]],
      [["Deadlift", 120, 145, 5], ["Barbell row", 60, 72.5, 8], ["Pull up", 0, 0, 8], ["Barbell curl", 30, 37.5, 10]],
      [["Back squat", 90, 112.5, 5], ["Romanian deadlift", 80, 95, 8], ["Walking lunge", 16, 22, 10], ["Plank", 0, 0, 1], ["Hanging leg raise", 0, 0, 10]],
    ];
    let session = 0;
    for (let i = 0; i < DEMO_DAYS; i++) {
      const d = dayAt(i);
      if (![2, 4, 5].includes(dayOfWeek(d)) || rand() < 0.12 || d === today) continue;
      const progress = i / DEMO_DAYS;
      const w = db.insert(s.workouts).values({ date: d, notes: "", createdAt: iso(d, 18) }).returning().get();
      const plan = plans[session % plans.length] ?? [];
      session++;
      plan.forEach(([name, from, to, reps], exPos) => {
        const exId = exerciseId(name);
        const top = Math.round((from + (to - from) * progress) / 2.5) * 2.5;
        const sets: Array<typeof s.workoutSets.$inferInsert> = [];
        if (top > 40) sets.push({ workoutId: w.id, exerciseId: exId, exercisePosition: exPos, setPosition: 0, reps: 8, weightKg: Math.round(top * 0.5), isWarmup: true });
        const bodyweightReps = name === "Plank" ? 1 : reps + Math.floor(progress * 4);
        for (let k = 0; k < 3; k++) {
          sets.push({
            workoutId: w.id,
            exerciseId: exId,
            exercisePosition: exPos,
            setPosition: sets.length,
            reps: top === 0 ? bodyweightReps - (k === 2 ? 1 : 0) : reps,
            weightKg: top,
            isWarmup: false,
          });
        }
        db.insert(s.workoutSets).values(sets).run();
      });
    }

    // Whoop days: reading tends to precede better sleep; running raises strain
    const whoop: Array<typeof s.whoopDays.$inferInsert> = [];
    for (let i = 0; i < DEMO_DAYS; i++) {
      const d = dayAt(i);
      const prev = addDays(d, -1);
      const unscored = rand() < 0.04;
      const sleep = 405 + (readingDays.has(prev) ? 28 : 0) + Math.floor(rand() * 50) - 25;
      whoop.push({
        date: d,
        sleepMinutes: unscored ? null : sleep,
        sleepPerformance: unscored ? null : Math.min(100, Math.round((sleep / 480) * 100)),
        hrvMs: unscored ? null : Math.round(52 + (readingDays.has(prev) ? 4 : 0) + rand() * 14 - 7),
        restingHr: unscored ? null : Math.round(56 + rand() * 6 - 3),
        strain: d === today ? null : Math.round((8 + (runDays.has(d) ? 5 : 0) + rand() * 4) * 10) / 10,
        scoreState: unscored ? "pending" : "scored",
        updatedAt: iso(d, 10),
      });
    }
    db.insert(s.whoopDays).values(whoop).run();

    // Journal: private by default, a few shared
    const entries: Array<typeof s.journalEntries.$inferInsert> = [
      { date: addDays(today, -1), text: "Felt scattered today. Too many tabs open in my head. I want to protect my mornings for deep work.", sharedWithAgent: true },
      { date: addDays(today, -2), text: "Private: worried about money this month and did not want to talk about it with anyone.", sharedWithAgent: false },
      { date: addDays(today, -4), text: "Long run went well. Legs heavy at the end but my breathing stayed calm. Reading before bed seems to help me sleep.", sharedWithAgent: true },
      { date: addDays(today, -7), text: "Private: argument with my brother. I need to apologise for how I said it, not what I said.", sharedWithAgent: false },
      { date: addDays(today, -12), text: "Signed nothing yet but two calls went well. I keep avoiding the expense receipts.", sharedWithAgent: true },
    ];
    db.insert(s.journalEntries)
      .values(entries.map((e) => ({ ...e, createdAt: iso(e.date as string, 21) })))
      .run();

    extras.library?.(db, today, rand);
  });

  return { today, start };
}
