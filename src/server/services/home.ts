import { linkedPercentage } from "@/domain/alignment";
import type { Ctx } from "../clock";
import { findNextMilestone } from "./goals";
import { listHabits } from "./habits";
import { allTasksForAlignment, tasksForDate } from "./tasks";

/** Everything Home needs: today's habits and tasks first, then the alignment line. */
export function getHome(ctx: Ctx) {
  const habits = listHabits(ctx).filter((h) => h.streak.today.due);
  const tasks = tasksForDate(ctx, ctx.today);
  return {
    habits,
    tasks,
    alignment: linkedPercentage(allTasksForAlignment(ctx), ctx.today),
    next: findNextMilestone(ctx),
  };
}

export type HomeData = ReturnType<typeof getHome>;
