"use client";

import { useState, useTransition } from "react";
import { copy } from "@/copy";
import { deleteJournalAction, updateJournalAction } from "@/app/(app)/journal/actions";
import { Button, Notice, Textarea } from "@/components/ui";
import { ShinyButton } from "@/components/ui/shiny-button";

export function JournalEditor({ id, text: initial }: { id: number; text: string }) {
  const [text, setText] = useState(initial);
  const [error, setError] = useState(false);
  const [pending, start] = useTransition();
  return (
    <div className="space-y-3">
      <label htmlFor="entry-text" className="label block text-muted">
        {copy.journal.text}
      </label>
      <Textarea id="entry-text" rows={10} value={text} onChange={(e) => setText(e.target.value)} />
      {error && <Notice tone="alert">{copy.app.saveFailed}</Notice>}
      <div className="flex flex-wrap gap-2">
        <ShinyButton disabled={pending || !text.trim()} onClick={() => start(async () => setError(Boolean((await updateJournalAction(id, text))?.error)))}>
          {copy.app.save}
        </ShinyButton>
        <Button variant="danger" disabled={pending} onClick={() => start(() => deleteJournalAction(id))}>
          {copy.journal.delete}
        </Button>
      </div>
    </div>
  );
}
