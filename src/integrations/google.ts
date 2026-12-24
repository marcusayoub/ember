import { addDays, isValidTimeZone, zonedDateTimeToUtc } from "@/domain/dates";
import type { Interval } from "@/domain/freeSlots";
import { ReauthRequired } from "./tokens";

export const GOOGLE_SCOPES = [
  "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
  "https://www.googleapis.com/auth/calendar.events.owned",
  "https://www.googleapis.com/auth/calendar.freebusy",
];

export interface CalendarInfo {
  id: string;
  summary: string;
  primary: boolean;
}

export interface CalendarEvent {
  id: string;
  calendarId: string;
  title: string;
  start: Date;
  end: Date;
  allDay: boolean;
  /** Where the event is, as written in Google. Untrusted text, shown as data. */
  location?: string | null;
  /** The zone the event was planned in: the event's own, else its calendar's. */
  timeZone?: string | null;
}

export interface TokenResponse {
  accessToken: string;
  refreshToken?: string | null;
  expiresIn: number;
  scope?: string | null;
}

export class GoogleError extends Error {
  constructor(public code: string) {
    super(`google ${code}`);
  }
}

/** The calendar operations the app uses. Writing an event exists only here and is called only from the approve request. */
export interface GoogleCalendar {
  readonly kind: "live" | "fake";
  authUrl(state: string): string;
  exchange(code: string): Promise<TokenResponse>;
  refresh(refreshToken: string): Promise<TokenResponse>;
  revoke(token: string): Promise<void>;
  listCalendars(token: string): Promise<CalendarInfo[]>;
  listEvents(token: string, calendarId: string, from: Date, to: Date): Promise<CalendarEvent[]>;
  freeBusy(token: string, calendarIds: string[], from: Date, to: Date, tz: string): Promise<Interval[]>;
  /** Inserts an event with a client chosen id. Returns false when that id already exists. */
  insertEvent(token: string, calendarId: string, ev: { id: string; title: string; start: Date; end: Date; tz: string }): Promise<boolean>;
  /** Removes an event the app added, for Undo. An event already gone counts as removed. */
  deleteEvent(token: string, calendarId: string, eventId: string): Promise<void>;
}

const API = "https://www.googleapis.com/calendar/v3";

const zoneOrNull = (tz: string | undefined) => (tz && isValidTimeZone(tz) ? tz : null);

export function liveGoogle(clientId: string, clientSecret: string, redirectUri: string, fetchImpl: typeof fetch = fetch): GoogleCalendar {
  const tokenCall = async (body: Record<string, string>): Promise<TokenResponse> => {
    const res = await fetchImpl("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, ...body }),
      signal: AbortSignal.timeout(15_000),
    });
    const json = (await res.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; expires_in?: number; scope?: string; error?: string };
    if (!res.ok || !json.access_token) {
      if (json.error === "invalid_grant") throw new ReauthRequired("google");
      throw new GoogleError(`token_${res.status}`);
    }
    return { accessToken: json.access_token, refreshToken: json.refresh_token ?? null, expiresIn: json.expires_in ?? 3600, scope: json.scope ?? null };
  };
  const api = async <T>(token: string, path: string, init?: RequestInit): Promise<{ status: number; body: T }> => {
    const res = await fetchImpl(`${API}${path}`, {
      ...init,
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json", ...(init?.headers ?? {}) },
      signal: AbortSignal.timeout(15_000),
    });
    if (res.status === 401) throw new ReauthRequired("google");
    const body = (await res.json().catch(() => ({}))) as T;
    return { status: res.status, body };
  };
  return {
    kind: "live",
    authUrl(state) {
      const p = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: "code",
        scope: GOOGLE_SCOPES.join(" "),
        access_type: "offline",
        prompt: "consent",
        state,
      });
      return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
    },
    exchange: (code) => tokenCall({ code, redirect_uri: redirectUri, grant_type: "authorization_code" }),
    refresh: (refreshToken) => tokenCall({ refresh_token: refreshToken, grant_type: "refresh_token" }),
    async revoke(token) {
      await fetchImpl(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, { method: "POST", signal: AbortSignal.timeout(10_000) }).catch(() => undefined);
    },
    async listCalendars(token) {
      const { status, body } = await api<{ items?: Array<{ id: string; summary?: string; primary?: boolean }> }>(token, "/users/me/calendarList?minAccessRole=reader");
      if (status >= 400) throw new GoogleError(`calendars_${status}`);
      return (body.items ?? []).map((c) => ({ id: c.id, summary: c.summary ?? c.id, primary: Boolean(c.primary) }));
    },
    async listEvents(token, calendarId, from, to) {
      const p = new URLSearchParams({ timeMin: from.toISOString(), timeMax: to.toISOString(), singleEvents: "true", orderBy: "startTime", maxResults: "250" });
      const { status, body } = await api<{
        timeZone?: string;
        items?: Array<{ id: string; summary?: string; status?: string; location?: string; start?: { dateTime?: string; date?: string; timeZone?: string }; end?: { dateTime?: string; date?: string } }>;
      }>(
        token,
        `/calendars/${encodeURIComponent(calendarId)}/events?${p}`,
      );
      if (status === 403 || status === 404) return [];
      if (status >= 400) throw new GoogleError(`events_${status}`);
      return (body.items ?? [])
        .filter((e) => e.status !== "cancelled" && (e.start?.dateTime || e.start?.date))
        .map((e) => {
          const allDay = !e.start?.dateTime;
          return {
            id: e.id,
            calendarId,
            title: e.summary ?? "",
            start: new Date(e.start?.dateTime ?? `${e.start?.date}T00:00:00Z`),
            end: new Date(e.end?.dateTime ?? `${e.end?.date ?? e.start?.date}T00:00:00Z`),
            allDay,
            location: e.location?.trim().slice(0, 500) || null,
            timeZone: zoneOrNull(e.start?.timeZone ?? body.timeZone),
          };
        });
    },
    async freeBusy(token, calendarIds, from, to, tz) {
      const { status, body } = await api<{ calendars?: Record<string, { busy?: Array<{ start: string; end: string }> }> }>(token, "/freeBusy", {
        method: "POST",
        body: JSON.stringify({ timeMin: from.toISOString(), timeMax: to.toISOString(), timeZone: tz, items: calendarIds.map((id) => ({ id })) }),
      });
      if (status >= 400) throw new GoogleError(`freebusy_${status}`);
      return Object.values(body.calendars ?? {}).flatMap((c) => (c.busy ?? []).map((b) => ({ start: new Date(b.start), end: new Date(b.end) })));
    },
    async insertEvent(token, calendarId, ev) {
      const { status } = await api(token, `/calendars/${encodeURIComponent(calendarId)}/events`, {
        method: "POST",
        body: JSON.stringify({ id: ev.id, summary: ev.title, start: { dateTime: ev.start.toISOString(), timeZone: ev.tz }, end: { dateTime: ev.end.toISOString(), timeZone: ev.tz } }),
      });
      if (status === 409) return false;
      if (status >= 400) throw new GoogleError(`insert_${status}`);
      return true;
    },
    async deleteEvent(token, calendarId, eventId) {
      const { status } = await api(token, `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`, { method: "DELETE" });
      if (status === 404 || status === 410) return;
      if (status >= 400) throw new GoogleError(`delete_${status}`);
    },
  };
}

