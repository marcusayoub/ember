// Ember's task and task category tools. Each calls the same service the Tasks pages call.
import { act, card, when } from "../cards";
import { z } from "zod";
import { copy } from "@/copy";
import { addDays, formatDate } from "@/domain/dates";
import type { Ctx } from "@/server/clock";
import { linkableMilestones } from "@/server/services/goals";
import { categoryTaskCount, createCategory, deleteCategory, listCategories, moveCategory, renameCategory } from "@/server/services/taskCategories";
import {
  deleteTask,
  linkTask,
  openTasks,
  renameTask,
  rescheduleTask,
  ServiceError,
  setTaskCategory,
  tasksForDate,
  upcomingTasks,
  type TaskView,
} from "@/server/services/tasks";
import { dateField, defineTool, parseDate, pick, registerTool, type AgentTool, type ToolOutcome } from "../tools";

const NONE = /^(none|no category|nothing|no goal|no milestone)$/i;

/** Tasks Ember can act on: every open task, plus today's done ones. */
function actionableTasks(ctx: Ctx): Array<TaskView & { name: string }> {
  const open = openTasks(ctx);
  const doneToday = tasksForDate(ctx, ctx.today).filter((t) => t.completedAt);
  return [...open, ...doneToday.filter((d) => !open.some((o) => o.id === d.id))].map((t) => ({ ...t, name: t.title }));
}

function whenLabel(ctx: Ctx, date: string): string {
  if (date === ctx.today) return copy.ember.today;
  if (date === addDays(ctx.today, 1)) return copy.tasks.tomorrowLower;
  return formatDate(date);
}

function resolveCategory(ctx: Ctx, raw: string): { id: number | null; name: string } | { question: string } {
  if (NONE.test(raw.trim())) return { id: null, name: copy.tasks.categories.none };
  const p = pick("category", raw, listCategories(ctx));
  if ("question" in p) return p;
  return { id: p.item.id, name: p.item.name };
}

const getUpcoming = defineTool({
  name: "get_upcoming",
  description: "Read open tasks scheduled after today, with their date and category.",
  writes: false,
  schema: z.object({ days: z.number().int().min(1).max(60).optional().describe("How many days ahead, default 14") }),
  run(input, { ctx }) {
    const until = addDays(ctx.today, input.days ?? 14);
    return {
      data: {
        tasks: upcomingTasks(ctx)
          .filter((t) => t.scheduledDate <= until)
          .map((t) => ({ title: t.title, date: t.scheduledDate, category: t.categoryName, goal: t.goalTitle })),
      },
    };
  },
});

const updateTask = defineTool({
  name: "update_task",
  description:
    "Change one task: rename it, move it to a date, put it in another category, or link it to a milestone. Give only what changes. Use none for category or milestone to clear it.",
  writes: true,
  schema: z.object({
    task: z.string().min(1).max(300).describe("The task as the person named it"),
    title: z.string().min(1).max(300).optional(),
    date: dateField,
    category: z.string().max(60).optional(),
    milestone: z.string().max(200).optional(),
  }),
  run(input, { ctx, writer }) {
    if (input.title === undefined && input.date === undefined && input.category === undefined && input.milestone === undefined) {
      return { question: copy.ask.whatToChange };
    }
    const p = pick("task", input.task, actionableTasks(ctx));
    if ("question" in p) return p;
    const t = p.item;
    let categoryId: number | null | undefined;
    if (input.category !== undefined) {
      const c = resolveCategory(ctx, input.category);
      if ("question" in c) return c;
      categoryId = c.id;
    }
    let milestoneId: number | null | undefined;
    if (input.milestone !== undefined) {
      if (NONE.test(input.milestone.trim())) milestoneId = null;
      else {
        const m = pick("milestone", input.milestone, linkableMilestones(ctx).map((x) => ({ ...x, name: x.title })));
        if ("question" in m) return m;
        milestoneId = m.item.id;
      }
    }
    let date: string | null = null;
    if (input.date !== undefined) {
      date = parseDate(ctx, input.date);
      if (!date) return { question: copy.ask.badDate };
    }
    if (input.title) renameTask(ctx, t.id, input.title, writer);
    if (date) rescheduleTask(ctx, t.id, date, writer);
    if (categoryId !== undefined) setTaskCategory(ctx, t.id, categoryId, writer);
    if (milestoneId !== undefined) linkTask(ctx, t.id, milestoneId, writer);
    return {
      summary: copy.saved.taskUpdated(input.title?.trim() || t.title),
      card: card("task", date ? act.taskMoved : act.taskUpdated, input.title?.trim() || t.title, { id: t.id, detail: when(ctx, date ?? t.scheduledDate) }),
    };
  },
});

