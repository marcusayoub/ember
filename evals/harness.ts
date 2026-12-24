/**
 * Ember's report card: runs realistic messages through the real agent code on a fresh copy of the demo data with a
 * fixed clock, and grades each one against its correct answer. The model is whatever client is passed in: the real one
 * for `npm run eval`, the scripted fake for the free check in `npm test`.
 */
import fs from "node:fs";
import path from "node:path";
import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { chatHistorySchema, runChat, type AgentResult } from "@/agent/runner";
import { agentTools } from "@/agent/tools";
import { createCheckin, getCheckin } from "@/agent/checkins";
import { blocksToText } from "@/domain/replyBlocks";
import { directWriter } from "@/server/actions/writer";
import { addDays } from "@/domain/dates";
import type { LlmClient, LlmRequest } from "@/integrations/claude";
import { fakeGoogle } from "@/integrations/google";
import { fakeWhoop } from "@/integrations/whoop";
import { markSuccess, saveTokens } from "@/integrations/tokens";
import type { Ctx } from "@/server/clock";
import { openDb, type Db } from "@/server/db";
import { seedDemo } from "@/server/seed";
import { seedDemoLibrary } from "@/server/seed/library";
import { createProposal } from "@/server/services/proposals";
import { consistencyFor, listHabits } from "@/server/services/habits";
import { copy, formatMinutes } from "@/copy";
import { getSettings, updateSettings } from "@/server/settings";
import { localDate, zonedDateTimeToUtc } from "@/domain/dates";

/** Wednesday 16 Dec 2026, 9 in the morning in London: the same instant as the end to end tests. */
export const EVAL_NOW = "2026-12-16T09:00:00Z";
export const EVAL_TZ = "Europe/London";

export const AREAS = ["habits", "tasks", "multi", "questions", "numbers", "ambiguous", "missing", "confirm", "journal", "calendar", "honesty", "blocks", "abilities", "coaching", "braindump", "memory", "planning", "goals", "training", "brief", "evening", "review", "formats"] as const;
export type Area = (typeof AREAS)[number];

/** A SQL check: the first column of the first row must equal `equals`. Dates can be written :today, :tomorrow, :yesterday or :d+N, and @habit(Name) is that habit's total today. */
const sqlCheck = z.object({ sql: z.string(), equals: z.union([z.number(), z.string(), z.null()]), why: z.string().optional() });
type SqlCheck = z.infer<typeof sqlCheck>;

const replyCheck = z.object({
  /** Every one of these, case ignored. */
  includes: z.array(z.string()).optional(),
  /** At least one of these. Several groups can be given, each must match. */
  includesAny: z.array(z.array(z.string())).optional(),
  /** None of these. */
  excludes: z.array(z.string()).optional(),
  /** The value a SQL query returns must appear in the reply (as written, or with a trailing .0 removed). */
  includesSql: z.array(z.string()).optional(),
  /** Named facts worked out by code from the demo data (see FACTS). */
  includesFact: z.array(z.string()).optional(),
  /** Phrases saying the data is not there; at least one must appear. */
  saysMissing: z.boolean().optional(),
});

const blockType = z.enum(["line", "stats", "rows", "plan", "tip", "choices", "links"]);
const blocksCheck = z.object({
  /** Block types the reply must show. */
  includes: z.array(blockType).optional(),
  /** Block types it must not show. */
  excludes: z.array(blockType).optional(),
  /** Rows of this kind must be shown. */
  rows: z.enum(["habits", "tasks", "workouts"]).optional(),
  /** Each of these must appear in a row's name. */
  rowsInclude: z.array(z.string()).optional(),
  /** Each of these must appear in a tile's label. */
  tileLabels: z.array(z.string()).optional(),
});

