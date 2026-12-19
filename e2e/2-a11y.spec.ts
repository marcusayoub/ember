import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";
const PAGES = ["/", "/habits", "/goals", "/tasks", "/train", "/train/new", "/train/health", "/journal", "/library", "/library/new", "/calendar", "/activity", "/settings"];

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
