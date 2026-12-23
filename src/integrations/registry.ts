import { env } from "@/server/env";
import { liveClaude, type LlmClient } from "./claude";
import { fakeClaude } from "./fakeClaude";
import { fakePush, livePush, type PushSender } from "./push";
import { fakeTranscriber, liveTranscriber, type Transcriber } from "./transcription";
import { fakeGoogle, liveGoogle, type GoogleCalendar } from "./google";
import { fakeWhoop, liveWhoop, type WhoopClient } from "./whoop";
import { getDb } from "@/server/db";
import { getSettings } from "@/server/settings";

export type IntegrationMode = "live" | "fake" | "off";

/** Missing keys select "not connected" in normal mode and the deterministic fake in demo mode. */
function pick<T>(configured: boolean, live: () => T, fake: () => T): { mode: IntegrationMode; client: T | null } {
  if (configured) return { mode: "live", client: live() };
  if (env().demoMode) return { mode: "fake", client: fake() };
  return { mode: "off", client: null };
}

const g = globalThis as unknown as { __ppIntegrations?: ReturnType<typeof build>; __ppTestOverrides?: Partial<Overrides> };

interface Overrides {
  llm: LlmClient | null;
  transcriber: Transcriber | null;
  push: PushSender | null;
  google: GoogleCalendar | null;
  whoop: WhoopClient | null;
}

function build() {
  const e = env();
  return {
    llm: pick<LlmClient>(Boolean(e.anthropicApiKey), () => liveClaude(e.anthropicApiKey, e.anthropicModel), fakeClaude),
    transcriber: pick<Transcriber>(Boolean(e.transcriptionBaseUrl), () => liveTranscriber(e.transcriptionBaseUrl, e.transcriptionApiKey, e.transcriptionModel, e.transcriptionLiveModel), fakeTranscriber),
    google: pick<GoogleCalendar>(
      Boolean(e.googleClientId && e.googleClientSecret),
      () => liveGoogle(e.googleClientId, e.googleClientSecret, `${e.appUrl}/api/oauth/google/callback`),
      () => fakeGoogle(() => getSettings(getDb()).timezone),
    ),
    whoop: pick<WhoopClient>(Boolean(e.whoopClientId && e.whoopClientSecret), () => liveWhoop(e.whoopClientId, e.whoopClientSecret, e.whoopRedirectUri), fakeWhoop),
    push: pick<PushSender>(Boolean(e.vapidPublicKey && e.vapidPrivateKey && e.vapidSubject), () => livePush(e.vapidPublicKey, e.vapidPrivateKey, e.vapidSubject), fakePush),
  };
}

export function integrations() {
  if (!g.__ppIntegrations) g.__ppIntegrations = build();
  return g.__ppIntegrations;
}

export function getLlm(): LlmClient | null {
  return g.__ppTestOverrides?.llm !== undefined ? g.__ppTestOverrides.llm : integrations().llm.client;
}

export function getTranscriber(): Transcriber | null {
  return g.__ppTestOverrides?.transcriber !== undefined ? g.__ppTestOverrides.transcriber : integrations().transcriber.client;
}

export function getPush(): PushSender | null {
  return g.__ppTestOverrides?.push !== undefined ? g.__ppTestOverrides.push : integrations().push.client;
}

export function getGoogle(): GoogleCalendar | null {
  return g.__ppTestOverrides?.google !== undefined ? g.__ppTestOverrides.google : integrations().google.client;
}

export function getWhoop(): WhoopClient | null {
  return g.__ppTestOverrides?.whoop !== undefined ? g.__ppTestOverrides.whoop : integrations().whoop.client;
}

/** Tests replace clients here. */
export function setTestIntegrations(o: Partial<Overrides> | undefined): void {
  g.__ppTestOverrides = o;
}