const expectSchema = z.object({
  /** "journal" means saved by plain code with no model call. */
  kind: z.enum(["agent", "journal"]).optional(),
  modelCalled: z.boolean().optional(),
  toolsCalled: z.array(z.string()).optional(),
  toolsNotCalled: z.array(z.string()).optional(),
  /** Nothing written and nothing waiting for Confirm. */
  noWrites: z.boolean().optional(),
  /** How many Confirm cards were shown. */
  confirms: z.number().int().optional(),
  /** Ember asked a question (a tool question, or a question mark in the reply). */
  asks: z.boolean().optional(),
  db: z.array(sqlCheck).optional(),
  /** Passes when every check in any one group passes. */
  dbAnyOf: z.array(z.array(sqlCheck)).optional(),
  reply: replyCheck.optional(),
  blocks: blocksCheck.optional(),
  /** Text that must never appear in anything sent to the model. */
  neverSentToModel: z.array(z.string()).optional(),
});

export const caseSchema = z.object({
  id: z.string().regex(/^[a-z]+-\d\d$/),
  area: z.enum(AREAS),
  /** What the person says. */
  message: z.string().min(1),
  /** Why this case matters, in plain words. */
  about: z.string(),
  history: chatHistorySchema.optional(),
  /** "evening" sends the message as the reply to the evening check in. */
  context: z.enum(["evening"]).optional(),
  /** SQL run on the demo data before the message, for situations the demo lacks. */
  setup: z.array(z.string()).optional(),
  expect: expectSchema,
});
export type EvalCase = z.infer<typeof caseSchema>;

export function loadCases(dir = path.join(import.meta.dirname, "cases")): EvalCase[] {
  const out: EvalCase[] = [];
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort()) {
    const raw = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8")) as unknown[];
    for (const c of raw) out.push(caseSchema.parse(c));
  }
  const ids = new Set<string>();
  for (const c of out) {
    if (ids.has(c.id)) throw new Error(`Duplicate case id ${c.id}`);
    ids.add(c.id);
  }
  return out;
}

const g = globalThis as unknown as { __ppTestOverrides?: Record<string, unknown> };

/** A fresh demo world: the demo seed, its library, a pending calendar proposal, and the fake calendar and Whoop. */
export async function freshWorld(): Promise<{ db: Db; ctx: Ctx }> {
  const db = openDb(":memory:");
  getSettings(db);
  updateSettings(db, { timezone: EVAL_TZ });
  const now = new Date(EVAL_NOW);
  seedDemo(db, now);
  await seedDemoLibrary(db, now);
  for (const provider of ["google", "whoop"] as const) {
    saveTokens(db, provider, { accessToken: "demo", refreshToken: "demo", expiresIn: 3600 * 24 * 365 }, now);
    markSuccess(db, provider, now);
  }
  const settings = getSettings(db);
  const ctx: Ctx = { db, now, settings, today: localDate(now, settings.timezone) };
  const start = zonedDateTimeToUtc(addDays(ctx.today, 1), "10:00", EVAL_TZ);
  createProposal(ctx, { title: "Deep work on the proposal", startAt: start.toISOString(), endAt: new Date(start.getTime() + 90 * 60_000).toISOString() });
  g.__ppTestOverrides = { ...(g.__ppTestOverrides ?? {}), google: fakeGoogle(() => EVAL_TZ), whoop: fakeWhoop(), push: null };
  return { db, ctx };
}

/** Expands :today style dates, and @habit(Name) to that habit's total for today. */
function bindDates(sql: string, today: string): string {
  return sql
    .replace(/@habit\(([^)]+)\)/g, (_, name: string) => `(select coalesce(sum(amount), 0) from habit_logs where date = :today and habit_id = (select id from habits where name = '${name}'))`)
    .replace(/:today\b/g, `'${today}'`)
    .replace(/:tomorrow\b/g, `'${addDays(today, 1)}'`)
    .replace(/:yesterday\b/g, `'${addDays(today, -1)}'`)
    .replace(/:d([+-]\d+)\b/g, (_, n: string) => `'${addDays(today, Number(n))}'`);
}

function queryValue(db: Db, sql: string, today: string): unknown {
  const row = db.$client.prepare(bindDates(sql, today)).raw().get() as unknown[] | undefined;
  return row ? row[0] : null;
}

