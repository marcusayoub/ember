import { expect, test, type Page } from "@playwright/test";

const PASS = "correct horse battery staple";

test.describe.configure({ mode: "serial" });

let page: Page;

test.beforeAll(async ({ browser }) => {
  page = await browser.newPage();
});

test.afterAll(async () => {
  await page.close();
});

test("first run asks for a passphrase and signs in", async () => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/setup/);
  // The time zone comes from the browser, not the server.
  await expect(page.locator("#timezone")).toHaveValue("Europe/London");
  await page.fill("#passphrase", PASS);
  await page.fill("#confirm", PASS);
  await page.getByRole("button", { name: "Create and sign in" }).click();
  await expect(page).toHaveURL("http://localhost:3399/");
  await expect(page.getByText("Demo data").first()).toBeVisible();
  // Signing out and back in works with the same passphrase.
  await page.goto("/settings");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.fill("#passphrase", PASS);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("http://localhost:3399/");
});

test("home at 390 by 844 shows every habit and the first three tasks without scrolling", async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const inView = async (name: RegExp | string) => {
    const box = await page.getByRole("button", { name }).first().boundingBox();
    expect(box, String(name)).not.toBeNull();
    expect(box!.y + box!.height, String(name)).toBeLessThanOrEqual(844);
  };
  for (const h of ["Run", "Reading", "Morning prayer", "Deep work", "Stretch"]) await inView(new RegExp(`(Mark|Clear today for|Log amount for) ${h}( done)?$`));
  const tasks = page.locator("#tasks-heading").locator("xpath=ancestor::section[1]").getByRole("button", { name: /^Mark .* done$/ });
  for (let i = 0; i < 3; i++) {
    const box = await tasks.nth(i).boundingBox();
    expect(box!.y + box!.height).toBeLessThanOrEqual(844);
  }
});

