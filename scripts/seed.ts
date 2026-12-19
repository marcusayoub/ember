// Seeds demo data. Requires DEMO_MODE=true and refuses a database holding real data.
import { systemNow } from "../src/server/clock";
import { getDb } from "../src/server/db";
import { env } from "../src/server/env";
import { SeedRefused, seedDemo } from "../src/server/seed";
import { demoLibrary } from "../src/server/seed/library";

if (!env().demoMode) {
  console.error("Set DEMO_MODE=true to seed demo data.");
  process.exit(1);
}

try {
  const { start, today } = seedDemo(getDb(), systemNow(), { library: demoLibrary });
  console.log(`Demo data seeded from ${start} to ${today}.`);
} catch (e) {
  if (e instanceof SeedRefused) {
    console.error(e.message);
    process.exit(1);
  }
  throw e;
}
