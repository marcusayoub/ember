import type Anthropic from "@anthropic-ai/sdk";
import { and, eq, lt, ne } from "drizzle-orm";
import { zonedDateTimeToUtc } from "@/domain/dates";
import { applyDraftChanges, type DraftChanges, type DraftStep } from "@/domain/drafts";
import { z } from "zod";
import { copy } from "@/copy";
import { cardFromLine, type ActionCard } from "@/domain/actionCards";
import { blocksToText, textToBlocks, type ReplyBlock } from "@/domain/replyBlocks";
import { cleanAgentText } from "@/domain/textClean";
import type { Ctx } from "@/server/clock";
import { inBatch, openBatch, type BatchHandle } from "@/server/actions/service";
import { pendingActions } from "@/server/db/schema";
import type { LlmClient } from "@/integrations/claude";
import "./toolset";
import { addPrivateJournalEntry } from "./journalAccess";
import { systemBlocks } from "./prompt";
import { memoryLines } from "@/domain/memory";
import { listMemories } from "@/server/services/memories";
import { honestBlocks, REPLY_TOOL, replyInputSchema, replyToolDefinition, resolveBlocks } from "./reply";
import { agentTools, toolDefinitions, type AgentTool, type DraftStepView, type ToolOutcome } from "./tools";

/** The draft tool: its pending item lasts until the end of the day. */
const DRAFT_TOOL = "draft_plan";

const isAsync = (t: AgentTool) => t.async === true;

export interface PendingConfirm {
  id: number;
  prompt: string;
  /** A coaching suggestion, shown with Accept and Not now. */
  suggestion?: boolean;
  /** A draft plan: its steps, to remove or edit before Approve all. */
  draft?: { steps: DraftStepView[] };
}

export interface AgentResult {
  kind: "journal" | "agent" | "failed" | "not_connected" | "empty";
  transcript: string;
  batchId: number | null;
  saved: string[];
  /** What was saved, as cards with Edit: one for each saved line, in the same order. */
  cards: ActionCard[];
  questions: string[];
  /** Deletes and bulk changes waiting for the person's Confirm tap. */
  confirms: PendingConfirm[];
  /** What Ember says, as plain words: the blocks' text, for history, evals and older clients. */
  reply: string;
  /** What Ember shows: lines, number tiles, rows, a plan, a tip, quick replies and links, all filled from real data. */
  blocks: ReplyBlock[];
  /** The reply said something was saved when nothing was, and those sentences were taken out. */
  corrected?: boolean;
}

const JOURNAL_PREFIX = /^\s*journal\b[\s,.:;!]*/i;
const MAX_TURNS = 10;
export const PENDING_TTL_MS = 10 * 60_000;

/** Earlier turns sent by the chat panel: plain words only, never tool calls or journal text. */
export const chatHistorySchema = z
  .array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().min(1).max(4000) }))
  .max(20)
  .default([]);
export type ChatHistory = z.infer<typeof chatHistorySchema>;

export function isJournalTranscript(text: string): boolean {
  return JOURNAL_PREFIX.test(text);
}

/** Turns chat history into API messages. They must start with the person, and journal text never goes back to the model. */
function historyMessages(history: ChatHistory): Anthropic.MessageParam[] {
  const turns = history.filter((h) => !(h.role === "user" && isJournalTranscript(h.text)));
  const first = turns.findIndex((h) => h.role === "user");
  if (first < 0) return [];
  return turns.slice(first).map((h) => ({ role: h.role, content: h.text }));
}

/** Confirm cards last 10 minutes; a draft lasts until the end of the day it was made. */
function clearExpired(ctx: Ctx): void {
  const cutoff = new Date(ctx.now.getTime() - PENDING_TTL_MS).toISOString();
  const dayStart = zonedDateTimeToUtc(ctx.today, "00:00", ctx.settings.timezone).toISOString();
  ctx.db.delete(pendingActions).where(and(lt(pendingActions.createdAt, cutoff), ne(pendingActions.tool, DRAFT_TOOL))).run();
  ctx.db.delete(pendingActions).where(and(lt(pendingActions.createdAt, dayStart), eq(pendingActions.tool, DRAFT_TOOL))).run();
}

/** Runs one tool against a batch, inside a transaction unless it calls another service first. */
async function runTool(ctx: Ctx, batch: BatchHandle, tool: AgentTool, input: unknown): Promise<ToolOutcome> {
  if (tool.writes && !isAsync(tool)) {
    return inBatch(ctx.db, batch, (w) => {
      w.setTool(tool.name);
      return tool.run(input, { ctx, writer: w }) as ToolOutcome;
    });
  }
  batch.writer.setTool(tool.name);
  return tool.run(input, { ctx, writer: batch.writer });
}

/**
 * Handles one chat message. A message beginning with "journal" is saved here by plain code,
 * as a private entry, before any model call. Everything else goes to the model with the earlier turns,
 * and every write lands in one batch that Undo reverses. Deletes and bulk changes are saved as pending,
 * never run, until the person confirms them through confirmPending.
 */
