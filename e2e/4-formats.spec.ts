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
