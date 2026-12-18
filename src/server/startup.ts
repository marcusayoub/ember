import { makeCtx } from "./clock";
import { getDb } from "./db";
import { runRollover } from "./services/tasks";

/**
 * Work that must happen whenever the app is opened, regardless of the scheduler.
 * Rollover is idempotent, so running it on every page load is safe and means a server outage cannot skip it.
 */
export function ensureStartup(): void {
  runRollover(makeCtx(getDb()));
}
