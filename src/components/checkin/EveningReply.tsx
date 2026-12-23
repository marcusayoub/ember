"use client";

import { useState } from "react";
import { copy } from "@/copy";
import { openEmberChat } from "@/components/agent/emberChatStore";
import { Button, Textarea } from "@/components/ui";

/**
 * The evening check in's answer box. What you write goes to Ember as a normal message, marked as the evening reply,
 * so it logs what you did with cards and Undo, and may offer one thing for tomorrow and one memory to accept.
 */
export function EveningReply() {
  const [text, setText] = useState("");
  const send = () => {
    const v = text.trim();
    if (!v) return;
    openEmberChat(document.getElementById("evening-reply"), v, "evening");
    setText("");
  };
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <label htmlFor="evening-reply" className="label text-text">
        {copy.checkin.replyLabel}
      </label>
      <Textarea id="evening-reply" value={text} onChange={(e) => setText(e.target.value)} rows={3} placeholder={copy.checkin.replyPlaceholder} />
      <p className="text-small text-muted">{copy.checkin.replyHint}</p>
      <Button type="submit" variant="primary" disabled={!text.trim()}>
        {copy.checkin.replySend}
      </Button>
    </form>
  );
}
