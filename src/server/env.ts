import path from "node:path";

/** Server configuration from the environment. Read lazily so tests can set variables first. */
export function env() {
  const e = process.env;
  const flag = (v: string | undefined) => v === "true" || v === "1";
  return {
    dataDir: path.resolve(/*turbopackIgnore: true*/ e.DATA_DIR ?? "./data"),
    demoMode: flag(e.DEMO_MODE),
    appUrl: (e.APP_URL ?? "http://localhost:3000").replace(/\/$/, ""),
    encryptionKey: e.ENCRYPTION_KEY ?? "",
    cookieSecure: e.COOKIE_SECURE !== "false",
    anthropicApiKey: e.ANTHROPIC_API_KEY ?? "",
    anthropicModel: e.ANTHROPIC_MODEL || "claude-sonnet-5-5",
    transcriptionBaseUrl: (e.TRANSCRIPTION_BASE_URL ?? "").replace(/\/$/, ""),
    transcriptionApiKey: e.TRANSCRIPTION_API_KEY ?? "",
    transcriptionModel: e.TRANSCRIPTION_MODEL || "whisper-1",
    googleClientId: e.GOOGLE_CLIENT_ID ?? "",
    googleClientSecret: e.GOOGLE_CLIENT_SECRET ?? "",
    whoopClientId: e.WHOOP_CLIENT_ID ?? "",
    whoopClientSecret: e.WHOOP_CLIENT_SECRET ?? "",
    vapidPublicKey: e.VAPID_PUBLIC_KEY ?? "",
    vapidPrivateKey: e.VAPID_PRIVATE_KEY ?? "",
    vapidSubject: e.VAPID_SUBJECT ?? "",
    /** Optional fixed clock for end to end tests, as an ISO instant. */
    fixedNow: e.APP_NOW ?? "",
    disableScheduler: flag(e.DISABLE_SCHEDULER),
  };
}

export type Env = ReturnType<typeof env>;