const moveTasksSchema = z.object({
  tasks: z.array(z.string().min(1).max(300)).max(30).optional().describe("Task titles as the person named them"),
  all_open_today: z.boolean().optional().describe("True to move every task still open today"),
  date: dateField,
  category: z.string().max(60).optional().describe("Category to move them into, or none"),
});

type MovePlan = { tasks: TaskView[]; date: string | null; category: { id: number | null; name: string } | null } | { question: string };

function planMove(ctx: Ctx, input: z.infer<typeof moveTasksSchema>): MovePlan {
  if (input.date === undefined && input.category === undefined) return { question: copy.ask.whatToChange };
  let list: TaskView[];
  if (input.all_open_today) {
    list = tasksForDate(ctx, ctx.today).filter((t) => !t.completedAt);
    if (list.length === 0) return { question: copy.ask.nothingOpenToday };
  } else {
    if (!input.tasks?.length) return { question: copy.ask.whichTasks };
    const pool = actionableTasks(ctx);
    list = [];
    for (const name of input.tasks) {
      const p = pick("task", name, pool);
      if ("question" in p) return p;
      if (!list.some((x) => x.id === p.item.id)) list.push(p.item);
    }
  }
  let date: string | null = null;
  if (input.date !== undefined) {
    date = parseDate(ctx, input.date);
    if (!date) return { question: copy.ask.badDate };
  }
  let category: { id: number | null; name: string } | null = null;
  if (input.category !== undefined) {
    const c = resolveCategory(ctx, input.category);
    if ("question" in c) return c;
    category = c;
  }
  return { tasks: list, date, category };
}

function moveTarget(ctx: Ctx, date: string | null, category: { name: string } | null): string {
  if (date && category) return copy.ember.dateAndCategory(whenLabel(ctx, date), category.name);
  if (date) return whenLabel(ctx, date);
  return category?.name ?? "";
}

const moveTasks = defineTool({
  name: "move_tasks",
  description:
    "Move several tasks at once to another date or category, for example everything left today to tomorrow. Moving more than one task shows the person a confirm card first; nothing moves until they tap Confirm.",
  writes: true,
  schema: moveTasksSchema,
  confirm(input, ctx) {
    const plan = planMove(ctx, input);
    if ("question" in plan) return plan;
    if (plan.tasks.length <= 1) return null;
    return { prompt: copy.ember.confirm.moveTasks(plan.tasks.length, moveTarget(ctx, plan.date, plan.category)) };
  },
  run(input, { ctx, writer }): ToolOutcome {
    const plan = planMove(ctx, input);
    if ("question" in plan) return plan;
    for (const t of plan.tasks) {
      if (plan.date) rescheduleTask(ctx, t.id, plan.date, writer);
      if (plan.category) setTaskCategory(ctx, t.id, plan.category.id, writer);
    }
    const target = moveTarget(ctx, plan.date, plan.category);
    const detail = plan.date && plan.category ? copy.ember.cards.inCategory(when(ctx, plan.date), plan.category.name) : plan.date ? when(ctx, plan.date) : plan.category?.name;
    if (plan.tasks.length === 1) {
      const only = plan.tasks[0]!;
      return { summary: copy.saved.taskMovedTo(only.title, target), card: card("task", act.taskMoved, only.title, { id: only.id, detail }) };
    }
    return { summary: copy.saved.tasksMoved(plan.tasks.length, target), card: card("task", act.taskMoved, copy.ember.cards.tasks(plan.tasks.length), { detail }) };
  },
});

