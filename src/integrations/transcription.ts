/** Turns audio into text. The audio is held in memory for the request only and never written to disk. */
export interface Transcriber {
  readonly kind: "live" | "fake";
  transcribe(audio: Blob, filename: string): Promise<string>;
}

export class TranscriptionError extends Error {}

/** Any OpenAI compatible transcription endpoint, including a self hosted Whisper server. */
export function liveTranscriber(baseUrl: string, apiKey: string, model: string, fetchImpl: typeof fetch = fetch): Transcriber {
  return {
    kind: "live",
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

/** Demo stand in: returns a fixed sentence so the voice flow can be tried without a key. */
export function fakeTranscriber(): Transcriber {
  return {
    kind: "fake",
    async transcribe() {
      return "I ran and read 20 pages";
    },
  };
}
