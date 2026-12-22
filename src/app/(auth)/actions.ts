"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { copy } from "@/copy";
import { isValidTimeZone } from "@/domain/dates";
import {
  checkPassphrase,
  createSession,
  destroySession,
  isSetUp,
  loginLocked,
  MIN_PASSPHRASE,
  recordLoginFailure,
  resetLoginFailures,
  SESSION_COOKIE,
  setPassphrase,
} from "@/server/auth";
import { systemNow } from "@/server/clock";
import { getDb } from "@/server/db";
import { env } from "@/server/env";

export interface AuthState {
  error?: string;
}

async function startSession() {
  const { token, expiresAt } = createSession(getDb(), systemNow());
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: env().cookieSecure,
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

const setupSchema = z.object({
  passphrase: z.string().min(MIN_PASSPHRASE).max(500),
  confirm: z.string(),
  timezone: z.string().refine(isValidTimeZone),
});

export async function setupAction(_prev: AuthState, form: FormData): Promise<AuthState> {
  const db = getDb();
  if (isSetUp(db)) return { error: copy.auth.alreadySetUp };
  const parsed = setupSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) {
    const short = String(form.get("passphrase") ?? "").length < MIN_PASSPHRASE;
    return { error: short ? copy.auth.tooShort(MIN_PASSPHRASE) : copy.app.genericError };
  }
  if (parsed.data.passphrase !== parsed.data.confirm) return { error: copy.auth.mismatch };
  await setPassphrase(db, parsed.data.passphrase, parsed.data.timezone);
  await startSession();
  redirect("/habits");
}

export async function loginAction(_prev: AuthState, form: FormData): Promise<AuthState> {
  const db = getDb();
  if (!isSetUp(db)) redirect("/setup");
  const now = Date.now();
  if (loginLocked(now)) return { error: copy.auth.locked };
  const passphrase = String(form.get("passphrase") ?? "");
  if (!(await checkPassphrase(db, passphrase))) {
    recordLoginFailure(now);
    return { error: loginLocked(now) ? copy.auth.locked : copy.auth.wrong };
  }
  resetLoginFailures();
  await startSession();
  redirect("/habits");
}

export async function logoutAction(): Promise<void> {
  const jar = await cookies();
  destroySession(getDb(), jar.get(SESSION_COOKIE)?.value);
  jar.delete(SESSION_COOKIE);
  redirect("/login");
}
