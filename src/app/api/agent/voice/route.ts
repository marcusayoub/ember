import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { isJournalTranscript, runChat } from "@/agent/runner";
import { getTranscriber } from "@/integrations/registry";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { badRequest, withSession } from "@/server/http";

export const dynamic = "force-dynamic";

/** Three minutes of compressed speech is well under this. */
const MAX_AUDIO_BYTES = 20 * 1024 * 1024;

/**
 * Turns Ember's mic recording into text, which the chat then sends like a typed message.
 * Speech starting with "journal" is saved here as a private entry straight away, so its words never travel back.
 */
export const POST = withSession(async (req: Request) => {
  const transcriber = getTranscriber();
  if (!transcriber) return NextResponse.json({ error: "transcription_not_connected" }, { status: 503 });
  const form = await req.formData().catch(() => null);
  const audio = form?.get("audio");
  if (!(audio instanceof Blob) || audio.size === 0) return badRequest();
  if (audio.size > MAX_AUDIO_BYTES) return badRequest("too_large");
  let transcript: string;
  try {
    // The audio stays in memory for this request and is then dropped. Only the text is kept.
    transcript = await transcriber.transcribe(audio, audio instanceof File && audio.name ? audio.name : "voice.webm");
  } catch {
    return NextResponse.json({ error: "transcription_failed" }, { status: 502 });
  }
  if (isJournalTranscript(transcript)) {
    const result = await runChat(makeCtx(getDb()), { text: transcript, source: "voice" }, null);
    revalidatePath("/", "layout");
    return NextResponse.json({ journal: result });
  }
  return NextResponse.json({ transcript });
});