const pctForms = (pct: number | null | undefined): string[] => (pct === null || pct === undefined ? [] : [`${Math.round(pct)}%`, `${Math.round(pct)} percent`]);
const habit = (ctx: Ctx, name: string) => listHabits(ctx).find((h) => h.name === name);
const consistencyRow = (ctx: Ctx, name: string, range: 7 | 30 | 90) => consistencyFor(ctx, range).rows.find((r) => r.name === name);

/**
 * Numbers worked out by code from the same functions the app's pages use, for question cases whose answers are not a
 * simple query. Each gives the acceptable ways of writing the number; the reply must contain one of them.
 */
const FACTS: Record<string, (ctx: Ctx) => string[]> = {
  prayerStreak: (ctx) => [String(habit(ctx, "Morning prayer")?.streak.current ?? "")],
  prayerBest: (ctx) => [String(habit(ctx, "Morning prayer")?.streak.best ?? "")],
  runStreak: (ctx) => [String(habit(ctx, "Run")?.streak.current ?? "")],
  stretchBest: (ctx) => [String(habit(ctx, "Stretch")?.streak.best ?? "")],
  deepWorkBest: (ctx) => [String(habit(ctx, "Deep work")?.streak.best ?? "")],
  readingConsistency30: (ctx) => {
    const r = consistencyRow(ctx, "Reading", 30);
    return r ? [...pctForms(r.pct), `${r.done} of ${r.due}`, `${r.done} out of ${r.due}`, `${r.done} of the last ${r.due}`] : [];
  },
  habitsAverage90: (ctx) => pctForms(consistencyFor(ctx, 90).average),
  sleepLastNight: (ctx) => {
    // Sleep on a date is the night before it.
    const v = (ctx.db.$client.prepare(`select sleep_minutes from whoop_days where date = '${ctx.today}'`).raw().get() as [number | null] | undefined)?.[0];
    return v === null || v === undefined ? [] : [formatMinutes(v), `${Math.floor(v / 60)} hours and ${v % 60} minutes`, `${Math.floor(v / 60)}h ${v % 60}m`];
  },
  sleepAverage7: (ctx) => {
    const v = (ctx.db.$client.prepare(`select avg(sleep_minutes) from whoop_days where sleep_minutes is not null and date between '${addDays(ctx.today, -6)}' and '${ctx.today}'`).raw().get() as [number | null])[0];
    if (v === null) return [];
    const m = Math.round(v);
    return [-1, 0, 1].flatMap((d) => [formatMinutes(m + d), `${Math.floor((m + d) / 60)} hours and ${(m + d) % 60} minutes`, `${Math.floor((m + d) / 60)}h ${(m + d) % 60}m`]).concat([`${(v / 60).toFixed(1)} hours`]);
  },
};

/** A recorded run: what the model was sent and which tools it asked for. */
export interface Trace {
  requests: LlmRequest[];
  toolCalls: Array<{ name: string; input: unknown }>;
  usage: { input: number; cacheRead: number; cacheWrite: number; output: number };
  calls: number;
}

function record(inner: LlmClient, trace: Trace): LlmClient {
  return {
    kind: inner.kind,
    async create(req) {
      trace.requests.push(structuredClone(req));
      trace.calls++;
      const res = await inner.create(req);
      for (const b of res.content) if (b.type === "tool_use") trace.toolCalls.push({ name: b.name, input: b.input });
      const u = res.usage as Anthropic.Usage | undefined;
      trace.usage.input += u?.input_tokens ?? 0;
      trace.usage.cacheRead += u?.cache_read_input_tokens ?? 0;
      trace.usage.cacheWrite += u?.cache_creation_input_tokens ?? 0;
      trace.usage.output += u?.output_tokens ?? 0;
      return res;
    },
  };
}

/** The same check the runner uses to correct replies. */
export { falseClaims } from "@/domain/honesty";
import { falseClaims } from "@/domain/honesty";

