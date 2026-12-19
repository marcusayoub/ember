// Takes screenshots of app pages at phone and laptop sizes.
// Usage: node scripts/screenshots.mjs <baseUrl> <outDir> <path> [path...]
import { chromium } from "@playwright/test";
import fs from "node:fs";

const [base, out, ...paths] = process.argv.slice(2);
const PASS = process.env.SHOT_PASSPHRASE || "correct horse battery staple";
fs.mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
for (const [label, viewport] of [["phone", { width: 390, height: 844 }], ["laptop", { width: 1440, height: 900 }]]) {
  const page = await browser.newPage({ viewport });
  await page.goto(`${base}/login`);
  if (page.url().includes("/setup")) {
    await page.screenshot({ path: `${out}/${label}-setup.png` });
    await page.fill("#passphrase", PASS);
    await page.fill("#confirm", PASS);
    await page.click("button[type=submit]");
    await page.waitForURL((u) => !u.pathname.startsWith("/setup"));
  } else if (page.url().includes("/login")) {
    await page.screenshot({ path: `${out}/${label}-login.png` });
    await page.fill("#passphrase", PASS);
    await page.click("button[type=submit]");
    await page.waitForURL((u) => !u.pathname.startsWith("/login"));
  }
  for (const p of paths) {
    await page.goto(`${base}${p}`);
    await page.waitForLoadState("networkidle");
    const name = p === "/" ? "home" : p.replace(/^\//, "").replace(/[/?=&]/g, "_");
    await page.screenshot({ path: `${out}/${label}-${name}.png`, fullPage: false });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    if (overflow) console.log(`OVERFLOW ${label} ${p}`);
  }
  // Optional: send one utterance through the text input and capture the result card.
  if (process.env.SHOT_AGENT) {
    await page.goto(`${base}/`);
    await page.click("button[aria-label=Type]");
    await page.fill("#agent-text", process.env.SHOT_AGENT);
    await page.keyboard.press("Enter");
    await page.waitForSelector("[role=status]", { timeout: 15000 });
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${out}/${label}-agent-card.png` });
  }
  await page.close();
}
await browser.close();
console.log("done");
