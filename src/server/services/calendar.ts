import { and, asc, eq, inArray, isNull, ne } from "drizzle-orm";
import { addDays, localDate, zonedDateTimeToUtc } from "@/domain/dates";
import { findFreeSlots, firstSlot, overlaps, type Interval } from "@/domain/freeSlots";
import { getGoogle } from "@/integrations/registry";
import { absorbIntoBatch } from "@/server/actions/service";
import type { CalendarEvent } from "@/integrations/google";
import { accessToken, getStatus, hasTokens, markError, markSuccess, ReauthRequired } from "@/integrations/tokens";
import type { Ctx } from "../clock";
import { sha256 } from "../crypto";
import { actions, calendarProposals } from "../db/schema";
import { directWriter, type Writer } from "../actions/writer";
import { createProposal } from "./proposals";

export type ConnectionState = "off" | "disconnected" | "connected" | "failing" | "reauth";

export function connectionState(ctx: Ctx, provider: "google" | "whoop", configured: boolean) {
  const status = getStatus(ctx.db, provider);
  let state: ConnectionState;
  if (!configured) state = "off";
  else if (!hasTokens(ctx.db, provider)) state = "disconnected";
  else if (status?.lastError && (!status.lastSuccessAt || (status.lastErrorAt ?? "") > status.lastSuccessAt)) state = status.lastError === "reauth" ? "reauth" : "failing";
  else state = "connected";
  return { state, lastSuccessAt: status?.lastSuccessAt ?? null };
}

export function calendarConnection(ctx: Ctx) {
  return connectionState(ctx, "google", Boolean(getGoogle()));
}

async function withGoogle<T>(ctx: Ctx, fn: (token: string) => Promise<T>): Promise<T> {
  const google = getGoogle();
  if (!google) throw new Error("not_configured");
  try {
    const token = await accessToken(ctx.db, "google", (r) => google.refresh(r));
    const out = await fn(token);
    markSuccess(ctx.db, "google", ctx.now);
    return out;
  } catch (e) {
    markError(ctx.db, "google", e instanceof ReauthRequired ? "reauth" : ((e as { code?: string }).code ?? "error"), ctx.now);
    throw e;
  }
}

const g = globalThis as unknown as { __ppEventsCache?: { key: string; events: CalendarEvent[]; at: string } };

/** Today and the next 7 days from the selected calendars. A failed fetch keeps the last result. */
export async function upcomingEvents(ctx: Ctx): Promise<{ events: CalendarEvent[]; failed: boolean; lastUpdated: string | null }> {
  const google = getGoogle();
  const from = new Date(`${ctx.today}T00:00:00Z`);
  from.setUTCHours(from.getUTCHours() - 14);
  const to = new Date(`${addDays(ctx.today, 8)}T00:00:00Z`);
  const key = `${ctx.today}:${ctx.settings.selectedCalendars.join(",")}`;
  if (!google || !hasTokens(ctx.db, "google")) return { events: [], failed: false, lastUpdated: null };
  try {
    const lists = await withGoogle(ctx, (t) => Promise.all(ctx.settings.selectedCalendars.map((id) => google.listEvents(t, id, from, to))));
    const events = lists
      .flat()
      .filter((e) => {
        const d = e.allDay ? e.start.toISOString().slice(0, 10) : localDate(e.end, ctx.settings.timezone);
        return d >= ctx.today && d <= addDays(ctx.today, 7);
      })
      .sort((a, b) => a.start.getTime() - b.start.getTime());
    g.__ppEventsCache = { key, events, at: ctx.now.toISOString() };
    return { events, failed: false, lastUpdated: ctx.now.toISOString() };
  } catch {
    const cached = g.__ppEventsCache?.key === key ? g.__ppEventsCache : undefined;
    return { events: cached?.events ?? [], failed: true, lastUpdated: cached?.at ?? getStatus(ctx.db, "google")?.lastSuccessAt ?? null };
  }
}

export async function countTodayEvents(ctx: Ctx): Promise<number | null> {
  if (!getGoogle() || !hasTokens(ctx.db, "google")) return null;
  const { events, failed } = await upcomingEvents(ctx);
  if (failed && events.length === 0) return null;
  return events.filter((e) => (e.allDay ? e.start.toISOString().slice(0, 10) : localDate(e.start, ctx.settings.timezone)) === ctx.today).length;
}

function pendingIntervals(ctx: Ctx, excludeId?: number): Interval[] {
  return ctx.db
    .select()
    .from(calendarProposals)
    .where(excludeId ? and(eq(calendarProposals.status, "pending"), ne(calendarProposals.id, excludeId)) : eq(calendarProposals.status, "pending"))
    .all()
    .map((p) => ({ start: new Date(p.startAt), end: new Date(p.endAt) }));
}

/** Busy time across the selected calendars for a local day, plus other pending proposals. */
async function busyOn(ctx: Ctx, date: string, token: string, excludeId?: number): Promise<Interval[]> {
  const google = getGoogle()!;
  const from = new Date(`${date}T00:00:00Z`);
  from.setUTCHours(from.getUTCHours() - 14);
  const to = new Date(`${addDays(date, 1)}T14:00:00Z`);
  const busy = await google.freeBusy(token, ctx.settings.selectedCalendars, from, to, ctx.settings.timezone);
  return [...busy, ...pendingIntervals(ctx, excludeId)];
}

