import { expect, request, test, type Locator, type Page, type Request } from "@playwright/test";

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
  await expect(page).toHaveURL("http://localhost:3399/habits");
  await expect(page.getByText("Demo data").first()).toBeVisible();
  // Signing out and back in works with the same passphrase.
  await page.goto("/settings");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.fill("#passphrase", PASS);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("http://localhost:3399/habits");
});

test("habits at 390 by 844 shows every habit due today without scrolling", async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/habits");
  for (const h of ["Run", "Reading", "Morning prayer", "Deep work", "Stretch"]) {
    const box = await page.getByRole("button", { name: new RegExp(`(Mark|Clear today for|Log amount for) ${h}( done)?$`) }).first().boundingBox();
    expect(box, h).not.toBeNull();
    expect(box!.y + box!.height, h).toBeLessThanOrEqual(844);
  }
});

test("tasks at 390 by 844 shows the first three tasks without scrolling", async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/tasks");
  const tasks = page.locator("#tasks-heading").locator("xpath=ancestor::section[1]").getByRole("button", { name: /^Mark .* done$/ });
  for (let i = 0; i < 3; i++) {
    const box = await tasks.nth(i).boundingBox();
    expect(box!.y + box!.height).toBeLessThanOrEqual(844);
  }
});

test("the bottom bar reaches every main page and inner pages lead back", async () => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/habits$/);
  const nav = page.getByRole("navigation", { name: "Main" });
  for (const [name, path] of [["Tasks", "/tasks"], ["Goals", "/goals"], ["Journal", "/journal"], ["Train", "/train"], ["Habits", "/habits"]]) {
    await nav.getByRole("link", { name }).click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(nav.getByRole("link", { name })).toHaveAttribute("aria-current", "page");
  }
  // Edit lists every habit; tapping one opens its sheet, which leads to its past days.
  await page.getByRole("button", { name: "Edit habits" }).click();
  await page.getByRole("button", { name: /^Reading/ }).click();
  await page.getByRole("dialog", { name: "Edit habit" }).getByRole("link", { name: "Edit past days" }).click();
  await expect(page).toHaveURL(/\/habits\/\d+$/);
  await page.getByRole("link", { name: "Back to Habits" }).click();
  await expect(page).toHaveURL(/\/habits$/);
  // Today's habits are headed by the date, not "Today". The test clock is Wednesday 16 Dec 2026.
  await expect(page.locator("#habits-heading")).toHaveText("Wednesday 16 Dec");
  await page.getByRole("link", { name: "More", exact: true }).click();
  for (const [name, path] of [["Library", "/library"], ["Activity", "/activity"], ["Settings", "/settings"]]) {
    await page.getByRole("link", { name: new RegExp(`^${name}`) }).click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await page.getByRole("link", { name: "Back to More" }).click();
    await expect(page).toHaveURL(/\/more$/);
  }
  await page.goto("/calendar");
  await expect(page).toHaveURL(/\/tasks#calendar$/);
});

test("a failed save rolls back with an error message", async () => {
  await page.goto("/habits");
  // Fail the next server action request, as if the connection dropped.
  await page.route("**/*", (route) => (route.request().method() === "POST" && route.request().headers()["next-action"] ? route.abort() : route.continue()));
  await page.getByRole("button", { name: "Mark Run done" }).click();
  await expect(page.getByText("Could not save").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Mark Run done" })).toBeVisible();
  await page.unrouteAll();
});

test("complete a habit", async () => {
  await page.goto("/habits");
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
  // The linked task shows in Tasks because it is scheduled today.
  await page.goto("/tasks");
  await expect(page.getByText("Outline chapter one")).toBeVisible();
});

test("a task moved to a later day is listed as upcoming", async () => {
  await page.goto("/tasks");
  await page.locator("section", { has: page.locator("#tasks-heading") }).getByRole("link", { name: "Buy groceries" }).click();
  await expect(page).toHaveURL(/\/tasks\/\d+$/);
  await page.fill("#scheduledDate", "2026-12-18");
  await page.getByRole("button", { name: "Save" }).click();
  await page.goto("/tasks");
  await expect(page.locator("section", { has: page.locator("#tasks-heading") }).getByText("Buy groceries")).toHaveCount(0);
  const upcoming = page.locator("section", { has: page.locator("#upcoming-heading") });
  await expect(upcoming.getByRole("heading", { name: "18 Dec 2026" })).toBeVisible();
  await expect(upcoming.getByText("Buy groceries")).toBeVisible();
});

test("task categories open and close, take tasks inline, move them, and can be managed", async () => {
  await page.goto("/tasks");
  const header = (name: string) => page.getByRole("button", { name: new RegExp(`^${name}`) });
  // A category's own section: the Today section around all of them holds #tasks-heading, so it is left out.
  const section = (name: string) => page.locator("section", { has: header(name), hasNot: page.locator("#tasks-heading") });

  // Open or closed is remembered across a reload.
  await expect(header("Life")).toHaveAttribute("aria-expanded", "true");
  await expect(section("Life").getByText("File expense receipts")).toBeVisible();
  await header("Life").click();
  await expect(header("Life")).toHaveAttribute("aria-expanded", "false");
  await expect(section("Life").getByText("File expense receipts")).toBeHidden();
  await page.reload();
  await expect(header("Life")).toHaveAttribute("aria-expanded", "false");
  await header("Life").click();
  await expect(section("Life").getByText("File expense receipts")).toBeVisible();

  // One tap add at the bottom of a category, staying in the field for the next one.
  await expect(header("Academics")).toContainText("1 open");
  const add = page.getByPlaceholder("New task in Academics");
  await add.fill("Read chapter 5");
  await add.press("Enter");
  await expect(section("Academics").getByText("Read chapter 5")).toBeVisible();
  await expect(header("Academics")).toContainText("2 open");
  await expect(add).toBeFocused();

  // Move a task to another category from its page.
  await section("Academics").getByRole("link", { name: "Read chapter 5" }).click();
  await page.selectOption("#categoryId", { label: "Life" });
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved").first()).toBeVisible();
  await page.goto("/tasks");
  await expect(section("Life").getByText("Read chapter 5")).toBeVisible();
  await expect(section("Academics").getByText("Read chapter 5")).toHaveCount(0);

  // Create, rename and reorder.
  await page.getByRole("link", { name: "Manage categories" }).click();
  await expect(page).toHaveURL(/\/tasks\/categories$/);
  await page.fill("#new-category", "Health");
  await page.getByRole("button", { name: "Add category" }).click();
  const healthName = page.getByLabel("Name for Health");
  await expect(healthName).toHaveValue("Health");
  await healthName.fill("Fitness");
  await page.locator("li", { has: healthName }).getByRole("button", { name: "Save" }).click();
  await expect(page.getByLabel("Name for Fitness")).toBeVisible();
  await page.getByRole("button", { name: "Move Fitness up" }).click();
  await expect
    .poll(() => page.getByLabel(/^Name for /).evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value)))
    .toEqual(["Entrepreneurship / Career", "Academics", "Fitness", "Life"]);

  // Delete asks first, then moves the tasks to the category picked.
  await page.getByRole("button", { name: "Delete Academics" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Delete Academics?" })).toContainText("It has 1 task");
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByLabel("Name for Academics")).toBeVisible();
  await page.getByRole("button", { name: "Delete Academics" }).click();
  await page.getByLabel("Move its tasks to").selectOption({ label: "Life" });
  await page.getByRole("button", { name: "Delete category" }).click();
  await expect(page.getByLabel("Name for Academics")).toHaveCount(0);
  await page.goto("/tasks");
  await expect(header("Academics")).toHaveCount(0);
  await expect(section("Life").getByText("Statistics module 3 quiz")).toBeVisible();
});