/** Demo calendar: a few fixed events per day, and inserted events kept in memory. */
export function fakeGoogle(tz: () => string): GoogleCalendar {
  const inserted = new Map<string, CalendarEvent>();
  const daily = (date: string): CalendarEvent[] => {
    const z = tz();
    const mk = (id: string, title: string, s: string, e: string, cal = "primary", extra: Partial<CalendarEvent> = {}): CalendarEvent => ({
      id: `${id}${date.replace(/\D/g, "")}`,
      calendarId: cal,
      title,
      start: zonedDateTimeToUtc(date, s, z),
      end: zonedDateTimeToUtc(date, e, z),
      allDay: false,
      location: null,
      timeZone: z,
      ...extra,
    });
    const dow = new Date(`${date}T12:00:00Z`).getUTCDay();
    if (dow === 0 || dow === 6) return [mk("brunch", "Brunch with family", "11:00", "12:30", "primary", { location: "Marina Walk" })];
    // Every extra event sits before the block window or inside busy time, so free slots stay the same.
    return [
      mk("run", "MORNING RUN", "05:00", "05:45"),
      mk("standup", "Team standup", "09:30", "09:45", "work"),
      mk("lecture", "Statistics lecture", "13:00", "14:30", "primary", { location: "Room 204, Main building" }),
      mk("office", "Office hours with Professor Hamdan about the final project and the reading list", "13:30", "14:15"),
      mk("gym", "Gym class", "18:00", "19:00", "primary", { location: "Campus gym" }),
      mk("call", "Call with Sam", "18:30", "19:00", "primary", { timeZone: "America/Los_Angeles" }),
    ];
  };
  const eventsBetween = (from: Date, to: Date) => {
    const out: CalendarEvent[] = [];
    let d = from.toISOString().slice(0, 10);
    const last = addDays(to.toISOString().slice(0, 10), 1);
    while (d <= last) {
      out.push(...daily(d));
      d = addDays(d, 1);
    }
    out.push(...inserted.values());
    return out.filter((e) => e.end > from && e.start < to);
  };
  return {
    kind: "fake",
    authUrl: (state) => `/api/oauth/google/callback?code=demo&state=${state}`,
    exchange: async () => ({ accessToken: "demo", refreshToken: "demo", expiresIn: 3600 * 24 * 365 }),
    refresh: async () => ({ accessToken: "demo", expiresIn: 3600 * 24 * 365 }),
    revoke: async () => undefined,
    listCalendars: async () => [
      { id: "primary", summary: "Personal", primary: true },
      { id: "work", summary: "Work", primary: false },
    ],
    listEvents: async (_t, calendarId, from, to) => eventsBetween(from, to).filter((e) => e.calendarId === calendarId),
    freeBusy: async (_t, ids, from, to) => eventsBetween(from, to).filter((e) => ids.includes(e.calendarId)).map((e) => ({ start: e.start, end: e.end })),
    insertEvent: async (_t, calendarId, ev) => {
      if (inserted.has(ev.id)) return false;
      inserted.set(ev.id, { id: ev.id, calendarId, title: ev.title, start: ev.start, end: ev.end, allDay: false });
      return true;
    },
    deleteEvent: async (_t, _calendarId, eventId) => {
      inserted.delete(eventId);
    },
  };
}
