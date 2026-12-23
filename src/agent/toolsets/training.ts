// Changing a workout for one day, such as a lighter session when sore. The saved workout stays as it is; Train shows
// the plan for that day instead. Offered inside a draft by the training skill, or used directly when asked outright.
import { z } from "zod";
import { copy } from "@/copy";
import { listRoutines } from "@/server/services/routines";
import { setWorkoutPlan } from "@/server/services/workoutPlans";
import { act, card, when } from "../cards";
import { defineTool, parseDate, pick, registerTool, type AgentTool } from "../tools";

export const planWorkoutTool = defineTool({
  name: "plan_workout",
  description:
    "Change what a workout looks like for one day, today or tomorrow, such as lighter sets when sore. Name the saved workout it changes, or none for a workout on its own. Details are the full session as the person will see it on Train, one exercise per line. Weights must come from their logged sets; never make one up. The saved workout itself is not changed.",
  writes: true,
  schema: z.object({
    workout: z.string().max(80).optional().describe("The saved workout this changes for the day; omit for a workout on its own"),
    date: z.string().max(20).optional().describe("today or tomorrow, or YYYY-MM-DD. Omit for today."),
    details: z.string().min(1).max(2000).describe("The session, one exercise per line, such as Bench press 3 x 5 at 75 kg"),
  }),
  run(input, { ctx, writer }) {
    const date = parseDate(ctx, input.date);
    if (!date || date < ctx.today) return { question: copy.ask.badDate };
    let routineId: number | null = null;
    let name: string = copy.ember.cards.workoutOnItsOwn;
    if (input.workout?.trim()) {
      const p = pick("saved workout", input.workout, listRoutines(ctx));
      if ("question" in p) return p;
      routineId = p.item.id;
      name = p.item.name;
    }
    setWorkoutPlan(ctx, { date, routineId, details: input.details }, writer);
    return {
      summary: copy.saved.workoutPlanned(name, when(ctx, date)),
      card: card("routine", act.workoutPlanned, name, { href: "/train", detail: when(ctx, date) }),
    };
  },
});

registerTool(planWorkoutTool as AgentTool);
