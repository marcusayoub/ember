import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { isSetUp, SESSION_COOKIE, validateSession } from "./auth";
import { systemNow } from "./clock";
import { getDb } from "./db";

/** For pages: redirects to setup or login when there is no valid session. */
export async function requireSession(): Promise<void> {
  const db = getDb();
  if (!isSetUp(db)) redirect("/setup");
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!validateSession(db, token, systemNow())) redirect("/login");
}

export class UnauthorizedError extends Error {
  constructor() {
    super("Unauthorized");
  }
}

/** For server actions and route handlers: throws when there is no valid session. */
export async function assertSession(): Promise<void> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!validateSession(getDb(), token, systemNow())) throw new UnauthorizedError();
}

export async function hasSession(): Promise<boolean> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return validateSession(getDb(), token, systemNow());
}