test("drag tasks and categories into your own order, by pointer or arrow keys, and it stays after a reload", async () => {
  await page.goto("/tasks");
  const header = (name: string) => page.getByRole("button", { name: new RegExp(`^${name}`) });
  const section = (name: string) => page.locator("section", { has: header(name), hasNot: page.locator("#tasks-heading") });
  // A row's link also shows its goal on a second line.
  const titles = async (name: string) => (await section(name).locator("li a").allInnerTexts()).map((t) => t.split("\n")[0]!);
  const categories = async () => (await page.locator('section[aria-labelledby^="category-"] h3 button').allInnerTexts()).map((t) => t.split("\n")[0]);

  // Drag the first task in Life below the second with the handle.
  const [first, second, ...rest] = await titles("Life");
  const handle = page.getByRole("button", { name: `Reorder ${first}`, exact: true });
  await handle.evaluate((el) => el.scrollIntoView({ block: "center" }));
  const box = (await handle.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + box.height + 8, { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => titles("Life")).toEqual([second, first, ...rest]);
  await page.reload();
  await expect.poll(() => titles("Life")).toEqual([second, first, ...rest]);

  // The arrow keys move it back, and the handle keeps focus.
  await page.getByRole("button", { name: `Reorder ${first}`, exact: true }).focus();
  await page.keyboard.press("ArrowUp");
  await expect.poll(() => titles("Life")).toEqual([first, second, ...rest]);
  await expect(page.getByRole("button", { name: `Reorder ${first}`, exact: true })).toBeFocused();

  // Categories move the same way, tasks and all.
  const before = await categories();
  expect(before.at(-1)).toBe("Life");
  // Each move saves on its own, one after another; the reload waits until every save has come back.
  const inFlight = new Set<Request>();
  let finished = 0;
  const start = (r: Request) => {
    if (r.method() === "POST") inFlight.add(r);
  };
  const end = (r: Request) => {
    if (inFlight.delete(r)) finished += 1;
  };
  page.on("request", start);
  page.on("requestfinished", end);
  page.on("requestfailed", end);
  await page.getByRole("button", { name: "Reorder Life", exact: true }).focus();
  for (let i = 1; i < before.length; i++) await page.keyboard.press("ArrowUp");
  const after = ["Life", ...before.slice(0, -1)];
  await expect.poll(categories).toEqual(after);
  await expect.poll(() => finished >= before.length - 1 && inFlight.size === 0).toBe(true);
  page.off("request", start);
  page.off("requestfinished", end);
  page.off("requestfailed", end);
  await page.reload();
  await expect.poll(categories).toEqual(after);
  await expect.poll(() => titles("Life")).toEqual([first, second, ...rest]);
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
  await page.goto("/tasks");
  const waiting = page.getByRole("region", { name: /waiting for your approval/ });
  await expect(waiting.getByText("Deep work on the proposal")).toBeVisible();
  await shot("21-tasks-waiting");
  await waiting.getByRole("button", { name: "Approve all" }).click();
  await expect(page.getByRole("status").filter({ hasText: /added to Google Calendar/ })).toBeVisible();
  await expect(page.getByRole("region", { name: /waiting for your approval/ })).toHaveCount(0);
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


const today = () => page.locator("#habits-heading").locator("xpath=ancestor::section[1]");
/** The habits under one group heading in today's list. */
const inGroup = (group: string) => today().locator(":scope > div", { has: page.getByRole("heading", { level: 3, name: group, exact: true }) });

test("habits: a tap anywhere on a row ticks it, the count and bar move with it, and only real streaks show", async () => {
  await page.goto("/habits");
  // Grouped under the user's groups, in their order.
  await expect(today().getByRole("heading", { level: 3 })).toHaveText(["Physical", "Spiritual", "Entrepreneurship", "Academic"]);
  await expect(inGroup("Spiritual").getByText("Before the phone")).toBeVisible();
  const bar = page.getByRole("progressbar", { name: "Today's habits done" });
  const before = Number(await bar.getAttribute("aria-valuenow"));
  const due = await bar.getAttribute("aria-valuemax");
  await expect(page.getByText(`${before} / ${due}`, { exact: true })).toBeVisible();

  // A tap on the name, not the box, flips it, whichever way it starts; a second tap flips it back.
  const wasDone = (await page.getByRole("button", { name: "Clear today for Morning prayer" }).count()) > 0;
  const step = wasDone ? -1 : 1;
  const name = (await inGroup("Spiritual").getByText("Morning prayer", { exact: true }).boundingBox())!;
  await page.mouse.click(name.x + name.width / 2, name.y + name.height / 2);
  await expect(page.getByRole("button", { name: wasDone ? "Mark Morning prayer done" : "Clear today for Morning prayer" })).toBeVisible();
  await expect(bar).toHaveAttribute("aria-valuenow", String(before + step));
  await expect(page.getByText(`${before + step} / ${due}`, { exact: true })).toBeVisible();
  await page.mouse.click(name.x + name.width / 2, name.y + name.height / 2);
  await expect(page.getByRole("button", { name: wasDone ? "Clear today for Morning prayer" : "Mark Morning prayer done" })).toBeVisible();
  await expect(bar).toHaveAttribute("aria-valuenow", String(before));

  // No "0 days, best 0", and no streak tag under 2.
  await expect(page.getByText(/best \d/)).toHaveCount(0);
  await expect(today().getByText(/^(0|1) (days|weeks)$/)).toHaveCount(0);
  // The old list of every habit is gone.
  await expect(page.getByRole("heading", { name: "All habits" })).toHaveCount(0);
});

test("habits Edit: drag a habit into another group, it stays after a reload, and groups can be added, renamed and deleted", async () => {
  await page.goto("/habits");
  await expect(inGroup("Physical").getByText("Stretch", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Edit habits" }).click();

  // Drag Stretch down past the Spiritual heading, to just above Morning prayer, so it lands first in Spiritual.
  const handle = (await page.getByRole("button", { name: "Move Stretch", exact: true }).boundingBox())!;
  const prayer = (await page.getByRole("button", { name: /^Morning prayer/ }).boundingBox())!;
  const x = handle.x + handle.width / 2;
  const y = handle.y + handle.height / 2;
  const saved = page.waitForResponse((r) => r.request().method() === "POST" && Boolean(r.request().headers()["next-action"]));
  await page.mouse.move(x, y);
  await page.mouse.down();
  // The held row's bottom edge ends just below the top of Morning prayer's row.
  await page.mouse.move(x, prayer.y + 6 - handle.height / 2, { steps: 10 });
  await page.mouse.up();
  await saved;
  await page.reload();
  await expect(inGroup("Spiritual").getByText("Stretch", { exact: true })).toBeVisible();
  await expect(inGroup("Physical").getByText("Stretch", { exact: true })).toHaveCount(0);

  // The arrow keys move it back across the heading.
  await page.getByRole("button", { name: "Edit habits" }).click();
  const back = page.waitForResponse((r) => r.request().method() === "POST" && Boolean(r.request().headers()["next-action"]));
  await page.getByRole("button", { name: "Move Stretch", exact: true }).focus();
  await page.keyboard.press("ArrowUp");
  await back;
  await expect(page.getByRole("button", { name: "Move Stretch", exact: true })).toBeFocused();

  // Add a group, rename it, then delete it.
  await page.fill("#new-group", "Social");
  await page.getByRole("button", { name: "Add group" }).click();
  const field = page.getByLabel("Name for group Social");
  await expect(field).toBeVisible();
  await field.fill("Friends");
  await field.locator("xpath=ancestor::form[1]").getByRole("button", { name: "Save" }).click();
  await expect(page.getByLabel("Name for group Friends")).toBeVisible();
  await page.getByRole("button", { name: "Delete group Friends" }).click();
  await expect(page.getByText("Delete Friends?")).toBeVisible();
  await page.getByRole("button", { name: "Delete group", exact: true }).click();
  await expect(page.getByLabel("Name for group Friends")).toHaveCount(0);

  await page.getByRole("button", { name: "Done editing habits" }).click();
  await expect(inGroup("Physical").getByText("Stretch", { exact: true })).toBeVisible();
});

test("add a habit: only a name is needed, Ember suggests its group, and the same sheet edits and archives it", async () => {
  await page.goto("/habits");
  await page.getByRole("button", { name: "Add a habit" }).click();
  const sheet = page.getByRole("dialog", { name: "New habit" });
  await expect(sheet).toBeVisible();
  await sheet.getByLabel("Name").fill("Morning run");
  // The suggestion arrives as a picked chip, with the other groups beside it.
  await expect(sheet.getByRole("button", { name: "Physical", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(sheet.getByText("Suggested", { exact: true })).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Academic", exact: true })).toHaveAttribute("aria-pressed", "false");
  // More options stays closed, so it saves as daily, yes or no.
  await expect(sheet.getByLabel("Note")).toBeHidden();
  await sheet.getByRole("button", { name: "Add habit", exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: "Added habit Morning run" })).toBeVisible();
  await expect(inGroup("Physical").getByText("Morning run", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Mark Morning run done" })).toBeVisible();

  // Edit opens the same sheet, filled in.
  await page.getByRole("button", { name: "Edit habits" }).click();
  await page.getByRole("button", { name: /^Morning run/ }).click();
  const edit = page.getByRole("dialog", { name: "Edit habit" });
  await expect(edit.getByLabel("Name")).toHaveValue("Morning run");
  await expect(edit.getByRole("button", { name: "Physical", exact: true })).toHaveAttribute("aria-pressed", "true");
  await edit.getByRole("button", { name: "More options" }).click();
  await edit.getByLabel("Note").fill("Before breakfast");
  await edit.getByRole("button", { name: "Save changes" }).click();
  await expect(edit).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Morning run/ })).toContainText("Before breakfast");

  // Archive from the sheet takes it off the list, into Archived.
  await page.getByRole("button", { name: /^Morning run/ }).click();
  await page.getByRole("dialog", { name: "Edit habit" }).getByRole("button", { name: "Archive" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Restore Morning run" })).toBeVisible();
  await page.getByRole("button", { name: "Done editing habits" }).click();
  await expect(today().getByText("Morning run", { exact: true })).toHaveCount(0);
});

test("consistency: three tiles, the chart, and each habit's days under its group, for 7, 30 and 90 days", async () => {
  await page.goto("/habits");
  const section = page.locator("#consistency");
  await section.scrollIntoViewIfNeeded();
  // 30 days by default.
  await expect(section.getByRole("button", { name: "30 days" })).toHaveAttribute("aria-pressed", "true");
  await expect(section.getByRole("heading", { name: "30 day average" })).toBeVisible();
  await expect(section.getByText(/^(Up|Down) \d+ from the 30 days before$|^Same as the 30 days before$/)).toBeVisible();
  await expect(section.getByRole("heading", { name: "Strongest" })).toBeVisible();
  await expect(section.getByRole("heading", { name: "Needs most work" })).toBeVisible();
  await expect(section.getByRole("img", { name: /^Share of due habits done each day/ })).toBeVisible();
  // The old "Today: X / Y" line is gone; the count at the top of the page says it.
  await expect(section.getByText(/^Today:/)).toHaveCount(0);

  // Strips sit under their groups, each name whole.
  const grid = section.getByRole("group", { name: "Each habit by day" });
  await expect(grid.getByRole("heading", { level: 3 }).first()).toHaveText("Physical");
  await expect(grid.getByRole("img", { name: /^Morning prayer, \d+%, \d+ done, \d+ not done, over 30 days$/ })).toBeVisible();

  // 90 days reaches back to Stretch's ten paused days.
  await section.getByRole("button", { name: "90 days" }).click();
  await expect(page).toHaveURL(/range=90$/);
  await expect(grid.getByRole("img", { name: /^Stretch, \d+%, \d+ done, \d+ not done, 10 paused, over 90 days$/ })).toBeVisible();
  await section.getByRole("button", { name: "7 days" }).click();
  await expect(section.getByRole("heading", { name: "7 day average" })).toBeVisible();
  await expect(grid.getByRole("img", { name: /over 7 days$/ }).first()).toBeVisible();

  // Nothing in the section is smaller than 11px, and the chart is drawn at least at its own size.
  const sizes = await section.evaluate((el) => {
    const small = [...el.querySelectorAll("*")].filter((n) => n.childNodes.length && [...n.childNodes].some((c) => c.nodeType === 3 && c.textContent!.trim()) && parseFloat(getComputedStyle(n).fontSize) < 11);
    const svg = el.querySelector("svg");
    return { small: small.map((n) => n.textContent), chart: svg ? svg.getBoundingClientRect().width : 0 };
  });
  expect(sizes.small).toEqual([]);
  expect(sizes.chart).toBeGreaterThanOrEqual(320);
});

test("a long habit name never makes a page wider than the phone", async () => {
  // A page wider than the screen zooms out on iPhone, and then nothing scrolls.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/habits/new");
  await page.fill("#name", "List Measurable Tasks / One must do / One risk / One thing to enjoy (Keep Short)");
  await page.getByRole("button", { name: "Create habit" }).click();
  await expect(page).not.toHaveURL(/\/habits\/new$/);
  for (const path of ["/habits"]) {
    await page.goto(path);
    await expect(page.getByText(/List Measurable Tasks/).first()).toBeVisible();
    const { scroll, client } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
    expect(scroll, path).toBeLessThanOrEqual(client);
  }
});

test("log a saved workout in one tap, with sets and reps optional", async () => {
  // The test clock is Wednesday 16 Dec 2026.
  await page.goto("/train/routines/new");
  await page.fill("#name", "Chest + Triceps");
  await page.getByRole("checkbox", { name: "Wed" }).check();
  await page.fill("#details", "+ Rear Delts / Rotator Cuff\nSauna");
  await page.getByRole("button", { name: "Create saved workout" }).click();
  await expect(page).toHaveURL(/\/train\/routines$/);
  await expect(page.getByRole("main").getByText("Chest + Triceps")).toBeVisible();

  // Train shows today's planned workout with one tap to log it.
  await page.goto("/train");
  const today = page.locator("section", { has: page.locator("#today-heading") });
  await today.getByRole("button", { name: "Log Chest + Triceps for today" }).click();
  await expect(today.getByText("Logged")).toBeVisible();
  await page.reload();
  await expect(today.getByText("Logged")).toBeVisible();
  // This week fills Wednesday, with the saved workout named under it.
  const week = page.locator("section", { has: page.locator("#week-heading") });
  await expect(week.getByText("Wed 16 Dec, today, Chest + Triceps, Trained")).toBeAttached();
  await expect(week.getByText("Chest + Triceps", { exact: true })).toBeVisible();
  await expect(page.locator("section", { has: page.locator("#recent-heading") }).getByText("Chest + Triceps").first()).toBeVisible();

  // The log page starts on the day's saved workout; with nothing chosen it asks for something.
  await page.goto("/train/new");
  await expect(page.locator("#w-routine")).toHaveValue(/\d+/);
  await page.selectOption("#w-routine", { label: "Other" });
  await page.getByRole("button", { name: "Save workout" }).click();
  await expect(page.getByText("Choose a workout, add an exercise or write a note")).toBeVisible();
  await page.selectOption("#w-routine", { label: "Chest + Triceps, Wed" });
  await expect(page.getByText("Sauna")).toBeVisible();
  await page.fill("#w-date", "2026-12-15");
  await page.getByRole("button", { name: "Save workout" }).click();
  await expect(page).toHaveURL(/\/train$/);
  const recent = page.locator("section", { has: page.locator("#recent-heading") });
  await expect(recent.getByRole("link", { name: /15 Dec 2026.*Chest \+ Triceps/ })).toBeVisible();
});

test("every change offers Undo: unlog a workout and bring it back, undo a one tap log and a deleted journal entry", async () => {
  const toast = (text: string) => page.getByRole("status").filter({ hasText: text });
  await page.goto("/train");
  const today = page.locator("section", { has: page.locator("#today-heading") });
  const logged = today.getByRole("button", { name: "Logged today, tap to unlog Chest + Triceps" });
  const logIt = today.getByRole("button", { name: "Log Chest + Triceps for today" });

  // Tapping Logged takes it off today; Undo in the toast puts it back.
  await logged.click();
  await expect(logIt).toBeVisible();
  await toast("Removed Chest + Triceps from today").getByRole("button", { name: "Undo" }).click();
  await expect(logged).toBeVisible();
  await page.reload();
  await expect(logged).toBeVisible();

  // A one tap log can be undone from its toast too.
  await logged.click();
  await expect(logIt).toBeVisible();
  await logIt.click();
  await expect(logged).toBeVisible();
  await toast("Logged Chest + Triceps").getByRole("button", { name: "Undo" }).click();
  await expect(logIt).toBeVisible();
  await page.reload();
  await expect(logIt).toBeVisible();

  // A deleted journal entry comes back from the toast on the page the delete leads to.
  await page.goto("/journal");
  await page.fill("#journal-text", "Notes to bring back");
  await page.getByRole("button", { name: "Save entry" }).click();
  await expect(toast("Saved a journal entry")).toBeVisible();
  await page.reload();
  const entry = page.locator("li, article").filter({ hasText: "Notes to bring back" }).last();
  await entry.getByRole("link", { name: /^Edit entry from/ }).click();
  await page.getByRole("button", { name: "Delete entry" }).click();
  await expect(page).toHaveURL(/\/journal$/);
  await expect(page.getByText("Notes to bring back")).toHaveCount(0);
  await toast("Deleted a journal entry").getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText("Notes to bring back")).toBeVisible();

  // Activity keeps each change for a day, marked as yours, with its own Undo.
  await page.goto("/activity");
  await expect(page.getByText("Removed Chest + Triceps from today").first()).toBeVisible();
  await expect(page.getByText(/, You$/).first()).toBeVisible();
});

/** The round button opens the Ember page; "Talk to Ember" there opens the chat. */
async function openEmberChat() {
  await page.getByRole("button", { name: /Open Ember/ }).click();
  await expect(page).toHaveURL(/\/ember$/);
  await page.getByRole("button", { name: "Talk to Ember" }).click();
  const chat = page.getByRole("dialog", { name: "Chat with Ember" });
  await expect(chat).toBeVisible();
  return chat;
}

/** The chat message holding a saved card for this item, whose "what changed" label matches. */
function savedCard(chat: Locator, title: string, action: RegExp | string) {
  return chat.locator('[role="log"] > ul > li').filter({ has: page.getByText(title, { exact: true }) }).filter({ hasText: action }).last();
}
const HABIT_SAVED = /Checked off|Already done|Added \d/;

/** Escape closes the chat, focus goes back to "Talk to Ember", and a second Escape closes the Ember page. */
async function closeEmberChat() {
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Chat with Ember" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Talk to Ember" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: /Open Ember/ })).toBeVisible();
}

test("Ember adds a task to a category and checks off a habit, the app updates, and Undo reverses it", async () => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/tasks");
  // The old voice button is gone.
  await expect(page.getByRole("button", { name: "Record", exact: true })).toHaveCount(0);
  const chat = await openEmberChat();
  await expect(page.locator("#ember-input")).toBeFocused();

  await page.fill("#ember-input", "add email Kayla to Entrepreneurship");
  await page.keyboard.press("Enter");
  const kayla = savedCard(chat, "email Kayla", "New task");
  await expect(kayla).toBeVisible({ timeout: 15_000 });
  await expect(kayla.getByText("Today, in Entrepreneurship / Career")).toBeVisible();
  // Edit opens the task.
  await expect(kayla.getByRole("link", { name: "Edit email Kayla" })).toHaveAttribute("href", /^\/tasks\/\d+$/);

  await page.fill("#ember-input", "check off morning prayer");
  await page.keyboard.press("Enter");
  await expect(savedCard(chat, "Morning prayer", HABIT_SAVED)).toBeVisible({ timeout: 15_000 });

  // Escape closes the panel, then the Ember page, and the page behind already shows the new task in its category.
  await closeEmberChat();
  await expect(page).toHaveURL(/\/tasks$/);
  const career = page.locator("section", { has: page.getByRole("button", { name: /Entrepreneurship \/ Career/ }), hasNot: page.locator("#tasks-heading") });
  await expect(career.getByText("email Kayla")).toBeVisible();

  // The chat is still there when it opens again, and Undo reverses the add.
  await openEmberChat();
  const added = chat.locator('[role="log"] > ul > li').filter({ hasText: "email Kayla" }).last();
  await added.getByRole("button", { name: "Undo" }).click();
  await expect(added.getByText("Undone")).toBeVisible();
  await closeEmberChat();
  await expect(career.getByText("email Kayla")).toHaveCount(0);
});

test("Ember asks before deleting, and nothing changes until Confirm", async () => {
  await page.goto("/tasks");
  const chat = await openEmberChat();
  await page.fill("#ember-input", "add Pay rent to Life");
  await page.keyboard.press("Enter");
  await expect(savedCard(chat, "Pay rent", "New task").getByText("Today, in Life")).toBeVisible({ timeout: 15_000 });

  await page.fill("#ember-input", "delete pay rent");
  await page.keyboard.press("Enter");
  const card = chat.locator('[role="log"] > ul > li').filter({ hasText: "Delete the task Pay rent?" }).last();
  await expect(card).toBeVisible({ timeout: 15_000 });
  await card.getByRole("button", { name: "Cancel" }).click();
  await expect(card.getByText("Cancelled, nothing changed")).toBeVisible();
  await closeEmberChat();
  const life = page.locator("section", { has: page.getByRole("button", { name: /^Life/ }), hasNot: page.locator("#tasks-heading") });
  await expect(life.getByText("Pay rent")).toBeVisible();

  await openEmberChat();
  await page.fill("#ember-input", "delete pay rent");
  await page.keyboard.press("Enter");
  const second = chat.locator('[role="log"] > ul > li').filter({ hasText: "Delete the task Pay rent?" }).last();
  await second.getByRole("button", { name: "Confirm" }).click();
  await expect(second.getByText("Task deleted", { exact: true })).toBeVisible();
  // A deleted task has nothing to edit.
  await expect(second.getByRole("link", { name: /^Edit/ })).toHaveCount(0);
  await closeEmberChat();
  await expect(life.getByText("Pay rent")).toHaveCount(0);

  // Undo on the confirmed delete brings it back.
  await openEmberChat();
  await second.getByRole("button", { name: "Undo" }).click();
  await expect(second.getByText("Undone")).toBeVisible();
  await closeEmberChat();
  await expect(life.getByText("Pay rent")).toBeVisible();
});

test("Ember is full screen on a phone, keeps the chat after a reload, and New chat clears it", async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/habits");
  const chat = await openEmberChat();
  // The panel slides up as it opens, so measure once it has settled.
  await expect.poll(async () => chat.boundingBox()).toMatchObject({ x: 0, y: 0, width: 390, height: 844 });
  await expect(chat.getByText("Task deleted", { exact: true })).toBeVisible();

  // A reload stays on the Ember page.
  await page.reload();
  await page.getByRole("button", { name: "Talk to Ember" }).click();
  await expect(chat.getByText("Task deleted", { exact: true })).toBeVisible();
  await chat.getByRole("button", { name: "New chat" }).click();
  await expect(chat.getByText("What can I do for you?")).toBeVisible();
  await expect(chat.getByText("Task deleted", { exact: true })).toHaveCount(0);
  await chat.getByRole("button", { name: "Close" }).click();
  await page.setViewportSize({ width: 1280, height: 900 });
});

/** Screenshots of the chat at phone size, saved when EMBER_SHOTS names a folder. */
async function shot(name: string) {
  if (process.env.EMBER_SHOTS) await page.screenshot({ path: `${process.env.EMBER_SHOTS}/${name}.png` });
}

test("Ember answers how was my week with number tiles, habit rows, a tip and quick replies, all tappable", async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/habits");
  const chat = await openEmberChat();
  await page.fill("#ember-input", "how was my week?");
  await page.keyboard.press("Enter");

  const tiles = chat.getByRole("list", { name: "Numbers" });
  await expect(tiles).toBeVisible({ timeout: 15_000 });
  await expect(tiles.getByRole("listitem")).toHaveCount(4);
  await expect(tiles.getByText("All habits, 7 days")).toBeVisible();
  await expect(tiles.getByText(/^\d+%$/).first()).toBeVisible();
  const rows = chat.getByRole("list", { name: "Habits" });
  await expect(rows.getByRole("link", { name: /^Reading/ })).toBeVisible();
  await expect(chat.getByText("Tip", { exact: true })).toBeVisible();
  const choices = chat.getByRole("list", { name: "Suggested replies" });
  await expect(choices.getByRole("button", { name: "Plan my day" })).toBeVisible();
  await shot("1-weekly-top");
  await chat.getByRole("log").evaluate((el) => el.scrollTo(0, el.scrollHeight));
  await shot("2-weekly-bottom");

  // A row opens that habit, closing the chat.
  await rows.getByRole("link", { name: /Reading/ }).click();
  await expect(page).toHaveURL(/\/habits\/\d+$/);
  await expect(page.getByRole("dialog", { name: "Chat with Ember" })).toHaveCount(0);

  // A quick reply sends its words as your message; the older reply's quick replies go away.
  await page.goto("/habits");
  await openEmberChat();
  await choices.getByRole("button", { name: "What is left today?" }).click();
  await expect(chat.getByText("You: What is left today?")).toBeVisible();
  await expect(chat.getByText(/^Still open today:/)).toBeVisible({ timeout: 15_000 });
  await expect(chat.getByRole("list", { name: "Suggested replies" })).toHaveCount(0);
  await shot("3-after-quick-reply");

  await chat.getByRole("button", { name: "New chat" }).click();
  await chat.getByRole("button", { name: "Close" }).click();
  await page.setViewportSize({ width: 1280, height: 900 });
});

test("plan my day shows a draft: choose steps, edit one, approve, then Undo all", async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/tasks");
  const chat = await openEmberChat();
  await page.fill("#ember-input", "plan my day");
  await page.keyboard.press("Enter");
  const draft = chat.locator('[role="log"] > ul > li').filter({ hasText: "Your plan for tomorrow" }).last();
  await expect(draft.getByRole("button", { name: "Approve all" })).toBeVisible({ timeout: 15_000 });
  await shot("11-draft");

  await draft.getByRole("button", { name: "Choose" }).click();
  const steps = await draft.getByRole("checkbox").count();
  await draft.getByRole("checkbox", { name: "Include step 17:00 Buy groceries, 30 minutes" }).uncheck();
  await expect(draft.getByRole("button", { name: `Approve ${steps - 1}` })).toBeVisible();
  await draft.getByRole("button", { name: "Edit step 09:00 Statistics module 3 quiz, 60 minutes" }).click();
  await draft.getByLabel("Time").fill("10:30");
  await draft.getByRole("button", { name: "Done" }).click();
  await shot("12-draft-edited");

  await draft.getByRole("button", { name: `Approve ${steps - 1}` }).click();
  await expect(draft.getByRole("button", { name: "Undo all" })).toBeVisible();
  await expect(draft.getByText("Statistics module 3 quiz", { exact: true })).toBeVisible();
  await expect(draft.getByText("File expense receipts", { exact: true })).toBeVisible();
  await expect(draft.getByText("Buy groceries", { exact: true })).toHaveCount(0);
  await expect(draft.getByText(/On your Google Calendar|approve the new time/).first()).toBeVisible();
  await shot("13-draft-approved");

  await draft.getByRole("button", { name: "Undo all" }).click();
  await expect(draft.getByText("Undone")).toBeVisible();
  await chat.getByRole("button", { name: "New chat" }).click();
  await chat.getByRole("button", { name: "Close" }).click();
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1280, height: 900 });
});