test("a failed save rolls back with an error message", async () => {
  await page.goto("/");
  // Fail the next server action request, as if the connection dropped.
  await page.route("**/*", (route) => (route.request().method() === "POST" && route.request().headers()["next-action"] ? route.abort() : route.continue()));
  await page.getByRole("button", { name: "Mark Run done" }).click();
  await expect(page.getByText("Could not save").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Mark Run done" })).toBeVisible();
  await page.unrouteAll();
});

test("complete a habit", async () => {
  await page.goto("/");
  const tick = page.getByRole("button", { name: "Mark Stretch done" });
  await expect(tick).toBeVisible();
  await tick.click();
  await expect(page.getByRole("button", { name: "Clear today for Stretch" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Clear today for Stretch" })).toBeVisible();
});

test("create a goal with a milestone and a linked task", async () => {
  await page.goto("/goals/new");
  await page.fill("#title", "Write a short novel");
  await page.selectOption("#area", "Academic");
  await page.fill("#milestone", "First draft");
  await page.getByRole("button", { name: "Create goal" }).click();
  await expect(page).toHaveURL(/\/goals\/\d+$/);
  await expect(page.getByRole("heading", { name: "First draft" })).toBeVisible();
  const milestone = page.locator("article", { has: page.getByRole("heading", { name: "First draft" }) });
  await milestone.getByPlaceholder("New task for today").fill("Outline chapter one");
  await milestone.getByRole("button", { name: "Add task" }).click();
  await expect(milestone.getByText("Outline chapter one")).toBeVisible();
  await expect(milestone.getByText("0 of 1 tasks")).toBeVisible();
  // The linked task shows on Home because it is scheduled today.
  await page.goto("/");
  await expect(page.getByText("Outline chapter one")).toBeVisible();
});

test("log by text and undo it", async () => {
  await page.goto("/");
  await page.getByRole("button", { name: "Type", exact: true }).click();
  await page.fill("#agent-text", "add a task to call the bank");
  await page.keyboard.press("Enter");
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  await expect(undo).toBeVisible({ timeout: 15_000 });
  const todayTasks = page.locator("section", { has: page.locator("#tasks-heading") });
  await expect(todayTasks.getByText(/call the bank/i)).toBeVisible();
  await undo.click();
  await expect(page.getByText("Undone")).toBeVisible();
  await page.goto("/");
  await expect(todayTasks.getByText(/call the bank/i)).toHaveCount(0);
});

test("a task moved to a later day is listed as upcoming", async () => {
  await page.goto("/");
  await page.locator("section", { has: page.locator("#tasks-heading") }).getByRole("link", { name: "Buy groceries" }).click();
  await expect(page).toHaveURL(/\/tasks\/\d+$/);
  await page.fill("#scheduledDate", "2026-12-18");
  await page.getByRole("button", { name: "Save" }).click();
  await page.goto("/");
  await expect(page.locator("section", { has: page.locator("#tasks-heading") }).getByText("Buy groceries")).toHaveCount(0);
  await page.getByRole("link", { name: /^Upcoming/ }).click();
  await expect(page).toHaveURL(/\/tasks$/);
  await expect(page.getByRole("heading", { name: "18 Dec 2026" })).toBeVisible();
  await expect(page.getByText("Buy groceries")).toBeVisible();
});

test("delete a task from the list, then undo", async () => {
  await page.goto("/tasks");
  await page.getByRole("button", { name: "Delete Buy groceries" }).click();
  await expect(page.getByRole("status")).toContainText("Deleted Buy groceries");
  await expect(page.getByRole("link", { name: "Buy groceries" })).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("link", { name: "Buy groceries" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("link", { name: "Buy groceries" })).toBeVisible();
});

test("log a workout", async () => {
  await page.goto("/train/new");
  await page.fill("#ex-search", "Bench");
  await page.getByRole("button", { name: /^Bench press/ }).click();
  const reps = page.getByRole("spinbutton", { name: "Reps, Set 1" });
  await reps.fill("5");
  await page.getByRole("spinbutton", { name: /Weight.*Set 1/ }).fill("90");
  await page.getByRole("button", { name: "Save workout" }).click();
  await expect(page).toHaveURL(/\/train$/);
  await page.goto("/train/day/2026-12-16");
  await expect(page.getByText("Bench press").first()).toBeVisible();
  await expect(page.getByText(/90/).first()).toBeVisible();
});

test("share and unshare a journal entry", async () => {
  await page.goto("/journal");
  await page.fill("#journal-text", "A quiet evening walk cleared my head");
  await page.getByRole("button", { name: "Save entry" }).click();
  await expect(page.getByText("Saved as a private entry")).toBeVisible();
  await page.reload();
  const entry = page.locator("li, article").filter({ hasText: "A quiet evening walk cleared my head" }).last();
  const sw = entry.getByRole("switch", { name: "Share with agent" });
  await expect(sw).toHaveAttribute("aria-checked", "false");
  await sw.click();
  await expect(sw).toHaveAttribute("aria-checked", "true");
  await page.reload();
  await expect(entry.getByRole("switch", { name: "Share with agent" })).toHaveAttribute("aria-checked", "true");
  await entry.getByRole("switch", { name: "Share with agent" }).click();
  await expect(entry.getByRole("switch", { name: "Share with agent" })).toHaveAttribute("aria-checked", "false");
});

test("approve a time block", async () => {
  await page.goto("/calendar");
  await expect(page.getByText("Deep work on the proposal").first()).toBeVisible();
  await page.getByRole("button", { name: "Approve" }).first().click();
  await expect(page.getByRole("status").filter({ hasText: "Added to Google Calendar" })).toBeVisible();
});

test("add and search a library item", async () => {
  await page.goto("/library/new");
  await page.fill("#lib-title", "Notes on tide pools");
  await page.fill("#lib-body", "Anemones close when the tide goes out to keep water inside.");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page).toHaveURL(/\/library\/\d+$/);
  await page.goto("/library");
  await page.fill("#lib-q", "anemones tide");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page.getByRole("link", { name: /Notes on tide pools/ })).toBeVisible();
});

