import { describe, expect, it } from "vitest";
import {
  categoryTaskCount,
  createCategory,
  deleteCategory,
  listCategories,
  moveCategory,
  renameCategory,
  reorderCategories,
  setCategoryCollapsed,
} from "@/server/services/taskCategories";
import { createTask, deleteTask, getTask, reorderTasks, setTaskCategory, setTaskDone, tasksForDate, upcomingTasks } from "@/server/services/tasks";
import { ctxAt, testDb } from "./helpers";

const NOW = "2026-12-18T12:00:00Z";
const setup = () => {
  const db = testDb();
  const ctx = ctxAt(db, NOW);
  const [career, academics, life] = listCategories(ctx);
  return { ctx, career: career!, academics: academics!, life: life! };
};
const names = (ctx: ReturnType<typeof setup>["ctx"]) => listCategories(ctx).map((c) => c.name);

describe("task categories", () => {
  it("starts with the three categories from the migration, in order and open", () => {
    const { ctx } = setup();
    const list = listCategories(ctx);
    expect(list.map((c) => c.name)).toEqual(["Entrepreneurship / Career", "Academics", "Life"]);
    expect(list.every((c) => !c.collapsed)).toBe(true);
  });

  it("creates at the end and refuses a duplicate name, ignoring case", () => {
    const { ctx } = setup();
    createCategory(ctx, "  Health  ");
    expect(names(ctx)).toEqual(["Entrepreneurship / Career", "Academics", "Life", "Health"]);
    expect(() => createCategory(ctx, "life")).toThrow("category_exists");
    expect(() => createCategory(ctx, "   ")).toThrow();
  });

  it("renames, allowing a change of case on itself but not another category's name", () => {
    const { ctx, academics } = setup();
    renameCategory(ctx, academics.id, "Uni");
    renameCategory(ctx, academics.id, "UNI");
    expect(names(ctx)[1]).toBe("UNI");
    expect(() => renameCategory(ctx, academics.id, "LIFE")).toThrow("category_exists");
  });

  it("moves up and down, and does nothing past either end", () => {
    const { ctx, career, life } = setup();
    moveCategory(ctx, life.id, "up");
    expect(names(ctx)).toEqual(["Entrepreneurship / Career", "Life", "Academics"]);
    moveCategory(ctx, career.id, "down");
    expect(names(ctx)).toEqual(["Life", "Entrepreneurship / Career", "Academics"]);
    moveCategory(ctx, life.id, "up");
    moveCategory(ctx, listCategories(ctx).at(-1)!.id, "down");
    expect(names(ctx)).toEqual(["Life", "Entrepreneurship / Career", "Academics"]);
  });

  it("remembers whether a category is open or closed", () => {
    const { ctx, life } = setup();
    setCategoryCollapsed(ctx, life.id, true);
    expect(listCategories(ctx).find((c) => c.id === life.id)!.collapsed).toBe(true);
    setCategoryCollapsed(ctx, life.id, false);
    expect(listCategories(ctx).find((c) => c.id === life.id)!.collapsed).toBe(false);
  });

  it("counts only today's open tasks on each header", () => {
    const { ctx, life } = setup();
    createTask(ctx, { title: "Open today", categoryId: life.id });
    const done = createTask(ctx, { title: "Done today", categoryId: life.id });
    setTaskDone(ctx, done.id, true);
    const gone = createTask(ctx, { title: "Deleted today", categoryId: life.id });
    deleteTask(ctx, gone.id);
    createTask(ctx, { title: "Tomorrow", categoryId: life.id, scheduledDate: "2026-12-19" });
    createTask(ctx, { title: "No category today" });
    expect(listCategories(ctx).find((c) => c.id === life.id)!.openToday).toBe(1);
    expect(categoryTaskCount(ctx, life.id)).toBe(3);
  });

  it("deletes a category after moving every task to the chosen category", () => {
    const { ctx, academics, life } = setup();
    const a = createTask(ctx, { title: "Quiz", categoryId: academics.id });
    const b = createTask(ctx, { title: "Essay", categoryId: academics.id, scheduledDate: "2026-12-22" });
    const c = createTask(ctx, { title: "Old", categoryId: academics.id });
    deleteTask(ctx, c.id);
    deleteCategory(ctx, academics.id, life.id);
    expect(names(ctx)).toEqual(["Entrepreneurship / Career", "Life"]);
    for (const t of [a, b, c]) expect(getTask(ctx, t.id)!.categoryId).toBe(life.id);
    expect(upcomingTasks(ctx)[0]!.categoryName).toBe("Life");
  });

  it("deletes a category moving its tasks to no category", () => {
    const { ctx, life } = setup();
    const t = createTask(ctx, { title: "Laundry", categoryId: life.id });
    deleteCategory(ctx, life.id, null);
    expect(getTask(ctx, t.id)!.categoryId).toBeNull();
    expect(tasksForDate(ctx, ctx.today)[0]!.categoryName).toBeNull();
  });

  it("refuses to move tasks into the category being deleted, or into one that does not exist", () => {
    const { ctx, life } = setup();
    expect(() => deleteCategory(ctx, life.id, life.id)).toThrow("category_move_to_self");
    expect(() => deleteCategory(ctx, life.id, 999)).toThrow("category_not_found");
    expect(names(ctx)).toContain("Life");
  });

  it("refuses a task in an unknown category, and moves a task between categories", () => {
    const { ctx, career, life } = setup();
    expect(() => createTask(ctx, { title: "Ghost", categoryId: 999 })).toThrow("category_not_found");
    const t = createTask(ctx, { title: "Apply for internship", categoryId: life.id });
    setTaskCategory(ctx, t.id, career.id);
    expect(tasksForDate(ctx, ctx.today)[0]!.categoryName).toBe("Entrepreneurship / Career");
    setTaskCategory(ctx, t.id, null);
    expect(getTask(ctx, t.id)!.categoryId).toBeNull();
  });

  it("saves the order the categories were dragged into, and only a full order", () => {
    const { ctx, career, academics, life } = setup();
    reorderCategories(ctx, [life.id, career.id, academics.id]);
    expect(names(ctx)).toEqual(["Life", "Entrepreneurship / Career", "Academics"]);
    expect(() => reorderCategories(ctx, [life.id, career.id])).toThrow("category_order_mismatch");
    expect(() => reorderCategories(ctx, [life.id, life.id, career.id])).toThrow("category_order_mismatch");
    expect(() => reorderCategories(ctx, [life.id, career.id, 999])).toThrow("category_order_mismatch");
    expect(names(ctx)).toEqual(["Life", "Entrepreneurship / Career", "Academics"]);
    // A new category still goes last, and the arrows on Manage categories keep working on the dragged order.
    createCategory(ctx, "Health");
    expect(names(ctx).at(-1)).toBe("Health");
    moveCategory(ctx, academics.id, "up");
    expect(names(ctx)).toEqual(["Life", "Academics", "Entrepreneurship / Career", "Health"]);
  });
});