export async function runChat(
  ctx: Ctx,
  opts: { text: string; history?: ChatHistory; source: "voice" | "text"; context?: "evening" },
  llm: LlmClient | null,
): Promise<AgentResult> {
  const transcript = opts.text.trim().slice(0, 10_000);
  const base = { transcript, batchId: null, saved: [], cards: [], questions: [], confirms: [], reply: "", blocks: [] };
  if (!transcript) return { ...base, kind: "empty" };

  if (isJournalTranscript(transcript)) {
    const body = transcript.replace(JOURNAL_PREFIX, "").trim();
    if (!body) return { ...base, kind: "empty" };
    // The batch stores no transcript for journal entries.
    const batch = openBatch(ctx.db, { transcript: null, source: opts.source });
    inBatch(ctx.db, batch, (w) => {
      w.setTool("journal");
      addPrivateJournalEntry(ctx, { text: body }, w);
    });
    batch.addSummary(copy.agent.journalSaved);
    return {
      ...base,
      transcript: "",
      kind: "journal",
      batchId: batch.id(),
      saved: [copy.agent.journalSaved],
      cards: [{ kind: "journal", action: copy.ember.cards.action.journal, title: copy.ember.cards.privateEntry, href: "/journal" }],
    };
  }

  if (!llm) return { ...base, kind: "not_connected" };
  clearExpired(ctx);

  const batch = openBatch(ctx.db, { transcript, source: opts.source });
  const saved: string[] = [];
  const cards: ActionCard[] = [];
  const questions: string[] = [];
  const confirms: PendingConfirm[] = [];
  const tools = agentTools();
  // The reply tool goes last, so the tool list stays in the same order and the cached prefix holds.
  const definitions = [...toolDefinitions(), replyToolDefinition()];
  const weekday = new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: "UTC" }).format(new Date(`${ctx.today}T12:00:00Z`));
  const system = systemBlocks({ today: ctx.today, weekday, timezone: ctx.settings.timezone, weightUnit: ctx.settings.weightUnit, memories: memoryLines(listMemories(ctx)), evening: opts.context === "evening" });
  // Once the journal has been read in this turn, nothing more may be remembered, so no journal words are kept.
  let readJournal = false;
  const messages: Anthropic.MessageParam[] = [...historyMessages(opts.history ?? []), { role: "user", content: transcript }];
  let reply = "";
  let blocks: ReplyBlock[] | null = null;

  try {
    for (let turn = 0; turn < MAX_TURNS; turn++) {
      const res = await llm.create({ system, messages, tools: definitions });
      const toolUses = res.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
      const textOut = res.content
        .filter((b): b is Anthropic.TextBlock => b.type === "text")
        .map((b) => b.text)
        .join("\n");
      if (res.stop_reason !== "tool_use" || toolUses.length === 0) {
        reply = textOut;
        break;
      }
      messages.push({ role: "assistant", content: res.content });
      const results: Anthropic.ToolResultBlockParam[] = [];
      const replyUse = toolUses.find((u) => u.name === REPLY_TOOL);
      // Checked for the whole round first, since the model can ask to read and remember in one response.
      if (toolUses.some((u) => u.name === "read_shared_journal")) readJournal = true;
      for (const use of toolUses.filter((u) => u.name !== REPLY_TOOL)) {
        const tool = tools.find((t) => t.name === use.name);
        if (!tool) {
          results.push({ type: "tool_result", tool_use_id: use.id, is_error: true, content: "Unknown tool" });
          continue;
        }
        if (tool.memory && readJournal) {
          questions.push(copy.ask.noMemoryAfterJournal);
          results.push({ type: "tool_result", tool_use_id: use.id, content: JSON.stringify({ refused: copy.ask.noMemoryAfterJournal }) });
          continue;
        }
        // The model's output is a request, not a trusted command: validate it.
        const parsed = tool.schema.safeParse(use.input);
        if (!parsed.success) {
          results.push({ type: "tool_result", tool_use_id: use.id, is_error: true, content: `Invalid input: ${parsed.error.issues.map((i) => i.message).join(", ")}` });
          continue;
        }
        try {
          // Deletes and bulk changes stop here. The request is kept for the person's Confirm tap.
          const check = tool.confirm?.(parsed.data, ctx) ?? null;
          if (check && "question" in check) {
            questions.push(check.question);
            results.push({ type: "tool_result", tool_use_id: use.id, content: JSON.stringify({ question: check.question }) });
            continue;
          }
          if (check) {
            const row = ctx.db
              .insert(pendingActions)
              .values({ tool: tool.name, input: parsed.data as Record<string, unknown>, prompt: check.prompt, transcript, createdAt: ctx.now.toISOString() })
              .returning({ id: pendingActions.id })
              .get();
            confirms.push({ id: row.id, prompt: check.prompt, ...(check.suggestion ? { suggestion: true } : {}), ...(check.draft ? { draft: check.draft } : {}) });
            const shown = check.draft ? { draft_shown: true } : check.suggestion ? { suggestion_shown: true } : { confirm_shown: true };
            results.push({ type: "tool_result", tool_use_id: use.id, content: JSON.stringify({ ...shown, prompt: check.prompt }) });
            continue;
          }
          const outcome = await runTool(ctx, batch, tool, parsed.data);
          if (outcome.summary) {
            saved.push(outcome.summary);
            cards.push(outcome.card ?? cardFromLine(outcome.summary));
            batch.addSummary(outcome.summary);
          }
          if (outcome.question) questions.push(outcome.question);
          results.push({
            type: "tool_result",
            tool_use_id: use.id,
            // The card is for the chat only; the model gets the summary.
            content: JSON.stringify({ summary: outcome.summary, question: outcome.question, ...(outcome.data !== undefined ? (typeof outcome.data === "object" && outcome.data !== null && !Array.isArray(outcome.data) ? outcome.data : { data: outcome.data }) : {}) }),
          });
        } catch {
          results.push({ type: "tool_result", tool_use_id: use.id, is_error: true, content: "The tool failed. Nothing was saved for this action." });
        }
      }
      // The reply ends the message. It is resolved after the other tools in its turn ran, so rows and tiles show the new state.
      if (replyUse) {
        const parsed = replyInputSchema.safeParse(replyUse.input);
        const resolved = parsed.success ? resolveBlocks(ctx, parsed.data) : [];
        if (resolved.length) {
          blocks = resolved;
          break;
        }
        results.push({
          type: "tool_result",
          tool_use_id: replyUse.id,
          is_error: true,
          content: parsed.success ? "Nothing in these blocks matched the data. Reply again with a line block." : `Invalid input: ${parsed.error.issues.map((i) => `${i.path.join(" ")} ${i.message}`).join(", ")}`,
        });
      }
      messages.push({ role: "user", content: results });
    }
  } catch {
    return { kind: "failed", transcript, batchId: batch.id(), saved, cards, questions, confirms, reply: "", blocks: [] };
  }

  // A reply written as plain text still shows, as line blocks.
  const honest = honestBlocks(blocks ?? textToBlocks(cleanAgentText(reply)), saved, confirms.length, confirms.some((c) => c.draft));
  return {
    kind: "agent",
    transcript,
    batchId: batch.id(),
    saved,
    cards,
    questions,
    confirms,
    blocks: honest.blocks,
    reply: blocksToText(honest.blocks),
    ...(honest.corrected ? { corrected: true } : {}),
  };
}