test("I'm sore: a lighter workout as a draft shows on Train for today, and Undo takes it back", async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/train");
  const chat = await openEmberChat();
  await page.fill("#ember-input", "I'm sore, adjust today's workout");
  await page.keyboard.press("Enter");
  const draft = chat.locator('[role="log"] > ul > li').filter({ hasText: "A lighter session today" }).last();
  await expect(draft.getByRole("button", { name: "Approve all" })).toBeVisible({ timeout: 15_000 });
  await shot("14-workout-draft");
  await draft.getByRole("button", { name: "Approve all" }).click();
  await expect(draft.getByRole("button", { name: "Undo", exact: true })).toBeVisible();
  await expect(draft.getByText("Changed for the day")).toBeVisible();
  await chat.getByRole("button", { name: "Close" }).click();
  await page.goto("/train");
  await expect(page.getByText("Changed for today")).toBeVisible();
  await expect(page.getByText(/Bench press 2 x 5 at 75 kg/)).toBeVisible();
  await shot("15-train-changed");

  const again = await openEmberChat();
  const card = again.locator('[role="log"] > ul > li').filter({ hasText: "A lighter session today" }).last();
  await card.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(card.getByText("Undone")).toBeVisible();
  await again.getByRole("button", { name: "New chat" }).click();
  await again.getByRole("button", { name: "Close" }).click();
  await page.goto("/train");
  await expect(page.getByText("Changed for today")).toHaveCount(0);
  await page.setViewportSize({ width: 1280, height: 900 });
});

