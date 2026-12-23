"use client";

import { copy } from "@/copy";
import { openEmberChat } from "@/components/agent/emberChatStore";
import { Button } from "@/components/ui";

export function StartReview() {
  return (
    <Button id="start-review" variant="primary" onClick={() => openEmberChat(document.getElementById("start-review"), copy.review.say)}>
      {copy.review.start}
    </Button>
  );
}
