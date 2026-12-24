import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("the format picker opens a tutorial that plays, and Simple list shows as in use", async ({ page }) => {
  await signIn(page);
  await page.goto("/tasks");
  await page.getByRole("link", { name: "Formats", exact: true }).click();
  await expect(page.getByRole("heading", { name: "List formats" })).toBeVisible();
  await expect(page.locator('a[href^="/tasks/formats/"]')).toHaveCount(9);
  await page.getByRole("link", { name: /^Simple list/ }).click();
  await expect(page.getByRole("heading", { name: "Simple list" })).toBeVisible();
  await expect(page.getByText("Step 1 of 3")).toBeAttached();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByText("Step 2 of 3")).toBeAttached();
  await expect(page.getByRole("button", { name: "Already in use" })).toHaveCount(2);
});

test("switching to Big 3, placing a task and switching back leaves the Simple list unchanged", async ({ page }) => {
  await signIn(page);
  const today = page.locator('section[aria-labelledby="tasks-heading"]');
  const links = today.locator('a[href^="/tasks/"]:not([href="/tasks/categories"])');
  const titles = async () => {
    await expect(links.first()).toBeAttached();
    return (await links.evaluateAll((as) => as.map((a) => a.getAttribute("href") ?? ""))).sort();
  };
  const choose = async (format: string) => {
    await page.goto(`/tasks/formats/${format}`);
    await page.getByRole("button", { name: "Use this format" }).click();
    await expect(page.getByRole("button", { name: "Already in use" }).first()).toBeVisible();
    await page.goto("/tasks");
  };

  // An earlier test may have deleted everything, so this one brings its own tasks, added under Not placed yet.
  await choose("big3");
  for (const title of ["Format test one", "Format test two"]) {
    await today.getByRole("textbox", { name: /^New task/ }).fill(title);
    await page.keyboard.press("Enter");
    await expect(page.getByRole("link", { name: title })).toBeVisible();
  }

  await choose("simple");
  const before = await titles();
  expect(before.length).toBeGreaterThan(1);

  await choose("big3");
  await expect(page.getByText("Showing Big 3 and quick wins")).toBeVisible();
  await page.getByRole("button", { name: /^Move / }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: /^Big 3/ }).click();
  await expect(page.getByText("1 of 3")).toBeVisible();
  expect(await titles()).toEqual(before);

  await choose("simple");
  expect(await titles()).toEqual(before);
});
