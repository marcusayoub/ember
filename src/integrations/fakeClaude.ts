import type Anthropic from "@anthropic-ai/sdk";
import { guessGroup } from "@/domain/habitGroups";
import { SUGGEST_GROUP_SYSTEM } from "@/server/services/habitSuggest";
import type { LlmClient, LlmRequest } from "./claude";

/**
 * A deterministic stand in for the language model, used in demo mode and tests.
 * It understands a small set of phrasings and answers with tool calls like the real model would.
 */
let counter = 0;
const nextId = () => `toolu_fake_${++counter}`;

function message(content: Anthropic.ContentBlock[], stop: Anthropic.Message["stop_reason"]): Anthropic.Message {
  return {
    id: `msg_fake_${++counter}`,
    type: "message",
    role: "assistant",
    model: "fake",
    content,
    stop_reason: stop,
    stop_sequence: null,
    usage: { input_tokens: 0, output_tokens: 0 } as Anthropic.Usage,
  } as Anthropic.Message;
}

function toolUse(name: string, input: Record<string, unknown>): Anthropic.ContentBlock {
  return { type: "tool_use", id: nextId(), name, input } as Anthropic.ContentBlock;
}

function text(t: string): Anthropic.ContentBlock {
  return { type: "text", text: t, citations: null } as Anthropic.ContentBlock;
}

const NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, twenty: 20, thirty: 30 };
const num = (s: string | undefined) => (s === undefined ? undefined : (NUM[s.toLowerCase()] ?? Number(s)));

/** Splits "I ran, finished my reading and benched 185 for 3 sets of 5" into clauses. */
export function clauses(transcript: string): string[] {
  return transcript
    .replace(/[.!?]+/g, ",")
    .split(/,|\band then\b|\band\b|\bthen\b/i)
    .map((c) => c.trim())
    .filter(Boolean);
}

