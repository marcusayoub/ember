/**
 * A live transcription session for the phone. "openai": a short lived token the phone uses to open one WebRTC
 * transcription session with OpenAI; the API key itself stays here. "fake": demo mode, where the phone plays `text`
 * back word by word.
 */
export type LiveSession = { kind: "openai"; value: string; expiresAt: number } | { kind: "fake"; text: string };

/** Turns audio into text. The audio is held in memory for the request only and never written to disk. */
export interface Transcriber {
  readonly kind: "live" | "fake";
  transcribe(audio: Blob, filename: string): Promise<string>;
  /** Null when the service has no live mode (anything but OpenAI): the phone then transcribes when you stop. */
  liveSession: (() => Promise<LiveSession>) | null;
}

/** How long the phone has to start its session with the token. It is needed only to connect. */
export const LIVE_TOKEN_SECONDS = 60;

/** The request body for a transcription only Realtime session, as OpenAI's client_secrets reference gives it. */
export function liveSessionRequest(model: string) {
  return {
    expires_after: { anchor: "created_at", seconds: LIVE_TOKEN_SECONDS },
    session: {
      type: "transcription",
      audio: {
        input: {
          transcription: { model },
          // The phone decides where a stretch of speech ends (a pause) and commits it itself.
          turn_detection: null,
          noise_reduction: { type: "near_field" },
        },
      },
    },
  };
}

/** Live transcription is OpenAI's Realtime API, so it is on only when the service is OpenAI. */
export function supportsLive(baseUrl: string): boolean {
  try {
    return new URL(baseUrl).hostname === "api.openai.com";
  } catch {
    return false;
  }
}

export class TranscriptionError extends Error {}

/** Any OpenAI compatible transcription endpoint, including a self hosted Whisper server. */
export function liveTranscriber(baseUrl: string, apiKey: string, model: string, liveModel = "gpt-live-transcribe", fetchImpl: typeof fetch = fetch): Transcriber {
  return {
    kind: "live",
    liveSession:
      supportsLive(baseUrl) && apiKey
        ? async () => {
            const res = await fetchImpl(`${baseUrl}/realtime/client_secrets`, {
              method: "POST",
              headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
              body: JSON.stringify(liveSessionRequest(liveModel)),
              signal: AbortSignal.timeout(15_000),
            }).catch(() => {
              throw new TranscriptionError("network");
            });
            if (!res.ok) throw new TranscriptionError(`status ${res.status}`);
            const body = (await res.json().catch(() => null)) as { value?: unknown; expires_at?: unknown } | null;
            if (!body || typeof body.value !== "string" || !body.value) throw new TranscriptionError("bad response");
            // Only the short lived token goes back to the phone, never the key.
            return { kind: "openai", value: body.value, expiresAt: typeof body.expires_at === "number" ? body.expires_at : 0 };
          }
        : null,
    async transcribe(audio, filename) {
      const form = new FormData();
      form.append("file", audio, filename);
      form.append("model", model);
      form.append("response_format", "json");
      const res = await fetchImpl(`${baseUrl}/audio/transcriptions`, {
        method: "POST",
        headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
        body: form,
        signal: AbortSignal.timeout(60_000),
      }).catch(() => {
        throw new TranscriptionError("network");
      });
      if (!res.ok) throw new TranscriptionError(`status ${res.status}`);
      const body = (await res.json().catch(() => null)) as { text?: unknown } | null;
      if (!body || typeof body.text !== "string") throw new TranscriptionError("bad response");
      return body.text.trim();
    },
  };
}

const FAKE_TRANSCRIPT = "I ran and read 20 pages";

/** Demo stand in: returns a fixed sentence so the voice flow can be tried without a key. */
export function fakeTranscriber(): Transcriber {
  return {
    kind: "fake",
    async transcribe() {
      return FAKE_TRANSCRIPT;
    },
    async liveSession() {
      return { kind: "fake", text: FAKE_TRANSCRIPT };
    },
  };
}
