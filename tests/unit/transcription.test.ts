import { describe, expect, it } from "vitest";
import { fakeTranscriber, LIVE_TOKEN_SECONDS, liveSessionRequest, liveTranscriber, supportsLive } from "@/integrations/transcription";

const KEY = "sk-test-secret";

function recordingFetch(response: unknown, status = 200) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const impl = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(response), { status, headers: { "Content-Type": "application/json" } });
  }) as unknown as typeof fetch;
  return { calls, impl };
}

describe("live transcription session", () => {
  it("asks for a transcription only session with the phone in charge of pauses and a short token", () => {
    const body = liveSessionRequest("gpt-live-transcribe");
    expect(body.expires_after).toEqual({ anchor: "created_at", seconds: LIVE_TOKEN_SECONDS });
    expect(body.session.type).toBe("transcription");
    expect(body.session.audio.input.transcription.model).toBe("gpt-live-transcribe");
    expect(body.session.audio.input.turn_detection).toBeNull();
  });

  it("returns only the short lived token, never the key", async () => {
    const { calls, impl } = recordingFetch({ value: "ek_abc", expires_at: 1234, session: { id: "sess" } });
    const t = liveTranscriber("https://api.openai.com/v1", KEY, "whisper-1", "gpt-live-transcribe", impl);
    const session = await t.liveSession!();
    expect(session).toEqual({ kind: "openai", value: "ek_abc", expiresAt: 1234 });
    expect(JSON.stringify(session)).not.toContain(KEY);
    expect(calls[0]?.url).toBe("https://api.openai.com/v1/realtime/client_secrets");
    expect((calls[0]?.init.headers as Record<string, string>).Authorization).toBe(`Bearer ${KEY}`);
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual(liveSessionRequest("gpt-live-transcribe"));
  });

  it("fails cleanly on an error or a bad response", async () => {
    const bad = liveTranscriber("https://api.openai.com/v1", KEY, "whisper-1", "gpt-live-transcribe", recordingFetch({ error: "no" }, 401).impl);
    await expect(bad.liveSession!()).rejects.toThrow();
    const empty = liveTranscriber("https://api.openai.com/v1", KEY, "whisper-1", "gpt-live-transcribe", recordingFetch({}).impl);
    await expect(empty.liveSession!()).rejects.toThrow();
  });

  it("is off for services other than OpenAI, and without a key", () => {
    expect(supportsLive("https://api.openai.com/v1")).toBe(true);
    expect(supportsLive("http://localhost:8000/v1")).toBe(false);
    expect(supportsLive("not a url")).toBe(false);
    expect(liveTranscriber("http://localhost:8000/v1", KEY, "whisper-1").liveSession).toBeNull();
    expect(liveTranscriber("https://api.openai.com/v1", "", "whisper-1").liveSession).toBeNull();
  });

  it("plays the demo sentence in demo mode", async () => {
    expect(await fakeTranscriber().liveSession!()).toEqual({ kind: "fake", text: "I ran and read 20 pages" });
  });
});
