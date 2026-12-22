import { and, asc, gte, lte, sql } from "drizzle-orm";
import { addDays } from "@/domain/dates";
import { habitLinks, type HabitLink } from "@/domain/habitLinks";
import { healthToday, type HealthToday } from "@/domain/health";
import { mapWhoopDays } from "@/domain/whoop";
import { getWhoop } from "@/integrations/registry";
import { accessToken, hasTokens, markError, markSuccess, ReauthRequired } from "@/integrations/tokens";
import type { Ctx } from "../clock";
import { whoopDays } from "../db/schema";
import { connectionState } from "./calendar";
import { dayStatusesFor, listHabits } from "./habits";

export function healthConnection(ctx: Ctx) {
  return connectionState(ctx, "whoop", Boolean(getWhoop()));
}

const g = globalThis as unknown as { __ppWhoopSync?: Promise<number> };

/** Imports 90 days on first connection, then the last 3 days on each sync. One sync runs at a time. */
export async function syncWhoop(ctx: Ctx, opts: { days?: number } = {}): Promise<number> {
  if (g.__ppWhoopSync) return g.__ppWhoopSync;
  const run = async () => {
    const whoop = getWhoop();
    if (!whoop || !hasTokens(ctx.db, "whoop")) return 0;
    const first = !ctx.db.select({ id: whoopDays.id }).from(whoopDays).limit(1).get();
    const days = opts.days ?? (first ? 90 : 3);
    try {
      const token = await accessToken(ctx.db, "whoop", (r) => whoop.refresh(r));
      const data = await whoop.fetchRange(token, new Date(ctx.now.getTime() - (days + 1) * 86_400_000), ctx.now);
      const mapped = mapWhoopDays(data);
      const stamp = ctx.now.toISOString();
      ctx.db.transaction((tx) => {
        for (const d of mapped) {
          const values = { ...d, updatedAt: stamp };
          tx.insert(whoopDays).values(values).onConflictDoUpdate({ target: whoopDays.date, set: values }).run();
        }
      });
      markSuccess(ctx.db, "whoop", ctx.now);
      return mapped.length;
    } catch (e) {
      // Only a short code; never health values.
      markError(ctx.db, "whoop", e instanceof ReauthRequired ? "reauth" : ((e as { code?: string }).code ?? "error"), ctx.now);
      throw e;
    }
  };
  g.__ppWhoopSync = run().finally(() => {
    g.__ppWhoopSync = undefined;
  });
  return g.__ppWhoopSync;
}

export function healthDays(ctx: Ctx, days = 30) {
  return ctx.db
    .select()
    .from(whoopDays)
    .where(and(gte(whoopDays.date, addDays(ctx.today, -(days - 1))), lte(whoopDays.date, ctx.today)))
    .orderBy(asc(whoopDays.date))
    .all();
}

const avg = (xs: Array<number | null>) => {
  const v = xs.filter((x): x is number => x !== null);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};

export interface HealthView {
  days: ReturnType<typeof healthDays>;
  averages: { sleep: number | null; hrv: number | null; restingHr: number | null; strain: number | null };
  links: HabitLink[];
  hasData: boolean;
  /** Today's view for the Health page, by the person's local date. */
  today: HealthToday;
}

export function healthView(ctx: Ctx): HealthView {
  const days = healthDays(ctx, 30);
  const all = ctx.db
    .select()
    .from(whoopDays)
    .where(gte(whoopDays.date, addDays(ctx.today, -365)))
    .all();
  const habits = listHabits(ctx).map((h) => ({ habitId: h.id, habitName: h.name, statuses: dayStatusesFor(h, ctx.today).filter((s) => s.date >= addDays(ctx.today, -365)) }));
  return {
    days,
    averages: {
      sleep: avg(days.map((d) => d.sleepMinutes)),
      hrv: avg(days.map((d) => d.hrvMs)),
      restingHr: avg(days.map((d) => d.restingHr)),
      strain: avg(days.map((d) => d.strain)),
    },
    links: habitLinks(habits, all),
    hasData: all.length > 0,
    today: healthToday(all, ctx.today),
  };
}

export function hasHealthData(ctx: Ctx): boolean {
  return Boolean(ctx.db.select({ n: sql<number>`1` }).from(whoopDays).limit(1).get());
}
