import { NextResponse } from "next/server";
import { getTranscriber } from "@/integrations/registry";
import { badRequest, withSession } from "@/server/http";

export const dynamic = "force-dynamic";

const MAX_AUDIO_BYTES = 20 * 1024 * 1024;

/**
 * Journal audio goes to the transcription service only. The text comes back for the user to
 * check before saving, and it is never sent to the language model or logged.
 */
export const POST = withSession(async (req: Request) => {
  const transcriber = getTranscriber();
  if (!transcriber) return NextResponse.json({ error: "transcription_not_connected" }, { status: 503 });
  const form = await req.formData().catch(() => null);
  const audio = form?.get("audio");
  if (!(audio instanceof Blob) || audio.size === 0) return badRequest();
  if (audio.size > MAX_AUDIO_BYTES) return badRequest("too_large");
  try {
    const text = await transcriber.transcribe(audio, audio instanceof File && audio.name ? audio.name : "journal.webm");
    return NextResponse.json({ text });
  } catch {
    return NextResponse.json({ error: "transcription_failed" }, { status: 502 });
  }
});
