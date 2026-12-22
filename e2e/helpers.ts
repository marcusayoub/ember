import { expect, type Page } from "@playwright/test";

export const PASS = "correct horse battery staple";

/** Signs in, or sets up when the app is fresh. */
export async function signIn(page: Page): Promise<void> {
  await page.goto("/login");
  await page.fill("#passphrase", PASS);
  if (page.url().includes("/setup")) {
    await page.fill("#confirm", PASS);
    await page.getByRole("button", { name: "Create and sign in" }).click();
  } else {
    await page.getByRole("button", { name: "Sign in" }).click();
  }
  await expect(page).toHaveURL("http://localhost:3399/habits");
}