test("break down a goal shows milestones and a first task as a draft", async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/goals");
  const chat = await openEmberChat();
  await page.fill("#ember-input", "break down my goal to run a half marathon");
  await page.keyboard.press("Enter");
  const draft = chat.locator('[role="log"] > ul > li').filter({ hasText: "Half marathon breakdown" }).last();
  await expect(draft.getByRole("button", { name: "Approve all" })).toBeVisible({ timeout: 15_000 });
  await expect(draft.getByText("Milestone Run 18 km")).toBeVisible();
  await shot("16-goal-draft");
  await draft.getByRole("button", { name: "Not now" }).click();
  await expect(draft.getByText("Plan dropped, nothing changed")).toBeVisible();
  await chat.getByRole("button", { name: "New chat" }).click();
  await chat.getByRole("button", { name: "Close" }).click();
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1280, height: 900 });
});

test("the morning brief shows facts as tiles and rows with a coaching tip, and Plan my day opens Ember with a draft", async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/checkin/morning");
  await expect(page.getByText("Good morning")).toBeVisible();
  await expect(page.getByText("Tasks open today")).toBeVisible();
  await expect(page.getByText("Send proposal to Northwind")).toBeVisible();
  await expect(page.getByText(/streak is at \d+/)).toBeVisible();
  await shot("17-morning-brief");
  await page.getByRole("button", { name: "Plan my day" }).click();
  const chat = page.getByRole("dialog", { name: "Chat with Ember" });
  const draft = chat.locator('[role="log"] > ul > li').filter({ hasText: "Your plan for tomorrow" }).last();
  await expect(draft.getByRole("button", { name: "Approve all" })).toBeVisible({ timeout: 15_000 });
  await draft.getByRole("button", { name: "Not now" }).click();
  await expect(draft.getByText("Plan dropped, nothing changed")).toBeVisible();
  await chat.getByRole("button", { name: "New chat" }).click();
  await chat.getByRole("button", { name: "Close" }).click();

  await page.getByRole("button", { name: "Talk to Ember" }).click();
  await expect(chat.getByText("What can I do for you?")).toBeVisible();
  await chat.getByRole("button", { name: "Close" }).click();
  await page.setViewportSize({ width: 1280, height: 900 });
});