async function findSlot(ctx: Ctx, token: string, minutes: number, fromDate: string, excludeId?: number, ignore?: Interval): Promise<Interval | null> {
  for (let i = 0; i < 7; i++) {
    const date = addDays(fromDate, i);
    if (date < ctx.today) continue;
    let busy = await busyOn(ctx, date, token, excludeId);
    if (ignore) busy = busy.filter((b) => !(b.start.getTime() === ignore.start.getTime() && b.end.getTime() === ignore.end.getTime()));
    const slot = firstSlot({
      date,
      tz: ctx.settings.timezone,
      busy,
      windowStart: ctx.settings.blockStart,
      windowEnd: ctx.settings.blockEnd,
      bufferMinutes: ctx.settings.blockBufferMinutes,
      now: ctx.now,
      durationMinutes: minutes,
    });
    if (slot) return slot;
  }
  return null;
}

/**
 * A day's events and free time inside the person's block window, for planning. Null when the calendar is not
 * connected. Event titles come from Google and are untrusted text.
 */
export async function dayCalendar(ctx: Ctx, date: string): Promise<{ events: CalendarEvent[]; free: Interval[] } | null> {
  if (!getGoogle() || !hasTokens(ctx.db, "google")) return null;
  try {
    const { events } = await upcomingEvents(ctx);
    const tz = ctx.settings.timezone;
    const onDay = events.filter((e) => localDate(e.start, tz) === date || (e.allDay && localDate(e.start, tz) <= date && localDate(e.end, tz) > date));
    const free = await withGoogle(ctx, async (t) =>
      findFreeSlots({
        date,
        tz,
        busy: await busyOn(ctx, date, t),
        windowStart: ctx.settings.blockStart,
        windowEnd: ctx.settings.blockEnd,
        bufferMinutes: ctx.settings.blockBufferMinutes,
        now: ctx.now,
      }),
    );
    return { events: onDay, free };
  } catch {
    return null;
  }
}

export type ProposeResult = { kind: "proposed"; id: number; start: Date; end: Date } | { kind: "no_slot" } | { kind: "not_connected" };

/** Creates a pending proposal in free time. Nothing is written to Google here. */
/**
 * Proposes a block: at a stated time (at, HH:MM local) or in the first free slot of the day. Approving checks the
 * calendar again and moves a block whose time has been taken, so a stated time needs no check here.
 */
export async function proposeTimeBlock(
  ctx: Ctx,
  input: { title: string; minutes: number; date?: string; at?: string; taskId?: number | null },
  w: Writer = directWriter(ctx.db),
): Promise<ProposeResult> {
  if (!getGoogle() || !hasTokens(ctx.db, "google")) return { kind: "not_connected" };
  const day = input.date ?? ctx.today;
  let slot: { start: Date; end: Date } | null;
  if (input.at) {
    const start = zonedDateTimeToUtc(day, input.at, ctx.settings.timezone);
    slot = start < ctx.now ? null : { start, end: new Date(start.getTime() + input.minutes * 60_000) };
  } else {
    slot = await withGoogle(ctx, (t) => findSlot(ctx, t, input.minutes, day));
  }
  if (!slot) return { kind: "no_slot" };
  const row = createProposal(ctx, { taskId: input.taskId ?? null, title: input.title, startAt: slot.start.toISOString(), endAt: slot.end.toISOString() }, w);
  return { kind: "proposed", id: row.id, start: slot.start, end: slot.end };
}

/** Google event ids use the characters a to v and 0 to 9. A hex digest fits, and it is fixed per proposal. */
export function eventIdFor(p: { id: number; createdAt: string }): string {
  return `pp${sha256(`proposal:${p.id}:${p.createdAt}`).slice(0, 30)}`;
}

export type ApproveResult = { kind: "approved" | "already" } | { kind: "moved"; start: string; end: string } | { kind: "no_slot" } | { kind: "not_found" } | { kind: "not_connected" };

const approving = new Set<number>();

/**
 * The only path that writes to Google. Called from the user's approve request, never from agent code.
 * Availability is checked again first; a repeated request cannot create a second event because the
 * event id is fixed per proposal.
 */
