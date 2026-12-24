import { eq } from "drizzle-orm";
import { copy } from "@/copy";
import { dayOfWeek, localTime } from "@/domain/dates";
import { createCheckin, type CheckinKind } from "@/agent/checkins";
import { getLlm, getPush, getWhoop } from "@/integrations/registry";
import { hasTokens } from "@/integrations/tokens";
import { syncWhoop } from "./services/health";
import { makeCtx, type Ctx } from "./clock";
import { getDb, type Db } from "./db";
import { jobRuns } from "./db/schema";
import { env } from "./env";
import { runRollover } from "./services/tasks";
import { backupNow } from "./services/data";
import { removeOrphanLibraryFiles } from "./services/library";
import { tryDueForReview } from "./services/listFormats";

/** A job decides from the clock whether it is due and returns the run key to claim, or null. */
export interface Job {
  name: string;
  due(ctx: Ctx): string | null;
  run(ctx: Ctx): Promise<void>;
}

/**
 * Claims a run key. Only the first claim of a key wins, so a job runs at most once per key
 * even across restarts.
 */
export function claimRun(db: Db, job: string, runKey: string): number | null {
  const row = db.insert(jobRuns).values({ job, runKey }).onConflictDoNothing().returning({ id: jobRuns.id }).get();
  return row?.id ?? null;
}

function finishRun(db: Db, id: number, error?: unknown): void {
  db.update(jobRuns)
    .set({ status: error ? "failed" : "done", finishedAt: new Date().toISOString(), error: error ? String((error as Error).message ?? error).slice(0, 300) : null })
    .where(eq(jobRuns.id, id))
    .run();
}

function checkinJob(kind: CheckinKind): Job {
  return {
    name: `checkin_${kind}`,
    due(ctx) {
      const s = ctx.settings;
      const enabled = kind === "morning" ? s.morningCheckinEnabled : s.nightCheckinEnabled;
      const at = kind === "morning" ? s.morningCheckinTime : s.nightCheckinTime;
      if (!enabled) return null;
      const now = localTime(ctx.now, s.timezone);
      // Late by more than three hours means the server was down; the check in is still in the app.
      const [h, m] = at.split(":").map(Number);
      const [nh, nm] = now.split(":").map(Number);
      const diff = (nh ?? 0) * 60 + (nm ?? 0) - ((h ?? 0) * 60 + (m ?? 0));
      if (diff < 0 || diff > 180) return null;
      return `checkin:${kind}:${ctx.today}`;
    },
    async run(ctx) {
      const row = await createCheckin(ctx, kind, getLlm());
      if (!row) return;
      const label = kind === "morning" ? copy.checkin.morning : copy.checkin.night;
      await getPush()?.send(ctx.db, { title: copy.checkin.pushTitle(label), body: copy.checkin.pushBody, url: `/checkin/${kind}`, tag: `checkin-${kind}` });
    },
  };
}

/** Sunday evening: a push that opens the weekly review. Ember only runs when it is opened. */
const reviewJob: Job = {
  name: "weekly_review",
  due(ctx) {
    const s = ctx.settings;
    if (!s.weeklyReviewEnabled || dayOfWeek(ctx.today) !== 7) return null;
    const [h, m] = s.weeklyReviewTime.split(":").map(Number);
    const [nh, nm] = localTime(ctx.now, s.timezone).split(":").map(Number);
    const diff = (nh ?? 0) * 60 + (nm ?? 0) - ((h ?? 0) * 60 + (m ?? 0));
    if (diff < 0 || diff > 180) return null;
    return `review:${ctx.today}`;
  },
  async run(ctx) {
    await getPush()?.send(ctx.db, { title: copy.review.pushTitle, body: copy.review.pushBody, url: "/review", tag: "weekly-review" });
  },
};

/** On the evening of a try's last day, at the night check in time: one push that opens its review on Tasks. */
const formatTryJob: Job = {
  name: "format_try_review",
  due(ctx) {
    const t = tryDueForReview(ctx);
    return t ? `format_try:${t.id}` : null;
  },
  async run(ctx) {
    const t = tryDueForReview(ctx);
    if (!t) return;
    await getPush()?.send(ctx.db, { title: copy.formats.tryPushTitle, body: copy.formats.tryPushBody(copy.formats.names[t.format]), url: "/tasks#try-review", tag: "format-try" });
  },
};

const rolloverJob: Job = {
  name: "rollover",
  due: (ctx) => `rollover:${ctx.today}`,
  async run(ctx) {
    runRollover(ctx);
  },
};

/** Hourly Whoop sync. A failure keeps the last data; the health page shows when it last worked. */
const whoopJob: Job = {
  name: "whoop_sync",
  due(ctx) {
    if (!getWhoop() || !hasTokens(ctx.db, "whoop")) return null;
    return `whoop:${ctx.now.toISOString().slice(0, 13)}`;
  },
  async run(ctx) {
    await syncWhoop(ctx);
  },
};

/** Nightly copy of the database from 03:00 local time; the newest seven are kept. Files deleted more than a day ago go first. */
const backupJob: Job = {
  name: "backup",
  due(ctx) {
    const hour = Number(localTime(ctx.now, ctx.settings.timezone).slice(0, 2));
    return hour >= 3 ? `backup:${ctx.today}` : null;
  },
  async run(ctx) {
    removeOrphanLibraryFiles(ctx);
    await backupNow(ctx.db, ctx.today);
  },
};

const registry: Job[] = [rolloverJob, checkinJob("morning"), checkinJob("night"), reviewJob, formatTryJob, whoopJob, backupJob];

/** Adds a job to the scheduler. */
export function registerJob(job: Job): void {
  if (!registry.some((j) => j.name === job.name)) registry.push(job);
}

/** One scheduler pass. Exported so tests can drive it with a fixed clock. */
export async function tick(db: Db, now?: Date): Promise<string[]> {
  const ran: string[] = [];
  for (const job of registry) {
    const ctx = makeCtx(db, now);
    let key: string | null;
    try {
      key = job.due(ctx);
    } catch {
      continue;
    }
    if (!key) continue;
    const id = claimRun(db, job.name, key);
    if (id === null) continue;
    try {
      await job.run(ctx);
      finishRun(db, id);
      ran.push(key);
    } catch (e) {
      finishRun(db, id, e);
      // Only the job name; never content.
      console.error(`[jobs] ${job.name} failed`);
    }
  }
  return ran;
}

const g = globalThis as unknown as { __ppScheduler?: NodeJS.Timeout };

export function startScheduler(): void {
  if (g.__ppScheduler || env().disableScheduler) return;
  const run = () => {
    tick(getDb()).catch(() => console.error("[jobs] tick failed"));
  };
  g.__ppScheduler = setInterval(run, 60_000);
  g.__ppScheduler.unref?.();
  setTimeout(run, 5_000).unref?.();
}