const deleteTaskTool = defineTool({
  name: "delete_task",
  description: "Delete one task. The person sees a confirm card first and nothing is deleted until they tap Confirm.",
  writes: true,
  schema: z.object({ task: z.string().min(1).max(300) }),
  confirm(input, ctx) {
    const p = pick("task", input.task, actionableTasks(ctx));
    if ("question" in p) return p;
    return { prompt: copy.ember.confirm.deleteTask(p.item.title) };
  },
  run(input, { ctx, writer }) {
    const p = pick("task", input.task, actionableTasks(ctx));
    if ("question" in p) return p;
    deleteTask(ctx, p.item.id, writer);
    return { summary: copy.saved.taskDeleted(p.item.title), card: card("task", act.taskDeleted, p.item.title, { removed: true }) };
  },
});

function categoryError(e: unknown): ToolOutcome {
  if (e instanceof ServiceError && e.code === "category_exists") return { question: copy.tasks.categories.exists };
  throw e;
}

const createCategoryTool = defineTool({
  name: "create_category",
  description: "Create a task category. It is added at the end of the list.",
  writes: true,
  schema: z.object({ name: z.string().min(1).max(60) }),
  run(input, { ctx, writer }) {
    try {
      const c = createCategory(ctx, input.name, writer);
      return { summary: copy.saved.categoryCreated(c.name), card: card("category", act.categoryCreated, c.name) };
    } catch (e) {
      return categoryError(e);
    }
  },
});

const renameCategoryTool = defineTool({
  name: "rename_category",
  description: "Rename a task category.",
  writes: true,
  schema: z.object({ category: z.string().min(1).max(60), name: z.string().min(1).max(60) }),
  run(input, { ctx, writer }) {
    const p = pick("category", input.category, listCategories(ctx));
    if ("question" in p) return p;
    try {
      renameCategory(ctx, p.item.id, input.name, writer);
      return { summary: copy.saved.categoryRenamed(p.item.name, input.name.trim()), card: card("category", act.categoryRenamed(p.item.name), input.name.trim()) };
    } catch (e) {
      return categoryError(e);
    }
  },
});

const reorderCategoryTool = defineTool({
  name: "reorder_category",
  description: "Move a task category one place up or down in the list.",
  writes: true,
  schema: z.object({ category: z.string().min(1).max(60), direction: z.enum(["up", "down"]) }),
  run(input, { ctx, writer }) {
    const p = pick("category", input.category, listCategories(ctx));
    if ("question" in p) return p;
    moveCategory(ctx, p.item.id, input.direction, writer);
    return { summary: copy.saved.categoryMoved(p.item.name, input.direction), card: card("category", act.categoryMoved(input.direction), p.item.name) };
  },
});

const deleteCategorySchema = z.object({
  category: z.string().min(1).max(60),
  move_to: z.string().max(60).optional().describe("Category its tasks move to. Omit or use none for no category"),
});

function planCategoryDelete(ctx: Ctx, input: z.infer<typeof deleteCategorySchema>) {
  const all = listCategories(ctx);
  const p = pick("category", input.category, all);
  if ("question" in p) return p;
  let moveTo: { id: number | null; name: string } = { id: null, name: copy.tasks.categories.none };
  if (input.move_to && !NONE.test(input.move_to.trim())) {
    const m = pick("category", input.move_to, all.filter((c) => c.id !== p.item.id));
    if ("question" in m) return m;
    moveTo = { id: m.item.id, name: m.item.name };
  }
  return { category: p.item, moveTo, count: categoryTaskCount(ctx, p.item.id) };
}

const deleteCategoryTool = defineTool({
  name: "delete_category",
  description:
    "Delete a task category. Its tasks move to another category, or to no category. The person sees a confirm card first and nothing changes until they tap Confirm.",
  writes: true,
  schema: deleteCategorySchema,
  confirm(input, ctx) {
    const plan = planCategoryDelete(ctx, input);
    if ("question" in plan) return plan;
    return { prompt: copy.ember.confirm.deleteCategory(plan.category.name, plan.count, plan.moveTo.name) };
  },
  run(input, { ctx, writer }) {
    const plan = planCategoryDelete(ctx, input);
    if ("question" in plan) return plan;
    deleteCategory(ctx, plan.category.id, plan.moveTo.id, writer);
    return { summary: copy.saved.categoryDeleted(plan.category.name), card: card("category", act.categoryDeleted, plan.category.name, { removed: true }) };
  },
});

for (const t of [getUpcoming, updateTask, moveTasks, deleteTaskTool, createCategoryTool, renameCategoryTool, reorderCategoryTool, deleteCategoryTool]) {
  registerTool(t as unknown as AgentTool);
}