test("the evening check in: a reply goes to Ember, which logs it, offers one thing for tomorrow and finishes the check in", async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/checkin/night");
  await expect(page.getByRole("heading", { name: "Left today" })).toBeVisible();
  await page.getByLabel("How did today go?").fill("did my reading, skipped the run, felt tired");
  await shot("18-evening");
  await page.getByRole("button", { name: "Send to Ember" }).click();
  const chat = page.getByRole("dialog", { name: "Chat with Ember" });
  const logged = savedCard(chat, "Reading", /Added|Checked off/);
  await expect(logged).toBeVisible({ timeout: 15_000 });
  await expect(chat.getByText("Night check in", { exact: true })).toBeVisible();
  const draft = chat.locator('[role="log"] > ul > li').filter({ hasText: "For tomorrow" }).last();
  await expect(draft.getByRole("button", { name: "Approve all" })).toBeVisible();
  await shot("19-evening-reply");
  await draft.getByRole("button", { name: "Not now" }).click();
  await logged.getByRole("button", { name: /^Undo/ }).click();
  await expect(logged.getByText("Undone")).toBeVisible();
  await chat.getByRole("button", { name: "New chat" }).click();
  await chat.getByRole("button", { name: "Close" }).click();
  await page.setViewportSize({ width: 1280, height: 900 });
});

test("the weekly review starts from More, drafts next week's focus, and has its Sunday setting", async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/more");
  await page.getByRole("link", { name: /Weekly review/ }).click();
  await expect(page.getByRole("heading", { name: "Weekly review" })).toBeVisible();
  await shot("20-review");
  await page.getByRole("button", { name: "Start my weekly review" }).click();
  const chat = page.getByRole("dialog", { name: "Chat with Ember" });
  const draft = chat.locator('[role="log"] > ul > li').filter({ hasText: "Next week's focus" }).last();
  await expect(draft.getByRole("button", { name: "Approve all" })).toBeVisible({ timeout: 15_000 });
  await shot("21-review-draft");
  await draft.getByRole("button", { name: "Not now" }).click();
  await chat.getByRole("button", { name: "New chat" }).click();
  await chat.getByRole("button", { name: "Close" }).click();
  await page.goto("/settings");
  await expect(page.getByLabel("Weekly review, Sundays")).toHaveValue("18:00");
  await page.setViewportSize({ width: 1280, height: 900 });
});

test("Ember remembers a fact; What Ember knows shows it to edit and delete", async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/more");
  const chat = await openEmberChat();
  await page.fill("#ember-input", "remember I train before work");
  await page.keyboard.press("Enter");
  const message = savedCard(chat, "I train before work", "Remembered");
  await expect(message).toBeVisible({ timeout: 15_000 });
  await shot("9-remembered");
  await message.getByRole("link", { name: "Edit I train before work" }).click();
  await expect(page).toHaveURL(/\/memories$/);
  await expect(page.getByRole("heading", { name: "What Ember knows" })).toBeVisible();

  const field = page.getByRole("textbox", { name: "Edit memory I train before work" });
  await field.fill("I train before work, around 6:30");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await shot("10-what-ember-knows");

  await page.getByRole("button", { name: "Delete memory I train before work, around 6:30" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByText("Ember does not know anything about you yet")).toBeVisible();

  // It is reachable from More.
  await page.goto("/more");
  await expect(page.getByRole("link", { name: /What Ember knows/ })).toHaveAttribute("href", "/memories");
  await page.setViewportSize({ width: 1280, height: 900 });
});

test("Ember coaches a missed habit with a suggestion card: nothing changes until Accept, and Undo reverses it", async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/habits");
  const chat = await openEmberChat();
  await page.fill("#ember-input", "I keep missing my run, help");
  await page.keyboard.press("Enter");
  const card = chat.locator('[role="log"] > ul > li').filter({ hasText: "Tap Accept to change it from today" }).last();
  await expect(card).toBeVisible({ timeout: 15_000 });
  await expect(card.getByText("Try Run with the note Right after waking up?", { exact: false })).toBeVisible();
  await expect(card.getByRole("button", { name: "Accept" })).toBeVisible();
  await expect(card.getByRole("button", { name: "Not now" })).toBeVisible();
  await shot("7-suggestion");
  await card.getByRole("button", { name: "Accept" }).click();
  await expect(card.getByRole("link", { name: "Edit Run" })).toBeVisible();
  await shot("8-suggestion-accepted");
  await card.getByRole("button", { name: /^Undo/ }).click();
  await expect(card.getByText("Undone")).toBeVisible();
  await chat.getByRole("button", { name: "New chat" }).click();
  await chat.getByRole("button", { name: "Close" }).click();
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1280, height: 900 });
});

test("Ember makes a habit group and moves a habit into it, and Undo all puts it back", async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/habits");
  const chat = await openEmberChat();
  await page.fill("#ember-input", "make a group called Mind and move reading into it");
  await page.keyboard.press("Enter");
  const message = savedCard(chat, "Mind", "New group");
  await expect(message).toBeVisible({ timeout: 15_000 });
  await expect(message.getByRole("link", { name: "Edit Mind" })).toHaveAttribute("href", "/habits");
  await expect(message.getByRole("link", { name: "Edit Reading" })).toHaveAttribute("href", /^\/habits\/\d+$/);
  await shot("6-group-cards");

  await message.getByRole("button", { name: "Undo all" }).click();
  await expect(message.getByText("Undone")).toBeVisible();
  await chat.getByRole("button", { name: "New chat" }).click();
  await chat.getByRole("button", { name: "Close" }).click();
  await page.keyboard.press("Escape");
  await page.goto("/habits");
  await expect(page.getByRole("heading", { name: "Mind" })).toHaveCount(0);
  await page.setViewportSize({ width: 1280, height: 900 });
});

test("two things saved in one message show two cards, each with Edit, and one Undo all", async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/habits");
  const chat = await openEmberChat();
  await page.fill("#ember-input", "I ran and add call mom");
  await page.keyboard.press("Enter");
  const message = savedCard(chat, "call mom", "New task");
  await expect(message).toBeVisible({ timeout: 15_000 });
  await expect(message.getByText("Run", { exact: true })).toBeVisible();
  await expect(message.getByRole("link", { name: "Edit Run" })).toHaveAttribute("href", /^\/habits\/\d+$/);
  await expect(message.getByRole("link", { name: "Edit call mom" })).toHaveAttribute("href", /^\/tasks\/\d+$/);
  await expect(message.getByRole("button", { name: "Undo all" })).toBeVisible();
  await shot("4-two-cards");

  // Edit opens the task and closes the chat.
  await message.getByRole("link", { name: "Edit call mom" }).click();
  await expect(page).toHaveURL(/\/tasks\/\d+$/);
  await expect(page.getByRole("dialog", { name: "Chat with Ember" })).toHaveCount(0);

  // Undo all reverses both, and the cards lose their Edit.
  await page.goto("/habits");
  await openEmberChat();
  await message.getByRole("button", { name: "Undo all" }).click();
  await expect(message.getByText("Undone")).toBeVisible();
  await expect(message.getByRole("link", { name: /^Edit/ })).toHaveCount(0);
  await shot("5-undone");
  await chat.getByRole("button", { name: "New chat" }).click();
  await chat.getByRole("button", { name: "Close" }).click();
  await page.setViewportSize({ width: 1280, height: 900 });
});