export function planFromTranscript(transcript: string, toolNames: Set<string>): Anthropic.ContentBlock[] {
  const out: Anthropic.ContentBlock[] = [];
  const lower = transcript.toLowerCase();

  // The weekly check in: numbers first, then a structured reply (see weeklyReply).
  if (WEEK.test(lower) && toolNames.has("get_stats")) {
    out.push(toolUse("get_stats", { topic: "habits", days: 7 }));
    return out;
  }

  if (/^\s*(what|how|show|tell)\b/.test(lower)) {
    if (/\blibrary\b|\bsaved?\b|\babout\b/.test(lower) && toolNames.has("search_library")) {
      const q = lower.replace(/^.*?\babout\b/, "").replace(/[?]/g, "").trim();
      out.push(toolUse("search_library", { query: q || lower }));
    } else if (/journal|feel|mood/.test(lower) && toolNames.has("read_shared_journal")) {
      out.push(toolUse("read_shared_journal", {}));
    } else if (toolNames.has("get_today")) {
      out.push(toolUse("get_today", {}));
    }
    return out;
  }

  // Whole message phrasings Ember's demo understands, checked before splitting into clauses.
  let whole: RegExpMatchArray | null;
  if ((whole = transcript.match(/^\s*add\s+['"]?(.+?)['"]?\s+to\s+(?:my\s+)?([A-Za-z][\w /]{1,40})\s*$/i)) && !/^(a\s+)?task\b/i.test(whole[1] ?? "")) {
    out.push(toolUse("create_task", { title: whole[1], category: whole[2] }));
    return out;
  }
  if (/^\s*plan\s+my\s+day\s*$/i.test(transcript) && toolNames.has("draft_plan")) {
    out.push(
      toolUse("draft_plan", {
        title: "Your plan for tomorrow",
        steps: [
          { tool: "propose_time_block", input: { title: "Statistics module 3 quiz", date: "tomorrow", at: "09:00", minutes: 60 }, label: "09:00 Statistics module 3 quiz, 60 minutes" },
          { tool: "propose_time_block", input: { title: "Buy groceries", date: "tomorrow", at: "17:00", minutes: 30 }, label: "17:00 Buy groceries, 30 minutes" },
          { tool: "reschedule_task", input: { task: "File expense receipts", date: "tomorrow" }, label: "Move File expense receipts to tomorrow" },
        ],
      }),
    );
    return out;
  }
  if (/^\s*i'?m\s+sore,?\s+adjust\s+today'?s\s+workout\s*$/i.test(transcript) && toolNames.has("draft_plan")) {
    out.push(
      toolUse("draft_plan", {
        title: "A lighter session today",
        steps: [{ tool: "plan_workout", input: { details: "Bench press 2 x 5 at 75 kg\nOverhead press 2 x 6 at 40 kg\nEasy walk, 20 minutes" }, label: "Lighter push session today" }],
      }),
    );
    return out;
  }
  if (/^\s*do\s+my\s+weekly\s+review\s*$/i.test(transcript) && toolNames.has("draft_plan")) {
    out.push(
      toolUse("draft_plan", {
        title: "Next week's focus",
        steps: [
          { tool: "create_task", input: { title: "Send two client proposals", date: "tomorrow" }, label: "Send two client proposals, tomorrow" },
          { tool: "update_habit", input: { habit: "Stretch", note: "Five minutes after the run" }, label: "Stretch, five minutes after the run" },
        ],
      }),
    );
    return out;
  }
  if (/^\s*break\s+down\s+my\s+goal\s+to\s+run\s+a\s+half\s+marathon\s*$/i.test(transcript) && toolNames.has("draft_plan")) {
    out.push(
      toolUse("draft_plan", {
        title: "Half marathon breakdown",
        steps: [
          { tool: "create_milestone", input: { goal: "Run a half marathon", title: "Run 18 km", measure: "One continuous 18 km run" }, label: "Milestone Run 18 km" },
          { tool: "create_task", input: { title: "Plan this weekend's long run", date: "tomorrow", milestone: "Run 16 km" }, label: "Plan this weekend's long run, tomorrow" },
        ],
      }),
    );
    return out;
  }
  if ((whole = transcript.match(/^\s*remember\s+(?:that\s+)?(.+?)\s*$/i)) && toolNames.has("remember")) {
    const said = whole[1] ?? "";
    out.push(toolUse("remember", { text: said.charAt(0).toUpperCase() + said.slice(1), topic: "routine" }));
    return out;
  }
  if ((whole = transcript.match(/^\s*i\s+keep\s+missing\s+(?:my\s+)?(.+?),?\s+help\s*$/i)) && toolNames.has("suggest_habit_change")) {
    out.push(toolUse("open_skill", { name: "habit_coaching" }));
    out.push(toolUse("suggest_habit_change", { habit: whole[1], note: "Right after waking up" }));
    return out;
  }
  if ((whole = transcript.match(/^\s*make\s+a\s+group\s+called\s+(.+?)\s+and\s+move\s+(?:my\s+)?(.+?)\s+into\s+it\s*$/i)) && toolNames.has("create_habit_group")) {
    out.push(toolUse("create_habit_group", { name: whole[1] }));
    out.push(toolUse("update_habit", { habit: whole[2], group: whole[1] }));
    return out;
  }
  if ((whole = transcript.match(/^\s*check\s+off\s+(?:my\s+)?(.+?)\s*$/i))) {
    out.push(toolUse("log_habit", { habit: whole[1], complete: true }));
    return out;
  }
  if ((whole = transcript.match(/^\s*(?:delete|remove)\s+(?:the\s+task\s+|my\s+)?(.+?)\s*$/i)) && toolNames.has("delete_task")) {
    out.push(toolUse("delete_task", { task: whole[1] }));
    return out;
  }
  if ((whole = transcript.match(/^\s*move\s+everything\s+(?:left\s+)?(?:today\s+)?to\s+tomorrow\s*$/i)) && toolNames.has("move_tasks")) {
    out.push(toolUse("move_tasks", { all_open_today: true, date: "tomorrow" }));
    return out;
  }

  for (const c of clauses(transcript)) {
    const l = c.toLowerCase();
    let m: RegExpMatchArray | null;
    if ((m = l.match(/(bench(?:ed| pressed)?|squat(?:ted)?|deadlift(?:ed)?|press(?:ed)?|row(?:ed)?)\s+(\d+(?:\.\d+)?)\s*(kg|kilos|lb|lbs|pounds)?\s+(?:for\s+)?(\w+)\s+sets?\s+of\s+(\w+)/))) {
      const names: Record<string, string> = { bench: "Bench press", squat: "Back squat", deadlift: "Deadlift", press: "Overhead press", row: "Barbell row" };
      const key = Object.keys(names).find((k) => (m?.[1] ?? "").startsWith(k)) ?? "bench";
      const w = m;
      const unit = w[3] && /kg|kilo/.test(w[3]) ? "kg" : w[3] ? "lb" : undefined;
      if (toolNames.has("log_workout")) {
        out.push(
          toolUse("log_workout", {
            exercises: [{ name: names[key], sets: Array.from({ length: num(w[4]) ?? 1 }, () => ({ reps: num(w[5]) ?? 1, weight: Number(w[2]) })), unit }],
          }),
        );
      }
    } else if ((m = l.match(/^(?:add|create|remind me to|new task:?)\s+(?:a\s+)?(?:task\s+)?(?:to\s+)?(.+)$/))) {
      out.push(toolUse("create_task", { title: c.slice(c.length - (m[1] ?? "").length) }));
    } else if ((m = l.match(/^(?:save|note)\s+(?:a\s+)?(?:note|learning)?:?\s*(?:that\s+)?(.+)$/)) && toolNames.has("save_learning")) {
      out.push(toolUse("save_learning", { type: "note", title: (m[1] ?? "").slice(0, 60), body: c.slice(c.length - (m[1] ?? "").length) }));
    } else if ((m = l.match(/(?:read|reading)\s+(\w+)\s+pages|(\w+)\s+pages/))) {
      out.push(toolUse("log_habit", { habit: "reading", amount: num(m[1] ?? m[2]) }));
    } else if ((m = l.match(/(\w+)\s+(?:minutes|mins)\s+of\s+(.+)/))) {
      out.push(toolUse("log_habit", { habit: m[2] ?? "", amount: num(m[1]) }));
    } else if (/\b(ran|run|running|jog(?:ged)?)\b/.test(l)) {
      out.push(toolUse("log_habit", { habit: "run" }));
    } else if ((m = l.match(/(?:finished|did|done with|completed)\s+(?:my\s+|the\s+)?(.+)/))) {
      const what = (m[1] ?? "").trim();
      const isHabit = /reading|prayer|stretch|meditat|deep work/.test(what);
      out.push(isHabit ? toolUse("log_habit", { habit: what, complete: true }) : toolUse("complete_task", { task: what }));
    } else if ((m = l.match(/(?:move|reschedule)\s+(.+?)\s+to\s+(\d{4}\s\d{2}\s\d{2}|tomorrow)/))) {
      out.push(toolUse("reschedule_task", { task: m[1], date: m[2] }));
    }
  }
  return out;
}

const WEEK = /\bhow (?:was|is|did) my week\b/i;

/** The reply blocks the real model is asked to send for a weekly check in. */
function weeklyReply(): Anthropic.ContentBlock {
  return toolUse("reply", {
    blocks: [
      { type: "line", text: "Here is your last 7 days" },
      {
        type: "stats",
        tiles: [
          { stat: "habits_overall", days: 7 },
          { stat: "habit_consistency", habit: "Reading", days: 7 },
          { stat: "tasks_done", days: 7 },
          { stat: "workouts", days: 7 },
        ],
      },
      { type: "rows", kind: "habits" },
      { type: "tip", text: "Reading slips on busy days, so try 5 pages straight after dinner" },
      { type: "choices", options: ["Plan my day", "What is left today?"] },
    ],
  });
}

/** The newest message the person typed, skipping tool results. */
function lastTyped(req: LlmRequest): string {
  const m = [...req.messages].reverse().find((x) => x.role === "user" && typeof x.content === "string");
  return typeof m?.content === "string" ? m.content : "";
}

function lastUser(req: LlmRequest): Anthropic.MessageParam | undefined {
  return [...req.messages].reverse().find((m) => m.role === "user");
}

export function fakeClaude(): LlmClient {
  return {
    kind: "fake",
    async create(req) {
      // A habit's group: a keyword guess from the user's own group names.
      if (req.system === SUGGEST_GROUP_SYSTEM) {
        const ask = lastUser(req);
        const { habit, groups } = JSON.parse(typeof ask?.content === "string" ? ask.content : "{}") as { habit?: string; groups?: string[] };
        return message([text(guessGroup(habit ?? "", groups ?? []) ?? "None")], "end_turn");
      }
      // The morning brief's coaching line: the longest streak still due today, with its real numbers.
      if (typeof req.system === "string" && req.system.startsWith("You write one short coaching line")) {
        const ask = lastUser(req);
        const facts = typeof ask?.content === "string" ? ask.content.split("\n") : [];
        let best: { name: string; n: number; unit: string } | null = null;
        for (const f of facts) {
          const m = /^FACT: Habit (.+?): current streak (\d+) (days|weeks), best \d+ \w+, still due today$/.exec(f);
          if (m && Number(m[2]) > (best?.n ?? 0)) best = { name: m[1] ?? "", n: Number(m[2]), unit: m[3] ?? "days" };
        }
        return message([text(best ? `Your ${best.name} streak is at ${best.n} ${best.unit}\nKeep it going today` : "One small step today is enough")], "end_turn");
      }
      const user = lastUser(req);
      const toolNames = new Set((req.tools ?? []).map((t) => t.name));
      // After tool results, finish with a short reply built from what the tools said.
      if (user && Array.isArray(user.content) && user.content.some((b) => b.type === "tool_result")) {
        if (WEEK.test(lastTyped(req)) && toolNames.has("reply")) return message([weeklyReply()], "tool_use");
        const results = user.content.filter((b) => b.type === "tool_result") as Anthropic.ToolResultBlockParam[];
        const lines: string[] = [];
        for (const r of results) {
          const raw = typeof r.content === "string" ? r.content : "";
          try {
            const parsed = JSON.parse(raw) as {
              summary?: string;
              question?: string;
              confirm_shown?: boolean;
              results?: Array<{ id: number; title: string }>;
              tasks?: Array<{ title: string; done: boolean }>;
            };
            if (parsed.confirm_shown) lines.push("Tap Confirm to go ahead");
            else if (parsed.question) lines.push(parsed.question);
            else if (parsed.tasks) {
              const open = parsed.tasks.filter((t) => !t.done).map((t) => t.title);
              lines.push(open.length ? `Still open today: ${open.join(", ")}` : "Nothing is left open today");
            }
            else if (parsed.results) {
              lines.push(parsed.results.length ? parsed.results.slice(0, 3).map((x) => `[${x.title}](/library/${x.id})`).join(", ") : "Nothing in the library matches");
            } else if (parsed.summary) lines.push(parsed.summary);
          } catch {
            /* ignore */
          }
        }
        return message([text(lines.join("\n") || "Done")], "end_turn");
      }
      // The check in writer: echo the facts as lines.
      if (!req.tools || req.tools.length === 0) {
        const content = typeof user?.content === "string" ? user.content : "";
        // Library questions: cite the first matching items, as the real model is asked to.
        const lib = /<library_items>\n([\s\S]*?)\n<\/library_items>/.exec(content);
        if (lib?.[1]) {
          const items = JSON.parse(lib[1]) as Array<{ title: string; link: string }>;
          return message([text(`These items in your library cover it\n${items.slice(0, 2).map((i) => `[${i.title}](${i.link})`).join(" and ")}`)], "end_turn");
        }
        const facts = content.split("\n").filter((l) => l.startsWith("FACT:")).map((l) => l.slice(5).trim());
        return message([text(facts.join("\n"))], "end_turn");
      }
      const transcript = typeof user?.content === "string" ? user.content : "";
      // The evening check in reply: log what was done, offer one thing for tomorrow, and finish the check in.
      const systemText = Array.isArray(req.system) ? req.system.map((b) => b.text).join("\n") : (req.system ?? "");
      if (systemText.includes("reply to the evening check in") && toolNames.has("finish_checkin") && /did my reading/i.test(transcript)) {
        return message(
          [
            toolUse("log_habit", { habit: "Reading", complete: true }),
            toolUse("draft_plan", { title: "For tomorrow", steps: [{ tool: "create_task", input: { title: "Run before work", date: "tomorrow" }, label: "Run before work, tomorrow" }] }),
            toolUse("finish_checkin", { kind: "night" }),
          ],
          "tool_use",
        );
      }
      const plan = planFromTranscript(transcript, toolNames);
      if (plan.length === 0) return message([text("I could not tell what to save\nTry naming the habit, task or exercise")], "end_turn");
      return message(plan, "tool_use");
    },
  };
}
