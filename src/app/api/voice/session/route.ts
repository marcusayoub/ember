import { NextResponse } from "next/server";
import { getTranscriber } from "@/integrations/registry";
import { withSession } from "@/server/http";

export const dynamic = "force-dynamic";

/**
 * Starts live transcription: a short lived token the phone uses to stream its microphone straight to OpenAI and get
 * words back as they are spoken. The API key never leaves the server, and the token is never logged or stored.
 * 503 means no live mode: the phone records and transcribes when you stop, as before.
 */
export const POST = withSession(async () => {
  const live = getTranscriber()?.liveSession;
  if (!live) return NextResponse.json({ error: "live_not_connected" }, { status: 503 });
  try {
    return NextResponse.json(await live(), { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "live_failed" }, { status: 502 });
  }
});