test("Ember's button shows Ember at today's heat: it breathes inside the circle, talks while Ember works and gets a ring when a reply lands", async () => {
  await page.goto("/habits");
  const button = page.getByRole("button", { name: /Open Ember/ });
  const ember = button.locator(".ember");
  await expect(ember).toBeVisible();
  // A round 68 px button, with Ember as decoration: the button's words name it, and its look is in the name.
  const box = await button.boundingBox();
  expect(Math.round(box!.width)).toBe(68);
  expect(Math.round(box!.height)).toBe(68);
  await expect(ember).toHaveAttribute("aria-hidden", "true");
  await expect(ember).toHaveAttribute("data-variant", "button");
  const state = await ember.getAttribute("data-state");
  expect(["sleepy", "warm", "glowing", "blazing"]).toContain(state);
  await expect(button).toHaveAccessibleName(new RegExp(`Open Ember, ${state![0]!.toUpperCase()}${state!.slice(1)}`));
  // Glow, flames and Ember with its face; no logs, sparks or ash.
  await expect(ember.locator(".ember-glow")).toHaveCount(1);
  await expect(ember.locator("canvas.ember-fire")).toHaveCount(2);
  await expect(ember.locator(".ember-body img")).toHaveCount(4);
  await expect(ember.locator(".ember-body svg ellipse")).toHaveCount(2);
  await expect(ember.locator(".ember-wood, .ember-sparks")).toHaveCount(0);
  // It breathes: the body moves from frame to frame.
  await expect(ember).toHaveAttribute("data-running", "true");
  const pose = () => ember.locator(".ember-body").evaluate((el) => (el as HTMLElement).style.transform);
  const first = await pose();
  await expect.poll(pose).not.toBe(first);

  // Hold the reply back a moment, close the chat while Ember works, then let it land.
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/agent", async (route) => {
    await held;
    await route.continue();
  });
  await openEmberChat();
  await page.fill("#ember-input", "what is due today");
  await page.keyboard.press("Enter");
  // While Ember writes the reply it talks: on the Ember page, and on the button once the page closes.
  await page.keyboard.press("Escape");
  await expect(page.getByText("Ember is working")).toBeVisible();
  await expect(page.locator(".ember-campfire > .ember")).toHaveAttribute("data-talking", "true");
  await page.keyboard.press("Escape");
  await expect(button).toHaveAccessibleName(/working/);
  await expect(ember).toHaveAttribute("data-talking", "true");
  await expect(ember).toHaveAttribute("data-running", "true");
  release();
  await expect(button).toHaveAccessibleName(/new reply/, { timeout: 15_000 });
  await expect(button).toHaveClass(/ring-accent/);
  await expect(ember).toHaveAttribute("data-talking", "false", { timeout: 5_000 });
  // The button is not filled, so Ember stays in view.
  await expect(button).not.toHaveClass(/(^|\s)bg-accent(\s|$)/);
  await page.unroute("**/api/agent");
  // With a reply ready the button opens the chat directly, not the Ember page.
  await button.click();
  await expect(page.getByRole("dialog", { name: "Chat with Ember" })).toBeVisible();
  await expect(page).toHaveURL(/\/habits$/);
  // The chat covers the button, so it rests meanwhile.
  await expect(ember).toHaveAttribute("data-running", "false");
  await page.keyboard.press("Escape");
  await expect(ember).toHaveAttribute("data-running", "true");
  await expect(button).toHaveAccessibleName(/^Open Ember, [\w ]+$/);
  await expect(button).toBeFocused();
});

test("Ember stays still with reduced motion, but still changes its look, and the fire is one still frame", async () => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/habits");
  const ember = page.getByRole("button", { name: /Open Ember/ }).locator(".ember");
  await expect(ember).toBeVisible();
  await expect(ember).toHaveAttribute("data-running", "false");
  const pose = () => ember.locator(".ember-body").evaluate((el) => (el as HTMLElement).style.transform);
  const first = await pose();
  await page.waitForTimeout(400);
  expect(await pose()).toBe(first);

  // The preview's campfire: the look follows the heat, the fire is drawn once, and there is no ash.
  await page.goto("/ember-preview");
  const fire = page.locator(".ember-campfire > .ember");
  const slider = page.getByRole("slider", { name: "Heat" });
  await slider.fill("10");
  await expect(fire).toHaveAttribute("data-state", "sleepy");
  await expect.poll(() => fire.locator(".ember-body img").nth(3).evaluate((el) => (el as HTMLElement).style.opacity)).toBe("0");
  await slider.fill("100");
  await expect(fire).toHaveAttribute("data-fire", "true");
  await expect(fire).toHaveAttribute("data-running", "false");
  await expect.poll(() => fire.locator(".ember-body img").nth(3).evaluate((el) => (el as HTMLElement).style.opacity)).toBe("1");
  const painted = (n: number) => fire.locator("canvas.ember-fire").nth(n).evaluate((c) => {
    const d = (c as HTMLCanvasElement).getContext("2d")!.getImageData(0, 0, (c as HTMLCanvasElement).width, (c as HTMLCanvasElement).height).data;
    let a = 0;
    for (let i = 3; i < d.length; i += 4) a += d[i]!;
    return a;
  });
  await expect.poll(() => painted(0)).toBeGreaterThan(0);
  // The ash canvas is the last fire-sized canvas.
  await page.getByRole("button", { name: "Tap Ember" }).click();
  await page.waitForTimeout(300);
  expect(await painted(2)).toBe(0);
  await page.emulateMedia({ reducedMotion: null });
});

/** Records every script animation on the page, so a test can see how the Ember page opened and closed. */
async function recordAnimations() {
  await page.evaluate(() => {
    const w = window as unknown as { __anims: string[]; __animate?: typeof Element.prototype.animate };
    w.__anims = [];
    w.__animate ??= Element.prototype.animate;
    const original = w.__animate;
    Element.prototype.animate = function (keyframes, options) {
      w.__anims.push(JSON.stringify(keyframes));
      return original.call(this, keyframes, options);
    };
  });
}
const animations = () => page.evaluate(() => (window as unknown as { __anims: string[] }).__anims.splice(0));

