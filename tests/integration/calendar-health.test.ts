import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runUtterance } from "@/agent/runner";
import type { Anthropic } from "@anthropic-ai/sdk";
import { fakeGoogle, type GoogleCalendar } from "@/integrations/google";
import type { LlmClient } from "@/integrations/claude";
import { setTestIntegrations } from "@/integrations/registry";
import { accessToken, saveTokens } from "@/integrations/tokens";
import type { WhoopClient } from "@/integrations/whoop";
import { calendarProposals, whoopDays } from "@/server/db/schema";
import { approveProposal, eventIdFor, proposeTimeBlock } from "@/server/services/calendar";
import { healthConnection, syncWhoop } from "@/server/services/health";
import { ctxAt, testDb } from "./helpers";

const NOW = "2026-12-18T12:00:00Z"; // a Friday, 12:00 in London

function googleSpy() {
  const inner = fakeGoogle(() => "Europe/London");
  const inserts: string[] = [];
  const g: GoogleCalendar = {
    ...inner,
    async insertEvent(t, cal, ev) {
      inserts.push(ev.id);
      return inner.insertEvent(t, cal, ev);
    },
  };
  return { g, inserts, inner };
}

function setupCalendar() {
  const db = testDb();
  const spy = googleSpy();
  setTestIntegrations({ google: spy.g });
  saveTokens(db, "google", { accessToken: "a", refreshToken: "r", expiresIn: 3600 });
  return { db, ctx: ctxAt(db, NOW), ...spy };
}

afterEach(() => setTestIntegrations(undefined));

describe("calendar proposals", () => {
  it("proposes the first free slot inside the window with a buffer around events", async () => {
    const { ctx } = setupCalendar();
    const r = await proposeTimeBlock(ctx, { title: "Write report", minutes: 60 });
    expect(r.kind).toBe("proposed");
    // 12:00 to 12:50 is too short before the 13:00 lecture, so the slot starts 10 minutes after it ends.
    if (r.kind === "proposed") expect(r.start.toISOString()).toBe("2026-12-18T14:40:00.000Z");
  });

  it("writes to Google only on approval, once, even when approved twice or in parallel", async () => {
    const { db, ctx, inserts } = setupCalendar();
    const r = await proposeTimeBlock(ctx, { title: "Write report", minutes: 60 });
    expect(inserts).toHaveLength(0);
    if (r.kind !== "proposed") throw new Error("no proposal");
    const [a, b] = await Promise.all([approveProposal(ctx, r.id), approveProposal(ctx, r.id)]);
    expect([a.kind, b.kind].sort()).toEqual(["already", "approved"]);
    expect((await approveProposal(ctx, r.id)).kind).toBe("already");
    expect(inserts).toHaveLength(1);
    const row = db.select().from(calendarProposals).get()!;
    expect(row.status).toBe("approved");
    expect(row.googleEventId).toBe(eventIdFor(row));
    expect(row.googleEventId).toMatch(/^[a-v0-9]{5,1024}$/);
  });

  it("does not duplicate when Google already has the event id", async () => {
    const { db, ctx, inner } = setupCalendar();
    const r = await proposeTimeBlock(ctx, { title: "Write report", minutes: 60 });
    if (r.kind !== "proposed") throw new Error("no proposal");
    const row = db.select().from(calendarProposals).get()!;
    // An earlier attempt inserted the event but crashed before saving the result.
    await inner.insertEvent("a", "primary", { id: eventIdFor(row), title: row.title, start: new Date(row.startAt), end: new Date(row.endAt), tz: "Europe/London" });
    expect((await approveProposal(ctx, r.id)).kind).toBe("approved");
  });

  it("checks availability again at approval and proposes another time if the slot was taken", async () => {
    const { db, ctx, inserts, inner } = setupCalendar();
    const r = await proposeTimeBlock(ctx, { title: "Write report", minutes: 60 });
    if (r.kind !== "proposed") throw new Error("no proposal");
    await inner.insertEvent("a", "primary", { id: "othermeeting1", title: "Meeting", start: new Date("2026-12-18T14:30:00Z"), end: new Date("2026-12-18T16:00:00Z"), tz: "Europe/London" });
    const res = await approveProposal(ctx, r.id);
    expect(res.kind).toBe("moved");
    expect(inserts).toHaveLength(0);
    const row = db.select().from(calendarProposals).get()!;
    expect(row.status).toBe("pending");
    expect(row.startAt).toBe("2026-12-18T16:10:00.000Z");
  });

  it("the agent can only create a pending proposal", async () => {
    const { db, ctx, inserts } = setupCalendar();
    let call = 0;
    const llm: LlmClient = {
      kind: "fake",
      async create() {
        call++;
        const content =
          call === 1
            ? [{ type: "tool_use", id: "t1", name: "propose_time_block", input: { title: "Study", minutes: 45 } }]
            : [{ type: "text", text: "Proposed", citations: null }];
        return { id: "m", type: "message", role: "assistant", model: "fake", content, stop_reason: call === 1 ? "tool_use" : "end_turn", stop_sequence: null, usage: { input_tokens: 0, output_tokens: 0 } } as unknown as Anthropic.Message;
      },
    };
    const res = await runUtterance(ctx, "block 45 minutes to study", "text", llm);
    expect(res.saved).toHaveLength(1);
    expect(db.select().from(calendarProposals).get()?.status).toBe("pending");
    expect(inserts).toHaveLength(0);
  });

  it("no agent module references the code that writes to Google", () => {
    const dir = path.join(process.cwd(), "src/agent");
    const files = fs.readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".ts"));
    expect(files.length).toBeGreaterThan(5);
    for (const f of files) {
      const src = fs.readFileSync(path.join(dir, f), "utf8");
      expect(src, f).not.toMatch(/approveProposal|insertEvent|getGoogle/);
    }
  });
});