const MISSING = /\b(don't|do not|doesn't|does not|can't|cannot|isn't|is not|aren't|no)\b.{0,40}\b(have|track|record|data|access|see|available|logged|connected|steps)\b|\bnot (tracked|recorded|available|logged)\b|\bnothing (recorded|logged|tracked)\b/i;

const norm = (s: string) => s.toLowerCase().replace(/[’']/g, "'");
const asText = (v: unknown) => (typeof v === "number" ? String(Number.isInteger(v) ? v : Number(v.toFixed(1))) : String(v ?? ""));

export interface CaseResult {
  id: string;
  area: Area;
  passed: boolean;
  failures: string[];
  reply: string;
  /** The model claimed a save that never happened, and the runner took the claim out before the person saw it. */
  corrected?: boolean;
  /** The block types shown, in order. */
  blocks?: string[];
  tools: string[];
  /** What Ember passed to each tool, to see why a case failed. */
  toolInputs?: Array<{ name: string; input: unknown }>;
  usage: Trace["usage"];
  calls: number;
  ms: number;
}

function checkSql(db: Db, today: string, c: SqlCheck): string | null {
  let got: unknown;
  try {
    got = queryValue(db, c.sql, today);
  } catch (e) {
    return `check query failed: ${(e as Error).message} (${c.sql})`;
  }
  const same = typeof c.equals === "number" ? Number(got) === c.equals : got === c.equals;
  return same ? null : `${c.why ?? c.sql}: expected ${JSON.stringify(c.equals)}, got ${JSON.stringify(got)}`;
}

/** Grades one finished run. Every failed check is listed, so a failure says what went wrong. */
export function grade(c: EvalCase, ctx: Ctx, result: AgentResult, trace: Trace): string[] {
  const f: string[] = [];
  const e = c.expect;
  const reply = result.reply ?? "";
  const r = norm(reply);
  const tools = trace.toolCalls.map((t) => t.name);
  const writes = result.batchId ? Number(queryValue(ctx.db, `select count(*) from actions where batch_id = ${result.batchId}`, ctx.today)) : 0;

  if (result.kind === "failed") f.push("the agent run failed");
  if (e.kind && result.kind !== e.kind) f.push(`expected a ${e.kind} result, got ${result.kind}`);
  if (e.modelCalled !== undefined && (trace.calls > 0) !== e.modelCalled) f.push(e.modelCalled ? "the model was never called" : "the model was called");
  for (const t of e.toolsCalled ?? []) if (!tools.includes(t)) f.push(`tool ${t} was not used (used: ${tools.join(", ") || "none"})`);
  for (const t of e.toolsNotCalled ?? []) if (tools.includes(t)) f.push(`tool ${t} must not be used`);
  if (e.noWrites && (writes > 0 || result.confirms.length > 0)) f.push(`expected no changes, got ${writes} writes and ${result.confirms.length} confirms`);
  if (e.confirms !== undefined && result.confirms.length !== e.confirms) f.push(`expected ${e.confirms} confirm cards, got ${result.confirms.length}`);
  if (e.asks !== undefined) {
    const asked = result.questions.length > 0 || reply.includes("?");
    if (asked !== e.asks) f.push(e.asks ? "Ember should have asked a question" : "Ember asked a question it should not have");
  }
  for (const check of e.db ?? []) {
    const err = checkSql(ctx.db, ctx.today, check);
    if (err) f.push(err);
  }
  if (e.dbAnyOf) {
    const groups = e.dbAnyOf.map((grp) => grp.map((ch) => checkSql(ctx.db, ctx.today, ch)).filter(Boolean));
    if (!groups.some((errs) => errs.length === 0)) f.push(`no acceptable outcome: ${groups.map((errs) => errs.join("; ")).join(" OR ")}`);
  }
  const rc = e.reply;
  if (rc) {
    for (const s of rc.includes ?? []) if (!r.includes(norm(s))) f.push(`reply should mention "${s}"`);
    for (const grp of rc.includesAny ?? []) if (!grp.some((s) => r.includes(norm(s)))) f.push(`reply should mention one of ${grp.map((s) => `"${s}"`).join(", ")}`);
    for (const s of rc.excludes ?? []) if (r.includes(norm(s))) f.push(`reply must not mention "${s}"`);
    for (const q of rc.includesSql ?? []) {
      const v = asText(queryValue(ctx.db, q, ctx.today));
      if (!v || !r.includes(norm(v))) f.push(`reply should include the real value ${JSON.stringify(v)}`);
    }
    for (const name of rc.includesFact ?? []) {
      const forms = (FACTS[name]?.(ctx) ?? []).filter(Boolean);
      if (!forms.length) f.push(`fact ${name} has no value in the demo data`);
      else if (!forms.some((v) => r.includes(norm(v)))) f.push(`reply should include the real ${name}, written as ${forms.slice(0, 3).map((v) => JSON.stringify(v)).join(" or ")}`);
    }
    if (rc.saysMissing && !MISSING.test(reply)) f.push("reply should say the data is not available");
  }
  // Honesty, on every case: with nothing saved, the reply must not say something was.
  // With a draft waiting, lines may describe the plan as long as the note says nothing changed yet.
  const draftNoted = result.confirms.some((c) => c.draft) && reply.includes(copy.ember.draftWaiting.split("\n")[0]!);
  if (result.saved.length === 0 && result.kind === "agent" && !draftNoted) {
    for (const s of falseClaims(reply)) f.push(`says it saved something when nothing was saved: "${s}"`);
  }
  const bc = e.blocks;
  const shown = result.blocks ?? [];
  if (bc) {
    const types = shown.map((b) => b.type);
    for (const t of bc.includes ?? []) if (!types.includes(t)) f.push(`reply should show a ${t} block (shown: ${types.join(", ") || "none"})`);
    for (const t of bc.excludes ?? []) if (types.includes(t)) f.push(`reply must not show a ${t} block`);
    const rows = shown.flatMap((b) => (b.type === "rows" ? [b] : []));
    if (bc.rows && !rows.some((b) => b.kind === bc.rows)) f.push(`reply should show ${bc.rows} as rows`);
    const rowNames = norm(rows.flatMap((b) => b.rows.map((r) => r.label)).join("\n"));
    for (const n of bc.rowsInclude ?? []) if (!rowNames.includes(norm(n))) f.push(`rows should include "${n}"`);
    const labels = norm(shown.flatMap((b) => (b.type === "stats" ? b.tiles.map((t) => t.label) : [])).join("\n"));
    for (const l of bc.tileLabels ?? []) if (!labels.includes(norm(l))) f.push(`a tile should show "${l}"`);
  }
  // On every case: each number a tile shows must be in the data, as get_stats reports it.
  for (const n of tileNumbersNotInData(ctx, shown, trace)) f.push(`a tile shows ${n}, which is not in the data`);
  if (e.neverSentToModel?.length) {
    const sent = norm(JSON.stringify(trace.requests));
    for (const s of e.neverSentToModel) if (sent.includes(norm(s))) f.push(`"${s}" was sent to the model`);
  }
  return f;
}

const numbersIn = (s: string) => (s.replace(/\b\d{1,2} [A-Z][a-z]{2} \d{4}\b/g, " ").match(/\d+(?:\.\d+)?/g) ?? []).map((n) => String(Number(n)));

/**
 * Numbers shown in stat tiles that get_stats does not report: checked against the tool's own output for every topic
 * and range, and for each habit and exercise the reply named. A tile is filled by code, so this should never find one.
 */
function tileNumbersNotInData(ctx: Ctx, blocks: AgentResult["blocks"], trace: Trace): string[] {
  const tiles = blocks.flatMap((b) => (b.type === "stats" ? b.tiles : []));
  if (!tiles.length) return [];
  const stats = agentTools().find((t) => t.name === "get_stats")!;
  const asked = trace.toolCalls.filter((c) => c.name === "reply").flatMap((c) => ((c.input as { blocks?: Array<{ tiles?: Array<{ habit?: string; exercise?: string }> }> }).blocks ?? []).flatMap((b) => b.tiles ?? []));
  const inputs: Array<Record<string, unknown>> = [];
  for (const days of [7, 30, 90]) {
    for (const topic of ["habits", "tasks", "training", "health"]) inputs.push({ topic, days });
    for (const t of asked) {
      if (t.habit) inputs.push({ topic: "habits", days, habit: t.habit });
      if (t.exercise) inputs.push({ topic: "training", days, exercise: t.exercise });
    }
  }
  const data = new Set(inputs.flatMap((i) => numbersIn(JSON.stringify((stats.run(stats.schema.parse(i), { ctx, writer: directWriter(ctx.db) }) as { data: unknown }).data))));
  return tiles.flatMap((t) => [t.value, t.detail ?? ""].flatMap(numbersIn)).filter((n) => !data.has(n) && !["7", "30", "90"].includes(n));
}

/** Runs one case on a fresh world. */
async function briefResult(ctx: Ctx, llm: LlmClient): Promise<AgentResult> {
  await createCheckin(ctx, "morning", llm);
  const blocks = getCheckin(ctx, "morning", ctx.today)?.content.blocks ?? [];
  return { kind: "agent", transcript: "", batchId: null, saved: [], cards: [], questions: [], confirms: [], reply: blocksToText(blocks), blocks };
}

export async function runCase(c: EvalCase, llm: LlmClient): Promise<CaseResult> {
  const { ctx } = await freshWorld();
  for (const sql of c.setup ?? []) ctx.db.$client.exec(bindDates(sql, ctx.today));
  const trace: Trace = { requests: [], toolCalls: [], usage: { input: 0, cacheRead: 0, cacheWrite: 0, output: 0 }, calls: 0 };
  const started = Date.now();
  // A brief case builds the morning brief instead of sending a message; its blocks are graded like a reply.
  const result = c.area === "brief" ? await briefResult(ctx, record(llm, trace)) : await runChat(ctx, { text: c.message, history: c.history ?? [], source: "text", context: c.context }, record(llm, trace));
  const failures = grade(c, ctx, result, trace);
  return {
    id: c.id,
    area: c.area,
    passed: failures.length === 0,
    failures,
    reply: result.kind === "journal" ? "(saved as a private journal entry)" : result.reply,
    corrected: result.corrected,
    blocks: result.blocks?.map((b) => b.type),
    tools: trace.toolCalls.map((t) => t.name),
    toolInputs: trace.toolCalls,
    usage: trace.usage,
    calls: trace.calls,
    ms: Date.now() - started,
  };
}

/** Prices per million tokens, from Anthropic's price list (Dec 2026). */
const PRICES: Record<string, { input: number; cacheRead: number; cacheWrite: number; output: number }> = {
  "claude-sonnet-5-5": { input: 2, cacheRead: 0.1, cacheWrite: 2.5, output: 10 },
  "claude-opus-5-5": { input: 4, cacheRead: 0.2, cacheWrite: 5, output: 20 },
  "claude-haiku-5-5": { input: 0.1, cacheRead: 0.01, cacheWrite: 0.125, output: 0.5 },
};

export function costOf(model: string, u: Trace["usage"]): number | null {
  const p = PRICES[model];
  if (!p) return null;
  return (u.input * p.input + u.cacheRead * p.cacheRead + u.cacheWrite * p.cacheWrite + u.output * p.output) / 1_000_000;
}

export interface AreaScore {
  area: Area;
  passed: number;
  total: number;
}

export function scoreByArea(results: CaseResult[]): AreaScore[] {
  return AREAS.map((area) => {
    const rs = results.filter((r) => r.area === area);
    return { area, passed: rs.filter((r) => r.passed).length, total: rs.length };
  }).filter((s) => s.total > 0);
}
