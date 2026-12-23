// Ember's coaching tools: open_skill reads a short guide only when coaching is needed, and suggest_habit_change offers
// one change to a habit as a card the person accepts with a tap. Nothing changes until they do.
import { z } from "zod";
import { copy } from "@/copy";
import { listHabits } from "@/server/services/habits";
import { readSkill, SKILL_NAMES } from "../skills";
import { defineTool, pick, registerTool, type AgentTool } from "../tools";
import { updateHabitTool } from "./habits";

const openSkill = defineTool({
  name: "open_skill",
  description: "Read one of Ember's coaching guides before coaching. Open one only when the person wants help, advice or a plan, never for plain logging, edits or questions about numbers.",
  writes: false,
  schema: z.object({ name: z.enum(SKILL_NAMES) }),
  run(input) {
    return { data: { skill: input.name, guide: readSkill(input.name) } };
  },
});

const suggestSchema = z.object({
  habit: z.string().min(1).max(100),
  note: z.string().min(1).max(140).optional().describe("A cue or reminder shown under the habit's name, such as After morning coffee"),
  kind: z.enum(["yes_no", "measured"]).optional(),
  target: z.number().positive().max(100000).optional().describe("A smaller or new daily amount for a measured habit"),
  unit: z.string().max(30).optional(),
  frequency: z.enum(["daily", "weekly"]).optional(),
  times_per_week: z.number().int().min(1).max(6).optional(),
});

/** The change in plain words, such as "3 times a week" or "with the note After coffee". */
function describe(input: z.infer<typeof suggestSchema>, unit: string | null): string[] {
  const s = copy.ember.suggest;
  const parts: string[] = [];
  if (input.frequency === "weekly" || input.times_per_week !== undefined) parts.push(s.timesPerWeek(input.times_per_week ?? 3));
  else if (input.frequency === "daily") parts.push(s.daily);
  if (input.kind === "yes_no") parts.push(s.yesNo);
  if (input.target !== undefined) parts.push(s.target(input.target, input.unit ?? unit ?? ""));
  if (input.note) parts.push(s.note(input.note));
  return parts;
}

const suggestHabitChange = defineTool({
  name: "suggest_habit_change",
  description:
    "Offer one change to a habit while coaching: a smaller target, fewer times a week, or a cue in its note. The person sees a card with Accept and Not now; the change is made only if they tap Accept. Use it instead of update_habit when the change is your idea.",
  writes: true,
  schema: suggestSchema,
  confirm(input, ctx) {
    const p = pick("habit", input.habit, listHabits(ctx));
    if ("question" in p) return p;
    const parts = describe(input, p.item.version.unit);
    if (parts.length === 0) return { question: copy.ask.whatToChange };
    return { prompt: copy.ember.suggest.prompt(p.item.name, parts), suggestion: true };
  },
  run(input, t) {
    return updateHabitTool.run(input, t);
  },
});

for (const tool of [openSkill, suggestHabitChange]) registerTool(tool as unknown as AgentTool);
