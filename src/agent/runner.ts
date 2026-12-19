import type Anthropic from "@anthropic-ai/sdk";
import { copy } from "@/copy";
import { cleanAgentText } from "@/domain/textClean";
import type { Ctx } from "@/server/clock";
import { inBatch, openBatch } from "@/server/actions/service";
import { createJournalEntry } from "@/server/services/journal";
import type { LlmClient } from "@/integrations/claude";
import "./toolset";
import { systemPrompt } from "./prompt";
import { agentTools, toolDefinitions, type AgentTool, type ToolOutcome } from "./tools";

const isAsync = (t: AgentTool) => t.async === true;

export interface AgentResult {
  kind: "journal" | "agent" | "failed" | "not_connected" | "empty";
  transcript: string;
  batchId: number | null;
  saved: string[];
  questions: string[];
  reply: string;
}

const JOURNAL_PREFIX = /^\s*journal\b[\s,.:;!]*/i;
const MAX_TURNS = 6;

export function isJournalTranscript(text: string): boolean {
  return JOURNAL_PREFIX.test(text);
}

/**
 * Handles one utterance. A transcript beginning with "journal" is saved here by plain code,
 * as a private entry, before any model call. Everything else goes to the agent, and every write
 * lands in one batch that Undo reverses.
 */
export async function runUtterance(ctx: Ctx, text: string, source: "voice" | "text", llm: LlmClient | null): Promise<AgentResult> {
  const transcript = text.trim().slice(0, 10_000);
  const base = { transcript, batchId: null, saved: [], questions: [], reply: "" };
  if (!transcript) return { ...base, kind: "empty" };

  if (isJournalTranscript(transcript)) {
    const body = transcript.replace(JOURNAL_PREFIX, "").trim();
    if (!body) return { ...base, kind: "empty" };
    // The batch stores no transcript for journal entries.
    const batch = openBatch(ctx.db, { transcript: null, source });
    inBatch(ctx.db, batch, (w) => {
      w.setTool("journal");
      createJournalEntry(ctx, { text: body }, w);
    });
    batch.addSummary(copy.agent.journalSaved);
    return { ...base, transcript: "", kind: "journal", batchId: batch.id(), saved: [copy.agent.journalSaved] };
  }

  if (!llm) return { ...base, kind: "not_connected" };

  const batch = openBatch(ctx.db, { transcript, source });
  const saved: string[] = [];
  const questions: string[] = [];
  const tools = agentTools();
  const definitions = toolDefinitions();
  const weekday = new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: "UTC" }).format(new Date(`${ctx.today}T12:00:00Z`));
  const system = systemPrompt({ today: ctx.today, weekday, timezone: ctx.settings.timezone, weightUnit: ctx.settings.weightUnit });
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: transcript }];
  let reply = "";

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
      for (const use of toolUses) {
        const tool = tools.find((t) => t.name === use.name);
        if (!tool) {
          results.push({ type: "tool_result", tool_use_id: use.id, is_error: true, content: "Unknown tool" });
          continue;
        }
        // The model's output is a request, not a trusted command: validate it.
        const parsed = tool.schema.safeParse(use.input);
        if (!parsed.success) {
          results.push({ type: "tool_result", tool_use_id: use.id, is_error: true, content: `Invalid input: ${parsed.error.issues.map((i) => i.message).join(", ")}` });
          continue;
        }
        try {
          let outcome: ToolOutcome;
          if (tool.writes && !isAsync(tool)) {
            outcome = inBatch(ctx.db, batch, (w) => {
              w.setTool(tool.name);
              return tool.run(parsed.data, { ctx, writer: w }) as ToolOutcome;
            });
          } else {
            batch.writer.setTool(tool.name);
            outcome = await tool.run(parsed.data, { ctx, writer: batch.writer });
          }
          if (outcome.summary) {
            saved.push(outcome.summary);
            batch.addSummary(outcome.summary);
          }
          if (outcome.question) questions.push(outcome.question);
          results.push({
            type: "tool_result",
            tool_use_id: use.id,
            content: JSON.stringify({ summary: outcome.summary, question: outcome.question, ...(outcome.data !== undefined ? (typeof outcome.data === "object" && outcome.data !== null && !Array.isArray(outcome.data) ? outcome.data : { data: outcome.data }) : {}) }),
          });
        } catch {
          results.push({ type: "tool_result", tool_use_id: use.id, is_error: true, content: "The tool failed. Nothing was saved for this action." });
        }
      }
      messages.push({ role: "user", content: results });
    }
  } catch {
    return { kind: "failed", transcript, batchId: batch.id(), saved, questions, reply: "" };
  }

  return { kind: "agent", transcript, batchId: batch.id(), saved, questions, reply: cleanAgentText(reply) };
}
