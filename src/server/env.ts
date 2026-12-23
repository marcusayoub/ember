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
    /** The model for live transcription (OpenAI Realtime), used only when the service is OpenAI. */
    transcriptionLiveModel: e.TRANSCRIPTION_LIVE_MODEL || "gpt-live-transcribe",
    googleClientId: e.GOOGLE_CLIENT_ID ?? "",
    googleClientSecret: e.GOOGLE_CLIENT_SECRET ?? "",
    whoopClientId: e.WHOOP_CLIENT_ID ?? "",
    whoopClientSecret: e.WHOOP_CLIENT_SECRET ?? "",
    /**
     * Whoop only accepts https redirect addresses, so it can use its own address (such as the Tailscale one)
     * while everything else stays on APP_URL. Empty means APP_URL.
     */
    whoopRedirectUri: e.WHOOP_REDIRECT_URI || `${(e.APP_URL ?? "http://localhost:3000").replace(/\/$/, "")}/api/oauth/whoop/callback`,
    whoopOwnOrigin: Boolean(e.WHOOP_REDIRECT_URI),
    vapidPublicKey: e.VAPID_PUBLIC_KEY ?? "",
    vapidPrivateKey: e.VAPID_PRIVATE_KEY ?? "",
    vapidSubject: e.VAPID_SUBJECT ?? "",
    /** Optional fixed clock for end to end tests, as an ISO instant. */
    fixedNow: e.APP_NOW ?? "",
    disableScheduler: flag(e.DISABLE_SCHEDULER),
  };
}

export type Env = ReturnType<typeof env>;

/**
 * Where Whoop's Connect button starts. With its own redirect address, the flow starts on that address,
 * so the state cookie is set on the same host Whoop sends the person back to.
 */
export function whoopStartHref(): string {
  const e = env();
  return e.whoopOwnOrigin ? `${new URL(e.whoopRedirectUri).origin}/api/oauth/whoop/start` : "/api/oauth/whoop/start";
}
