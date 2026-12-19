// Registers tools that belong to later phases. Imported once by the runner.
import { z } from "zod";
import { copy } from "@/copy";
import { addDays, isDateStr } from "@/domain/dates";
import { toKg, displayWeight } from "@/domain/units";
import { appendToWorkout, listExercises, listWorkouts } from "@/server/services/workouts";
import { defineTool, registerTool, type AgentTool } from "./tools";
import { matchByName } from "./match";

const logWorkout = defineTool({
  name: "log_workout",
  description:
    "Log exercises with their sets to today's workout or a stated date. Give every set with reps and weight as the person said them. Leave weight out only for bodyweight exercises with no added weight.",
  writes: true,
  schema: z.object({
    date: z.string().max(20).optional().describe("YYYY-MM-DD, today or yesterday. Omit for today."),
    exercises: z
      .array(
        z.object({
          name: z.string().min(1).max(100),
          unit: z.enum(["kg", "lb"]).optional().describe("Only if the person named a unit; otherwise their setting is used"),
          sets: z
            .array(z.object({ reps: z.number().int().min(1).max(500), weight: z.number().min(0).max(1000).optional(), warmup: z.boolean().optional() }))
            .min(1)
            .max(30),
        }),
      )
      .min(1)
      .max(15),
  }),
  run(input, { ctx, writer }) {
    const raw = input.date?.trim().toLowerCase();
    const date = !raw || raw === "today" ? ctx.today : raw === "yesterday" ? addDays(ctx.today, -1) : isDateStr(raw) ? raw : null;
    if (!date || date > ctx.today) return { question: copy.ask.badDate };
    const catalog = listExercises(ctx);
    const resolved: Array<{ exerciseId: number; sets: Array<{ reps: number; weightKg: number; isWarmup: boolean }> }> = [];
    for (const ex of input.exercises) {
      const m = matchByName(ex.name, catalog);
      if (m.kind === "none") return { question: copy.ask.notFound("exercise", ex.name) };
      if (m.kind === "ambiguous") return { question: copy.ask.which("exercise", m.options[0]?.name ?? "", m.options[1]?.name ?? "") };
      const unit = ex.unit ?? ctx.settings.weightUnit;
      if (!m.item.isBodyweight && ex.sets.some((s) => s.weight === undefined)) return { question: copy.ask.weight(m.item.name) };
      resolved.push({ exerciseId: m.item.id, sets: ex.sets.map((s) => ({ reps: s.reps, weightKg: toKg(s.weight ?? 0, unit), isWarmup: Boolean(s.warmup) })) });
    }
    const { sets } = appendToWorkout(ctx, date, resolved, writer);
    return { summary: copy.saved.workout(resolved.length, sets) };
  },
});

const getWorkouts = defineTool({
  name: "get_workouts",
  description: "Read recent workouts with every set, in the person's weight unit.",
  writes: false,
  schema: z.object({ days: z.number().int().min(1).max(90).optional().describe("How many days back, default 14") }),
  run(input, { ctx }) {
    const unit = ctx.settings.weightUnit;
    const list = listWorkouts(ctx, { from: addDays(ctx.today, -(input.days ?? 14)), to: ctx.today, limit: 30 });
    return {
      data: {
        unit,
        workouts: list.map((w) => ({
          date: w.date,
          exercises: w.exercises.map((e) => ({
            name: e.exercise.name,
            sets: e.sets.map((s) => ({ reps: s.reps, weight: Number(displayWeight(s.weightKg, unit)), warmup: s.isWarmup })),
          })),
        })),
      },
    };
  },
});

registerTool(logWorkout as AgentTool);
registerTool(getWorkouts as AgentTool);
