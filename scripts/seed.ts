// Seeds demo data. Requires DEMO_MODE=true and refuses a database holding real data.
import { systemNow } from "../src/server/clock";
import { getDb } from "../src/server/db";
import { env } from "../src/server/env";
import { SeedRefused, seedDemo } from "../src/server/seed";
import { seedDemoLibrary } from "../src/server/seed/library";
import { markSuccess, saveTokens } from "../src/integrations/tokens";
import { makeCtx } from "../src/server/clock";
import { addDays, zonedDateTimeToUtc } from "../src/domain/dates";
import { createProposal } from "../src/server/services/proposals";

if (!env().demoMode) {
  console.error("Set DEMO_MODE=true to seed demo data.");
  process.exit(1);
}

try {
  const { start, today } = seedDemo(getDb(), systemNow());
  const db = getDb();
  const e = env();
  // Without real keys the demo uses the fake calendar and Whoop clients, shown as "Demo data".
  for (const [provider, live] of [["google", e.googleClientId], ["whoop", e.whoopClientId]] as const) {
    if (!live) {
      saveTokens(db, provider, { accessToken: "demo", refreshToken: "demo", expiresIn: 3600 * 24 * 365 });
      markSuccess(db, provider);
    }
  }
  await seedDemoLibrary(db, systemNow());
  const ctx = makeCtx(db);
  const start10 = zonedDateTimeToUtc(addDays(today, 1), "10:00", ctx.settings.timezone);
  createProposal(ctx, { title: "Deep work on the proposal", startAt: start10.toISOString(), endAt: new Date(start10.getTime() + 90 * 60_000).toISOString() });
  console.log(`Demo data seeded from ${start} to ${today}.`);
} catch (e) {
  if (e instanceof SeedRefused) {
    console.error(e.message);
    process.exit(1);
  }
  throw e;
}