describe("task order", () => {
  const titles = (ctx: ReturnType<typeof setup>["ctx"], categoryId: number) =>
    tasksForDate(ctx, ctx.today)
      .filter((t) => t.categoryId === categoryId)
      .map((t) => t.title);

  it("lists tasks in the order they were added, then in the order they were dragged into", () => {
    const { ctx, life } = setup();
    const [a, b, c] = ["Gym", "Groceries", "Call mom"].map((title) => createTask(ctx, { title, categoryId: life.id }));
    expect(titles(ctx, life.id)).toEqual(["Gym", "Groceries", "Call mom"]);
    reorderTasks(ctx, [c!.id, a!.id, b!.id]);
    expect(titles(ctx, life.id)).toEqual(["Call mom", "Gym", "Groceries"]);
    // A new task goes to the end of the list, after the dragged ones.
    createTask(ctx, { title: "Laundry", categoryId: life.id });
    expect(titles(ctx, life.id)).toEqual(["Call mom", "Gym", "Groceries", "Laundry"]);
  });

  it("keeps done tasks after open ones, each in the user's order", () => {
    const { ctx, life } = setup();
    const [a, b, c] = ["Gym", "Groceries", "Call mom"].map((title) => createTask(ctx, { title, categoryId: life.id }));
    reorderTasks(ctx, [c!.id, b!.id, a!.id]);
    setTaskDone(ctx, c!.id, true);
    expect(titles(ctx, life.id)).toEqual(["Groceries", "Gym", "Call mom"]);
  });

  it("orders each day of Upcoming the same way", () => {
    const { ctx } = setup();
    const tomorrow = "2026-12-19";
    const [a, b] = ["Dentist", "Pay rent"].map((title) => createTask(ctx, { title, scheduledDate: tomorrow }));
    reorderTasks(ctx, [b!.id, a!.id]);
    expect(upcomingTasks(ctx).map((t) => t.title)).toEqual(["Pay rent", "Dentist"]);
  });

  it("refuses an order with a deleted, unknown or repeated task, and changes nothing", () => {
    const { ctx, life } = setup();
    const [a, b] = ["Gym", "Groceries"].map((title) => createTask(ctx, { title, categoryId: life.id }));
    deleteTask(ctx, a!.id);
    expect(() => reorderTasks(ctx, [b!.id, a!.id])).toThrow("task_not_found");
    expect(() => reorderTasks(ctx, [b!.id, 999])).toThrow("task_not_found");
    expect(() => reorderTasks(ctx, [b!.id, b!.id])).toThrow();
    expect(() => reorderTasks(ctx, [])).toThrow();
    expect(getTask(ctx, b!.id)!.position).toBe(1);
  });
});