test("the Ember button opens the Ember page: Ember large in today's look, habits left, Talk to Ember, the last 7 days, and a close", async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/habits");
  const button = page.getByRole("button", { name: /Open Ember/ });
  const state = (await button.locator(".ember").getAttribute("data-state"))!;
  await recordAnimations();
  await button.click();
  await expect(page).toHaveURL(/\/ember$/);
  const screen = page.getByRole("dialog", { name: "Ember" });
  await expect(screen).toBeVisible();
  // The round button hides while the page is open.
  await expect(page.getByRole("button", { name: /Open Ember/ })).toHaveCount(0);
  // Ember grows out of the button: a move and scale from the button to the middle.
  expect((await animations()).some((k) => k.includes("scale("))).toBe(true);
  const big = screen.locator(".ember").first();
  await expect(big).toHaveAttribute("data-state", state);
  // Large: the whole campfire spans most of the phone's width, without going past it.
  await expect.poll(async () => (await page.locator(".ember-campfire").boundingBox())!.width).toBeGreaterThan(390 * 0.85);
  expect((await page.locator(".ember-campfire").boundingBox())!.width).toBeLessThanOrEqual(390);
  // Centred once it has grown out of the button.
  await expect.poll(async () => { const box = (await big.boundingBox())!; return Math.abs(box.x + box.width / 2 - 195); }).toBeLessThan(2);
  await expect(screen.getByText(`${state[0]!.toUpperCase()}${state.slice(1)}`, { exact: true })).toBeVisible();
  await expect(screen.getByText(/^(\d+ habits? left today|No habits due today|All of today's habits are done)$/)).toBeVisible();
  await expect(screen.getByRole("button", { name: "Talk to Ember" })).toBeInViewport();

  // Swiping up shows the last 7 days and what would warm Ember today.
  await screen.getByRole("button", { name: "Last 7 days" }).click();
  await expect(screen.getByRole("heading", { name: "Last 7 days" })).toBeInViewport();
  await expect(screen.locator("ol > li")).toHaveCount(7);
  await expect(screen.locator("ol > li").last()).toContainText(/(Sleepy|Warm|Glowing|Blazing|Not tracked yet)$/);
  await expect(screen.getByRole("heading", { name: "Would warm Ember today" })).toBeVisible();

  // Close shrinks Ember back into the button and returns to where it was opened.
  await screen.getByRole("button", { name: "Close Ember" }).click();
  await expect(page).toHaveURL(/\/habits$/);
  await expect(page.getByRole("button", { name: /Open Ember/ })).toBeVisible();
  expect((await animations()).some((k) => k.includes("scale("))).toBe(true);
  await page.setViewportSize({ width: 1280, height: 900 });
});

test("the Ember page shows the whole campfire in the example's layer order; the logs stay still, a tap puffs ash, and it pauses off screen", async () => {
  await page.setViewportSize({ width: 393, height: 659 });
  await page.goto("/habits");
  await page.getByRole("button", { name: /Open Ember/ }).click();
  const fire = page.locator(".ember-campfire > .ember");
  await expect(fire).toHaveAttribute("data-variant", "campfire");
  // Glow, back flames, back logs, Ember, front flames, front logs, sparks, ash.
  expect(await fire.evaluate((el) => Array.from(el.children).map((c) => c.classList[0]))).toEqual([
    "ember-glow",
    "ember-fire",
    "ember-wood",
    "ember-body",
    "ember-fire",
    "ember-wood",
    "ember-sparks",
    "ember-fire",
  ]);
  // The whole pile fits the phone's width and sits above the words.
  const pile = (await page.locator(".ember-campfire").boundingBox())!;
  expect(pile.x).toBeGreaterThanOrEqual(0);
  expect(pile.x + pile.width).toBeLessThanOrEqual(393);
  const wood = await fire.locator(".ember-wood").last().boundingBox();
  const state = await page.getByRole("dialog", { name: "Ember" }).locator("p.text-display").boundingBox();
  expect(wood!.y + wood!.height).toBeLessThanOrEqual(state!.y);
  // Ember moves; the logs do not.
  await expect(fire).toHaveAttribute("data-running", "true");
  const pose = () => fire.locator(".ember-body").evaluate((el) => (el as HTMLElement).style.transform);
  const first = await pose();
  await expect.poll(pose).not.toBe(first);
  expect(await fire.locator(".ember-wood").evaluateAll((els) => els.map((e) => getComputedStyle(e).transform))).toEqual(["none", "none"]);
  // A tap: the tap reaction with a puff of ash.
  await page.getByRole("button", { name: "Tap Ember" }).click();
  await expect(fire).toHaveAttribute("data-reaction", "tap");
  await expect
    .poll(() =>
      fire.locator("canvas.ember-fire").last().evaluate((c) => {
        const d = (c as HTMLCanvasElement).getContext("2d")!.getImageData(0, 0, (c as HTMLCanvasElement).width, (c as HTMLCanvasElement).height).data;
        let a = 0;
        for (let i = 3; i < d.length; i += 4) a += d[i]!;
        return a;
      }),
    )
    .toBeGreaterThan(0);
  // Off screen (swiped up to the last 7 days) and in the background, it stops.
  await page.getByRole("button", { name: "Last 7 days" }).click();
  await expect(fire).toHaveAttribute("data-running", "false");
  await expect(page.locator(".ember[data-variant='still']")).toHaveCount(7);
  await page.getByRole("dialog", { name: "Ember" }).evaluate((el) => el.scrollTo({ top: 0 }));
  await expect(fire).toHaveAttribute("data-running", "true");
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(fire).toHaveAttribute("data-running", "false");
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(fire).toHaveAttribute("data-running", "true");
  await page.getByRole("button", { name: "Close Ember" }).click();
  await expect(page).toHaveURL(/\/habits$/);
  await page.setViewportSize({ width: 1280, height: 900 });
});

/** A habit name, safe inside a regular expression. */

test("Ember reacts to a habit on the round button, and catches fire when every habit today is done until one is undone", async () => {
  await page.goto("/habits");
  const button = page.getByRole("button", { name: /Open Ember/ });
  const small = button.locator(".ember");
  // A tick on the Habits page: the round button plays the habit reaction.
  const tick = page.getByRole("button", { name: /^Mark (.+) done$/ }).first();
  const ticked = (await tick.getAttribute("aria-label"))!.replace(/^Mark (.+) done$/, "$1");
  await tick.click();
  await expect(small).toHaveAttribute("data-reaction", "habit");
  await page.getByRole("button", { name: `Clear today for ${ticked}` }).click();
  await expect(page.getByRole("button", { name: `Mark ${ticked} done` })).toBeVisible();

  // Every habit still due today, ticked through the chat from the Ember page.
  const left = await page.getByRole("button", { name: /^(Mark (.+) done|Log amount for (.+))$/ }).evaluateAll((els) =>
    els.map((e) => e.getAttribute("aria-label")!.replace(/^Mark (.+) done$|^Log amount for (.+)$/, "$1$2")),
  );
  expect(left.length).toBeGreaterThan(0);
  await button.click();
  const screen = page.getByRole("dialog", { name: "Ember" });
  const fire = page.locator(".ember-campfire > .ember");
  await expect(fire).toHaveAttribute("data-fire", "false");
  const chat = await (async () => {
    await page.getByRole("button", { name: "Talk to Ember" }).click();
    return page.getByRole("dialog", { name: "Chat with Ember" });
  })();
  // A yes or no habit replies "Run done"; a measured one "Deep work: added 90, 90 of 90 minutes".
  for (const name of left) {
    await page.fill("#ember-input", `check off ${name}`);
    await page.keyboard.press("Enter");
    await expect(savedCard(chat, name, HABIT_SAVED)).toBeVisible({ timeout: 15_000 });
  }
  // Finishing the day plays the all done reaction (held while the chat covered the page), then the fire.
  await expect(fire).toHaveAttribute("data-reaction", "done");
  await page.keyboard.press("Escape");
  await expect(fire).toHaveAttribute("data-fire", "true");
  await expect(screen.getByText("On fire", { exact: true })).toBeVisible();
  await expect(fire).toHaveAttribute("data-burning", "true", { timeout: 5_000 });

  // Undo the last one: the fire goes out.
  await page.getByRole("button", { name: "Talk to Ember" }).click();
  for (const name of [...left].reverse()) {
    const row = savedCard(chat, name, HABIT_SAVED);
    await row.getByRole("button", { name: "Undo" }).click();
    await expect(row.getByText("Undone")).toBeVisible();
  }
  await page.keyboard.press("Escape");
  await expect(fire).toHaveAttribute("data-fire", "false");
  await expect(screen.getByText("On fire", { exact: true })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/\/habits$/);
});

test("the Ember page updates as soon as a habit is checked off", async () => {
  await page.goto("/habits");
  await page.getByRole("button", { name: /Open Ember/ }).click();
  const screen = page.getByRole("dialog", { name: "Ember" });
  const left = screen.getByText(/^(\d+) habits? left today$/);
  const before = Number((await left.textContent())!.match(/\d+/)![0]);
  const habit = (await screen.locator("ul > li").first().textContent())!.trim();
  await page.getByRole("button", { name: "Talk to Ember" }).click();
  await page.fill("#ember-input", `check off ${habit}`);
  await page.keyboard.press("Enter");
  const chat = page.getByRole("dialog", { name: "Chat with Ember" });
  await expect(savedCard(chat, habit, "Checked off")).toBeVisible({ timeout: 15_000 });
  await page.keyboard.press("Escape");
  const after = before - 1;
  await expect(screen.getByText(after === 0 ? "All of today's habits are done" : `${after} habit${after === 1 ? "" : "s"} left today`)).toBeVisible();
  await expect(screen.locator("ul > li").filter({ hasText: habit })).toHaveCount(0);
  // Undo it again through the chat.
  await page.getByRole("button", { name: "Talk to Ember" }).click();
  const row = savedCard(chat, habit, "Checked off");
  await row.getByRole("button", { name: "Undo" }).click();
  await expect(row.getByText("Undone")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(screen.getByText(/^(\d+) habits? left today$/)).toHaveText(`${before} habit${before === 1 ? "" : "s"} left today`);
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/\/habits$/);
});

test("the Ember page fades instead of growing with reduced motion, and a direct visit closes to Home", async () => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/habits");
  await recordAnimations();
  await page.getByRole("button", { name: /Open Ember/ }).click();
  await expect(page.getByRole("dialog", { name: "Ember" })).toBeVisible();
  let seen = await animations();
  expect(seen.some((k) => k.includes("transform"))).toBe(false);
  expect(seen.some((k) => k.includes("opacity"))).toBe(true);
  await page.getByRole("button", { name: "Close Ember" }).click();
  await expect(page).toHaveURL(/\/habits$/);
  seen = await animations();
  expect(seen.some((k) => k.includes("transform"))).toBe(false);
  await page.emulateMedia({ reducedMotion: null });

  await page.goto("/ember");
  await expect(page.getByRole("dialog", { name: "Ember" })).toBeVisible();
  await page.getByRole("button", { name: "Close Ember" }).click();
  await expect(page.getByRole("button", { name: /Open Ember/ })).toBeVisible();
  await expect(page).not.toHaveURL(/\/ember$/);
});

test("the Ember preview shows all four looks and a slider that changes the look", async () => {
  await page.goto("/ember-preview");
  await expect(page.getByRole("heading", { level: 1, name: "Ember preview" })).toBeVisible();
  for (const name of ["Sleepy", "Warm", "Glowing", "Blazing"]) await expect(page.getByText(name, { exact: true })).toBeVisible();
  const slider = page.getByRole("slider", { name: "Heat" });
  for (const [value, state] of [["10", "sleepy"], ["50", "warm"], ["80", "glowing"], ["95", "blazing"]] as const) {
    await slider.fill(value);
    await expect(page.locator(`.ember[data-state="${state}"]`).last()).toBeVisible();
  }
});

test("health shows today with the sleep ring, the 7 day line and three tiles, and fits a phone", async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/train/health");
  const today = page.locator("section[aria-labelledby='health-today-heading']");
  await expect(today.getByRole("heading", { name: /^(Today|Yesterday)$/ })).toBeVisible();
  await expect(today.getByRole("img", { name: /^Sleep performance (\d+%|No data)$/ })).toBeVisible();
  await expect(today.getByText("Sleep performance, last 7 days")).toBeVisible();
  for (const name of ["HRV", "Resting heart rate", "Strain"]) await expect(today.getByRole("heading", { name, exact: true })).toBeVisible();
  // The old 30 day charts are gone.
  await expect(page.getByText("Last 30 days")).toHaveCount(0);
  const { scroll, client } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  expect(scroll).toBeLessThanOrEqual(client);
});