/** One message with no earlier turns. Used by check ins and tests. */
export function runUtterance(ctx: Ctx, text: string, source: "voice" | "text", llm: LlmClient | null): Promise<AgentResult> {
  return runChat(ctx, { text, source }, llm);
}

export type ConfirmResult =
  | { kind: "done"; batchId: number | null; summary: string | null; card: ActionCard | null; question: string | null; cards: ActionCard[]; questions: string[] }
  | { kind: "expired" };

/** Runs a pending delete or bulk change. Only the person's Confirm request reaches this; no agent tool can. */
export async function confirmPending(ctx: Ctx, id: number, changes?: DraftChanges): Promise<ConfirmResult> {
  clearExpired(ctx);
  const row = ctx.db.select().from(pendingActions).where(eq(pendingActions.id, id)).get();
  // Removing the row first means a double tap cannot run it twice.
  const removed = ctx.db.delete(pendingActions).where(eq(pendingActions.id, id)).run();
  if (!row || removed.changes === 0) return { kind: "expired" };
  const tool = agentTools().find((t) => t.name === row.tool);
  // A draft runs as the person left it: removed steps dropped, edited fields applied.
  const input = row.tool === DRAFT_TOOL ? { ...row.input, steps: applyDraftChanges((row.input as { steps: DraftStep[] }).steps ?? [], changes) } : row.input;
  const parsed = tool?.schema.safeParse(input);
  if (row.tool === DRAFT_TOOL && (input as { steps: DraftStep[] }).steps.length === 0) {
    return { kind: "done", batchId: null, summary: null, card: null, question: copy.ask.draftEmpty, cards: [], questions: [copy.ask.draftEmpty] };
  }
  if (!tool || !parsed?.success) return { kind: "expired" };
  const batch = openBatch(ctx.db, { transcript: row.transcript, source: "text" });
  const outcome = await runTool(ctx, batch, tool, parsed.data);
  const summaries = outcome.summaries ?? (outcome.summary ? [outcome.summary] : []);
  for (const s of summaries) batch.addSummary(s);
  const cards = outcome.cards ?? (outcome.summary ? [outcome.card ?? cardFromLine(outcome.summary)] : []);
  const questions = outcome.questions ?? (outcome.question ? [outcome.question] : []);
  return {
    kind: "done",
    batchId: summaries.length ? batch.id() : null,
    summary: summaries[0] ?? null,
    card: cards[0] ?? null,
    question: questions[0] ?? null,
    cards,
    questions,
  };
}

/** Drops a pending request. Nothing changes. */
export function cancelPending(ctx: Ctx, id: number): void {
  ctx.db.delete(pendingActions).where(eq(pendingActions.id, id)).run();
}
