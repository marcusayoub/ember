import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";
const PAGES = ["/habits", "/more", "/goals", "/tasks", "/tasks/categories", "/tasks/formats", "/tasks/formats/simple", "/train", "/train/new", "/train/routines", "/train/routines/new", "/train/health", "/journal", "/library", "/library/new", "/activity", "/settings", "/ember"];

test("main pages have no serious accessibility problems", async ({ page }) => {
  await signIn(page);
  const problems: string[] = [];
  for (const path of PAGES) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    for (const v of result.violations.filter((x) => x.impact === "serious" || x.impact === "critical")) {
      problems.push(`${path}: ${v.id} (${v.nodes.length}) ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
    }
  }
  expect(problems, problems.join("\n")).toEqual([]);
});

test("Ember's chat panel has no serious accessibility problems", async ({ page }) => {
  await signIn(page);
  await page.goto("/habits");
  await page.getByRole("button", { name: /Open Ember/ }).click();
  await page.getByRole("button", { name: "Talk to Ember" }).click();
  await expect(page.getByRole("dialog", { name: "Chat with Ember" })).toBeVisible();
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  const problems = result.violations.filter((x) => x.impact === "serious" || x.impact === "critical").map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
  expect(problems, problems.join("\n")).toEqual([]);
});

test("the habit sheet, adding and editing, has no serious accessibility problems", async ({ page }) => {
  await signIn(page);
  await page.goto("/habits");
  const check = async (label: string) => {
    // The sheet fades in; colour contrast is only true once it has finished.
    await page.waitForFunction(() => document.querySelector("dialog[open]")?.getAnimations().every((a) => a.playState === "finished"));
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    return result.violations.filter((x) => x.impact === "serious" || x.impact === "critical").map((v) => `${label} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
  };
  await page.getByRole("button", { name: "Add a habit" }).click();
  const add = page.getByRole("dialog", { name: "New habit" });
  await add.getByLabel("Name").fill("Evening walk");
  await expect(add.getByRole("button", { name: "Physical", exact: true })).toHaveAttribute("aria-pressed", "true");
  await add.getByRole("button", { name: "More options" }).click();
  const problems = await check("add");
  await add.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Edit habits" }).click();
  await page.getByRole("button", { name: /^Reading/ }).click();
  await expect(page.getByRole("dialog", { name: "Edit habit" })).toBeVisible();
  problems.push(...(await check("edit")));
  expect(problems, problems.join("\n")).toEqual([]);
});