test("calendar: up next counts down on its own, today is a timeline with Now, overlaps side by side, and every event opens", async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  // The browser clock is faked so the countdown can be moved on without waiting. The server's clock is pinned at 09:00 London.
  await page.clock.install();
  await page.goto("/tasks#calendar");
  // A change of hash alone does not load a new page, and the fake clock needs one.
  await page.reload();
  const cal = page.locator("#calendar");
  await expect(cal.getByText("Wednesday 16 Dec")).toBeVisible();
  const next = cal.getByTestId("up-next");
  await expect(next).toContainText("Statistics lecture");
  await expect(next).toContainText("in 4h");
  await page.clock.fastForward("01:01:00");
  await expect(next).toContainText("in 2h 59m");

  const timeline = cal.getByRole("region", { name: "Today by the hour" });
  // The box opens scrolled so Now is inside it.
  await timeline.scrollIntoViewIfNeeded();
  await expect(timeline.getByTestId("now-line")).toBeInViewport();
  const inside = await timeline.evaluate((box) => {
    const b = box.getBoundingClientRect();
    const n = box.querySelector("[data-testid=now-line]")!.getBoundingClientRect();
    return n.top >= b.top && n.bottom <= b.bottom;
  });
  expect(inside).toBe(true);
  // The run before 6 is folded away; an all capitals title shows in sentence case.
  await cal.getByRole("button", { name: "1 earlier event, tap to show" }).click();
  await expect(timeline.getByRole("button", { name: /^Morning run 05:00 to 05:45$/ })).toBeVisible();
  await expect(cal.getByRole("button", { name: "Hide the early hours" })).toBeVisible();

  // The lecture and the office hours overlap, so they sit side by side.
  const lecture = await timeline.getByRole("button", { name: /^Statistics lecture 13:00/ }).boundingBox();
  const office = await timeline.getByRole("button", { name: /^Office hours with Professor Hamdan/ }).boundingBox();
  expect(lecture && office).toBeTruthy();
  expect(office!.x).toBeGreaterThanOrEqual(lecture!.x + lecture!.width - 2);

  // Tapping shows the full title, time and location.
  await timeline.getByRole("button", { name: /^Office hours with Professor Hamdan/ }).click();
  const sheet = page.getByRole("dialog", { name: "Event details" });
  await expect(sheet.getByRole("heading", { name: "Office hours with Professor Hamdan about the final project and the reading list" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await timeline.getByRole("button", { name: /^Statistics lecture 13:00/ }).click();
  await expect(sheet).toContainText("Room 204, Main building");
  await page.keyboard.press("Escape");
  // An event planned in Los Angeles also shows its time there.
  await timeline.getByRole("button", { name: /^Call with Sam 18:30/ }).click();
  await expect(sheet).toContainText("In Los Angeles time");
  await expect(sheet).toContainText("10:30 to 11:00");
  await page.keyboard.press("Escape");

  // The next 6 days are collapsed rows that open into a list.
  await expect(cal.getByText("Next 6 days")).toBeVisible();
  const thursday = cal.locator("summary", { hasText: "Thu 17 Dec" });
  await expect(thursday).toContainText(/\d+ events/);
  await expect(cal.locator("summary", { hasText: "Tue 22 Dec" })).toBeVisible();
  await thursday.click();
  await expect(cal.locator("details[open]").getByRole("button", { name: /Statistics lecture/ })).toBeVisible();

  // The time zone picker lists every zone, the current one first, and searches by city.
  await cal.getByRole("button", { name: "London time, change the time zone" }).click();
  const picker = page.getByRole("dialog", { name: "Time zone" });
  await expect(picker.getByRole("button").nth(1)).toHaveText("Europe/London");
  await picker.getByRole("searchbox", { name: "Search time zones" }).fill("dubai");
  await expect(picker.getByRole("button", { name: "Asia/Dubai" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(picker).toBeHidden();

  const { scroll, client } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  expect(scroll).toBeLessThanOrEqual(client);
});

const NEON = "rgb(255, 106, 31)";
const DIM = "rgb(184, 96, 47)";
const TEXT = "rgb(232, 237, 240)";
const DEMO_WORDS = "I ran and read 20 pages";
const colour = (l: ReturnType<Page["locator"]>) => l.evaluate((el) => getComputedStyle(el).color);

test("live dictation in the chat: words appear dim then bright, Stop leaves editable neon text, Send turns it normal, Cancel clears it", async () => {
  await page.goto("/tasks");
  const chat = await openEmberChat();
  await chat.getByRole("button", { name: "Speak a message" }).click();
  const panel = chat.getByTestId("dictation");
  await expect(panel).toBeVisible();
  await expect(panel.getByTestId("voice-wave")).toBeVisible();
  await expect(panel.getByRole("button", { name: "Stop and keep the text" })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Cancel and discard the recording" })).toBeVisible();

  // Words still being worked out are the dimmer orange, then turn neon once settled.
  const tentative = panel.locator('[data-final="false"]').first();
  await expect(tentative).toBeVisible();
  expect(await colour(tentative)).toBe(DIM);
  const settled = panel.locator('[data-final="true"]').first();
  await expect(settled).toHaveText(DEMO_WORDS);
  expect(await colour(settled)).toBe(NEON);
  // Pausing does not stop it: still listening a moment later.
  await page.waitForTimeout(1200);
  await expect(panel).toHaveAttribute("data-status", "listening");

  await panel.getByRole("button", { name: "Stop and keep the text" }).click();
  await expect(panel).toHaveCount(0);
  const input = page.locator("#ember-input");
  await expect(input).toHaveValue(DEMO_WORDS);
  expect(await colour(input)).toBe(NEON);
  // Nothing was sent: the words wait in the box to be checked.
  await expect(chat.locator('[role="log"] > ul > li').filter({ hasText: DEMO_WORDS })).toHaveCount(0);
  await input.fill("I read 20 pages");
  expect(await colour(input)).toBe(NEON);
  await page.keyboard.press("Enter");
  await expect(chat.locator('[role="log"] > ul > li').filter({ hasText: "I read 20 pages" }).first()).toBeVisible();
  await input.fill("typed");
  expect(await colour(input)).toBe(TEXT);
  await input.fill("");

  // Cancel throws the recording and its words away.
  await chat.getByRole("button", { name: "Speak a message" }).click();
  await expect(panel.locator('[data-final="false"]').first()).toBeVisible();
  await panel.getByRole("button", { name: "Cancel and discard the recording" }).click();
  await expect(panel).toHaveCount(0);
  await expect(input).toHaveValue("");
  await page.waitForTimeout(3000);
  await expect(input).toHaveValue("");
  await closeEmberChat();
});

test("when live transcription is unavailable, the recording carries on and is transcribed when you stop", async () => {
  await page.route("**/api/voice/session", (route) => route.abort());
  await page.goto("/tasks");
  const chat = await openEmberChat();
  await chat.getByRole("button", { name: "Speak a message" }).click();
  const panel = chat.getByTestId("dictation");
  await expect(panel).toHaveAttribute("data-status", "listening");
  await page.waitForTimeout(1500);
  await panel.getByRole("button", { name: "Stop and keep the text" }).click();
  await expect(page.locator("#ember-input")).toHaveValue(DEMO_WORDS);
  expect(await colour(page.locator("#ember-input"))).toBe(NEON);
  await page.locator("#ember-input").fill("");
  await page.unroute("**/api/voice/session");
  await closeEmberChat();
});

test("live dictation in the Journal: the words join the entry in neon orange until it is saved", async () => {
  await page.goto("/journal");
  await expect(page.getByText(/audio streams straight from this device to OpenAI/)).toBeVisible();
  await page.getByRole("button", { name: "Record entry" }).click();
  const panel = page.getByTestId("dictation");
  await expect(panel.locator('[data-final="true"]').first()).toHaveText(DEMO_WORDS);
  await panel.getByRole("button", { name: "Stop and keep the text" }).click();
  await expect(panel).toHaveCount(0);
  const box = page.locator("#journal-text");
  await expect(box).toHaveValue(DEMO_WORDS);
  expect(await colour(box)).toBe(NEON);
  await page.getByRole("button", { name: "Save entry" }).click();
  await expect(page.getByText("Saved as a private entry")).toBeVisible();
  await expect(box).toHaveValue("");
  await box.fill("typed");
  expect(await colour(box)).toBe(TEXT);
  await box.fill("");
});

test("the live transcription token is only given to a signed in session", async () => {
  // Same origin, so the cross site guard lets it through to the sign in check.
  const anon = await request.newContext({ baseURL: "http://localhost:3399", extraHTTPHeaders: { Origin: "http://localhost:3399" } });
  expect((await anon.post("/api/voice/session")).status()).toBe(401);
  expect((await anon.post("/api/voice/transcribe")).status()).toBe(401);
  await anon.dispose();
  // Signed in, demo mode gets the demo session, which carries no token.
  const res = await page.request.post("/api/voice/session", { headers: { Origin: "http://localhost:3399" } });
  expect(res.status()).toBe(200);
  expect(await res.json()).toEqual({ kind: "fake", text: DEMO_WORDS });
});
