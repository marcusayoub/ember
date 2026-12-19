import { makeCtx } from "./clock";
import { getDb } from "./db";
import { ensureExerciseCatalog } from "./services/exerciseCatalog";
import { runRollover } from "./services/tasks";

const g = globalThis as unknown as { __ppCatalogReady?: boolean };

/**
 * Work that must happen whenever the app is opened, regardless of the scheduler.
 * Rollover is idempotent, so running it on every page load is safe and means a server outage cannot skip it.
 */
export function ensureStartup(): void {
  const db = getDb();
  if (!g.__ppCatalogReady) {
    ensureExerciseCatalog(db);
    g.__ppCatalogReady = true;
  }
  runRollover(makeCtx(db));
}
