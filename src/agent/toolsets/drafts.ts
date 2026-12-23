// Drafts and day planning. draft_plan offers several steps as one card; nothing runs until the person approves,
// then every step runs in one batch so one Undo reverses it. get_day_context gathers what a day plan needs.
import { z } from "zod";
import { copy, formatTime } from "@/copy";
import { draftFields, type DraftStep } from "@/domain/drafts";
import { cleanAgentText } from "@/domain/textClean";
import type { ActionCard } from "@/domain/actionCards";
import { dayCalendar } from "@/server/services/calendar";
import { healthView } from "@/server/services/health";
import { listHabits } from "@/server/services/habits";
import { tasksForDate, openTasks } from "@/server/services/tasks";
import { dateField, defineTool, parseDate, registerTool, untrusted, agentTools, type AgentTool, type ToolOutcome } from "../tools";

/** What a draft may hold: changes that are safe to batch and that Undo reverses. Never a delete. */
export const DRAFT_TOOLS = [
  "propose_time_block",
  "reschedule_task",
  "create_task",
  "update_task",
  "create_habit",
  "update_habit",
  "create_goal",
  "create_milestone",
  "log_workout",
  "update_saved_workout",
  "plan_workout",
] as const;

const stepSchema = z.object({
  tool: z.enum(DRAFT_TOOLS),
  input: z.record(z.string(), z.unknown()).describe("The input for that tool, exactly as you would call it"),
  label: z.string().min(1).max(120).describe("One short line for the card, such as 09:00 Northwind proposal, 90 minutes"),
});

export const draftSchema = z.object({
  title: z.string().min(1).max(80).describe("A short title, such as Your plan for today"),
  steps: z.array(stepSchema).min(1).max(10),
});

function toolFor(name: string): AgentTool | undefined {
  return agentTools().find((t) => t.name === name);
}

const draftPlan = defineTool({
  name: "draft_plan",
  description:
    "Offer a plan of several changes as one draft card, such as a day plan of time blocks and moved tasks. Each step is a call to one of the allowed tools with its input. The person can remove or edit steps, then Approve all; nothing changes until then, and calendar blocks stay suggestions they approve on the Calendar page. Use it whenever you plan rather than act on a direct request.",
  writes: true,
  async: true,
  schema: draftSchema,
  confirm(input) {
    for (const s of input.steps) {
      const tool = toolFor(s.tool);
      if (!tool || !tool.schema.safeParse(s.input).success) return { question: copy.ask.draftStep(cleanAgentText(s.label)) };
    }
    return {
      prompt: cleanAgentText(input.title),
      draft: { steps: input.steps.map((s) => ({ label: cleanAgentText(s.label), fields: draftFields(s as DraftStep), ...(s.tool === "propose_time_block" ? { calendar: true } : {}) })) },
    };
  },
  async run(input, { ctx, writer }) {
    const summaries: string[] = [];
    const cards: ActionCard[] = [];
    const questions: string[] = [];
    for (const s of input.steps) {
      const tool = toolFor(s.tool);
      const parsed = tool?.schema.safeParse(s.input);
      if (!tool || !parsed?.success) {
        questions.push(copy.ask.draftStep(cleanAgentText(s.label)));
        continue;
      }
      writer.setTool(tool.name);
      const out = (await tool.run(parsed.data, { ctx, writer })) as ToolOutcome;
      if (out.summary) {
        summaries.push(out.summary);
        if (out.card) cards.push(out.card);
      }
      if (out.question) questions.push(out.question);
    }
    return { summary: summaries[0], card: cards[0], summaries, cards, questions };
  },
});

const getDayContext = defineTool({
  name: "get_day_context",
  description: "Read what planning a day needs: its open tasks, the habits still due, calendar events and free time, and this morning's recovery from Whoop.",
  writes: false,
  async: true,
  schema: z.object({ date: dateField }),
  async run(input, { ctx }) {
    const date = parseDate(ctx, input.date) ?? ctx.today;
    const tz = ctx.settings.timezone;
    const tasks = (date === ctx.today ? openTasks(ctx).filter((t) => t.scheduledDate <= date) : tasksForDate(ctx, date).filter((t) => !t.completedAt)).map((t) => ({
      title: t.title,
      category: t.categoryName,
      putOffTimes: t.rolloverCount,
    }));
    const habits =
      date === ctx.today
        ? listHabits(ctx)
            .filter((h) => h.streak.today.due && !h.streak.today.complete)
            .map((h) => ({ name: h.name, target: h.version.target, unit: h.version.unit, note: h.note }))
        : listHabits(ctx).map((h) => ({ name: h.name, frequency: h.version.frequency, note: h.note }));
    const cal = await dayCalendar(ctx, date);
    const h = date === ctx.today ? healthView(ctx).today : null;
    return {
      data: {
        date,
        tasks,
        habits,
        calendar: cal
          ? {
              connected: true,
              events: cal.events.map((e) => ({ ...untrusted(e.title), start: e.allDay ? null : formatTime(e.start, tz), end: e.allDay ? null : formatTime(e.end, tz), allDay: e.allDay })),
              freeBlocks: cal.free.map((f) => ({ from: formatTime(f.start, tz), to: formatTime(f.end, tz), minutes: Math.round((f.end.getTime() - f.start.getTime()) / 60_000) })),
            }
          : { connected: false },
        recovery:
          h && h.isToday
            ? { sleepPerformance: h.sleepPerformance, hrv: h.hrv, hrvAverage: h.averages.hrv ?? null, restingHr: h.restingHr, restingHrAverage: h.averages.restingHr ?? null }
            : null,
      },
    };
  },
});

for (const t of [draftPlan, getDayContext]) registerTool(t as unknown as AgentTool);
