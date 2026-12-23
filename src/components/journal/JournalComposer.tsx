"use client";

import { useState, useTransition } from "react";
import { copy } from "@/copy";
import { saveJournalAction } from "@/app/(app)/journal/actions";
import { Button, Icon, Notice, Textarea } from "@/components/ui";
import { ShinyButton } from "@/components/ui/shiny-button";
import { DictationPanel } from "@/components/voice/DictationPanel";
import { useDictation } from "@/components/voice/useDictation";

/** Record, check the transcript, correct it and save. The text box can also be typed in directly. */
export function JournalComposer() {
  const [text, setText] = useState("");
  // Dictated words stay neon orange while you check them, until the entry is saved.
  const [voiceDraft, setVoiceDraft] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  // The journal transcript goes only to the transcription service, never to the language model.
  const dictation = useDictation({
    onDone: (words) => {
      const v = words.trim();
      if (!v) return;
      setText((t) => (t.trim() ? `${t.trim()}\n${v}` : v));
      setVoiceDraft(true);
    },
    onError: (msg) => setMessage(msg === copy.agent.transcriptionFailed ? copy.journal.transcriptionFailed : msg),
  });
  const dictating = dictation.active;

  const record = () => {
    setMessage(null);
    setSaved(false);
    void dictation.start();
  };

  return (
    <div className="space-y-3">
      {dictating ? (
        <DictationPanel status={dictation.status} stretches={dictation.stretches} seconds={dictation.seconds} onStop={dictation.stop} onCancel={dictation.cancel} />
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <ShinyButton onClick={record} icon={<Icon name="mic" size={18} />}>
            {copy.journal.record}
          </ShinyButton>
        </div>
      )}
      <label htmlFor="journal-text" className="label block text-muted">
        {text ? copy.journal.review : copy.journal.text}
      </label>
      <Textarea
        id="journal-text"
        rows={5}
        value={text}
        data-voice={voiceDraft ? "true" : undefined}
        className={voiceDraft ? "voice-glow text-voice!" : undefined}
        onChange={(e) => {
          setText(e.target.value);
          if (!e.target.value.trim()) setVoiceDraft(false);
        }}
      />
      {message && <Notice tone="alert">{message}</Notice>}
      {saved && <p className="text-small text-text">{copy.journal.savedPrivate}</p>}
      <Button
        disabled={pending || !text.trim() || dictating}
        onClick={() =>
          start(async () => {
            const r = await saveJournalAction(text);
            if (r.ok) {
              setText("");
              setVoiceDraft(false);
              setSaved(true);
            } else setMessage(copy.app.saveFailed);
          })
        }
      >
        {copy.journal.save}
      </Button>
    </div>
  );
}