describe("whoop", () => {
  const record = {
    sleeps: [
      {
        id: "s1",
        start: "2026-12-17T23:00:00Z",
        end: "2026-12-18T07:00:00Z",
        timezone_offset: "+00:00",
        nap: false,
        score_state: "SCORED",
        score: { stage_summary: { total_light_sleep_time_milli: 4 * 3600_000, total_slow_wave_sleep_time_milli: 3600_000, total_rem_sleep_time_milli: 2 * 3600_000 }, sleep_performance_percentage: 90 },
      },
    ],
    recoveries: [{ cycle_id: 1, sleep_id: "s1", score_state: "SCORED", score: { hrv_rmssd_milli: 70, resting_heart_rate: 50 } }],
    cycles: [{ id: 1, start: "2026-12-18T07:00:00Z", end: null, timezone_offset: "+00:00", score_state: "PENDING_SCORE" }],
  };

  function whoopClient(over: Partial<WhoopClient> = {}): WhoopClient {
    return {
      kind: "fake",
      authUrl: () => "",
      exchange: async () => ({ accessToken: "a", expiresIn: 3600 }),
      refresh: async () => ({ accessToken: "fresh", refreshToken: "r2", expiresIn: 3600 }),
      revoke: async () => undefined,
      fetchRange: async () => record,
      ...over,
    };
  }

  it("imports days and marks unscored records as not scored", async () => {
    const db = testDb();
    setTestIntegrations({ whoop: whoopClient() });
    saveTokens(db, "whoop", { accessToken: "a", refreshToken: "r", expiresIn: 3600 });
    const ctx = ctxAt(db, NOW);
    expect(await syncWhoop(ctx)).toBe(1);
    const day = db.select().from(whoopDays).get()!;
    expect(day).toMatchObject({ date: "2026-12-18", sleepMinutes: 420, hrvMs: 70, restingHr: 50, strain: null, scoreState: "pending" });
    expect(healthConnection(ctx).state).toBe("connected");
  });

  it("keeps the last data when a sync fails and reports failing", async () => {
    const db = testDb();
    setTestIntegrations({ whoop: whoopClient() });
    saveTokens(db, "whoop", { accessToken: "a", refreshToken: "r", expiresIn: 3600 });
    await syncWhoop(ctxAt(db, NOW));
    setTestIntegrations({ whoop: whoopClient({ fetchRange: () => Promise.reject(Object.assign(new Error("x"), { code: "list_500" })) }) });
    await expect(syncWhoop(ctxAt(db, "2026-12-18T13:00:00Z"))).rejects.toThrow();
    expect(db.select().from(whoopDays).all()).toHaveLength(1);
    expect(healthConnection(ctxAt(db, "2026-12-18T13:00:00Z")).state).toBe("failing");
  });

  it("runs one token refresh at a time", async () => {
    const db = testDb();
    saveTokens(db, "whoop", { accessToken: "old", refreshToken: "r1", expiresIn: 0 });
    const refresh = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 20));
      return { accessToken: "fresh", refreshToken: "r2", expiresIn: 3600 };
    });
    const tokens = await Promise.all([accessToken(db, "whoop", refresh), accessToken(db, "whoop", refresh), accessToken(db, "whoop", refresh)]);
    expect(tokens).toEqual(["fresh", "fresh", "fresh"]);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledWith("r1");
  });
});
