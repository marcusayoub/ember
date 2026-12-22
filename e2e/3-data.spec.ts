import { expect, test } from "@playwright/test";
import { signIn, PASS } from "./helpers";

test("export downloads a zip, then delete everything returns to setup", async ({ page }) => {
  await signIn(page);
  const res = await page.request.get("/api/export");
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toBe("application/zip");
  expect((await res.body()).subarray(0, 2).toString()).toBe("PK");

  await page.goto("/settings");
  await page.fill("#delete-confirm", "DELETE");
  await page.getByRole("button", { name: "Delete all data" }).click();
  await expect(page).toHaveURL(/\/setup/);
  // Nothing is left: a new passphrase starts an empty app.
  await page.fill("#passphrase", PASS);
  await page.fill("#confirm", PASS);
  await page.getByRole("button", { name: "Create and sign in" }).click();
  await expect(page).toHaveURL("http://localhost:3399/habits");
  await expect(page.getByText("No habits yet")).toBeVisible();
});