export async function approveProposal(ctx: Ctx, id: number): Promise<ApproveResult> {
  const p = ctx.db.select().from(calendarProposals).where(eq(calendarProposals.id, id)).get();
  if (!p || p.status === "dismissed") return { kind: "not_found" };
  if (p.status === "approved") return { kind: "already" };
  const google = getGoogle();
  if (!google || !hasTokens(ctx.db, "google")) return { kind: "not_connected" };
  if (approving.has(id)) return { kind: "already" };
  approving.add(id);
  try {
    const slot = { start: new Date(p.startAt), end: new Date(p.endAt) };
    const minutes = Math.round((slot.end.getTime() - slot.start.getTime()) / 60_000);
    return await withGoogle(ctx, async (token) => {
      const busy = (await busyOn(ctx, localDate(slot.start, ctx.settings.timezone), token, id)).filter(
        // Our own event, if an earlier attempt inserted it, is not a conflict.
        (b) => !(b.start.getTime() === slot.start.getTime() && b.end.getTime() === slot.end.getTime()),
      );
      const taken = slot.start < ctx.now || busy.some((b) => overlaps(b, slot));
      if (taken) {
        const next = await findSlot(ctx, token, minutes, localDate(slot.start > ctx.now ? slot.start : ctx.now, ctx.settings.timezone), id);
        if (!next) return { kind: "no_slot" } as const;
        ctx.db.update(calendarProposals).set({ startAt: next.start.toISOString(), endAt: next.end.toISOString() }).where(eq(calendarProposals.id, id)).run();
        keepUndoable(ctx, id);
        return { kind: "moved", start: next.start.toISOString(), end: next.end.toISOString() } as const;
      }
      const eventId = eventIdFor(p);
      await google.insertEvent(token, p.calendarId, { id: eventId, title: p.title, start: slot.start, end: slot.end, tz: ctx.settings.timezone });
      ctx.db.update(calendarProposals).set({ status: "approved", googleEventId: eventId, approvedAt: ctx.now.toISOString() }).where(eq(calendarProposals.id, id)).run();
      keepUndoable(ctx, id);
      return { kind: "approved" } as const;
    });
  } finally {
    approving.delete(id);
  }
}

/** Only a pending proposal can be dismissed. Returns its title, or null when there was nothing to dismiss. */
export function dismissProposal(ctx: Ctx, id: number, w: Writer = directWriter(ctx.db)): string | null {
  const p = ctx.db.select().from(calendarProposals).where(and(eq(calendarProposals.id, id), eq(calendarProposals.status, "pending"))).get();
  if (!p) return null;
  w.update("calendar_proposals", id, { status: "dismissed" });
  return p.title;
}

export async function listCalendars(ctx: Ctx) {
  const google = getGoogle();
  if (!google || !hasTokens(ctx.db, "google")) return [];
  try {
    return await withGoogle(ctx, (t) => google.listCalendars(t));
  } catch {
    return [];
  }
}

/**
 * The batch that made a block still undoes it after approval: Undo removes the block, and the undo request then
 * takes its event off Google Calendar.
 */
function keepUndoable(ctx: Ctx, id: number): void {
  const made = ctx.db
    .select({ batchId: actions.batchId })
    .from(actions)
    .where(and(eq(actions.targetTable, "calendar_proposals"), eq(actions.targetId, id), isNull(actions.before), isNull(actions.undoneAt)))
    .get();
  if (made) absorbIntoBatch(ctx.db, made.batchId, "calendar_proposals", [id]);
}

/** Calendar blocks a batch created, oldest first. */
export function proposalsCreatedBy(ctx: Ctx, batchId: number): number[] {
  return ctx.db
    .select({ id: actions.targetId })
    .from(actions)
    .where(and(eq(actions.batchId, batchId), eq(actions.targetTable, "calendar_proposals"), isNull(actions.before)))
    .orderBy(asc(actions.id))
    .all()
    .map((r) => r.id);
}

/**
 * Approves several blocks in turn, for one tap in the chat or on Tasks. Only a request the person makes calls this;
 * each block keeps its deterministic event id, so a repeat cannot duplicate it.
 */
export async function approveMany(ctx: Ctx, ids: number[]): Promise<Array<{ id: number; result: ApproveResult | { kind: "failed" } }>> {
  const out: Array<{ id: number; result: ApproveResult | { kind: "failed" } }> = [];
  for (const id of ids) {
    try {
      out.push({ id, result: await approveProposal(ctx, id) });
    } catch {
      out.push({ id, result: { kind: "failed" } });
    }
  }
  return out;
}

export type AddedEvent = { calendarId: string; googleEventId: string };

/** Events on Google from blocks a batch created, read before Undo removes the blocks. */
export function eventsAddedBy(ctx: Ctx, batchId: number): Array<AddedEvent & { id: number }> {
  const ids = proposalsCreatedBy(ctx, batchId);
  if (ids.length === 0) return [];
  return ctx.db
    .select({ id: calendarProposals.id, calendarId: calendarProposals.calendarId, googleEventId: calendarProposals.googleEventId })
    .from(calendarProposals)
    .where(and(inArray(calendarProposals.id, ids), eq(calendarProposals.status, "approved")))
    .all()
    .filter((r): r is AddedEvent & { id: number } => Boolean(r.googleEventId));
}

/** Takes events off Google again after Undo. Returns false when any could not be removed, so the person is told. */
export async function removeEvents(ctx: Ctx, events: AddedEvent[]): Promise<boolean> {
  if (events.length === 0) return true;
  const google = getGoogle();
  if (!google || !hasTokens(ctx.db, "google")) return false;
  try {
    await withGoogle(ctx, async (token) => {
      for (const e of events) await google.deleteEvent(token, e.calendarId, e.googleEventId);
    });
    return true;
  } catch {
    return false;
  }
}
