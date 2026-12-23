"use client";

import { copy } from "@/copy";
import { ReplyBlocks } from "@/components/agent/ReplyBlocks";
import { openEmberChat } from "@/components/agent/emberChatStore";
import type { ReplyBlock } from "@/domain/replyBlocks";

/** The morning brief, drawn like Ember's replies. Plan my day opens the chat and sends it; Talk to Ember only opens it. */
export function BriefBlocks({ blocks }: { blocks: ReplyBlock[] }) {
  return (
    <ReplyBlocks
      blocks={blocks}
      choicesActive
      onChoice={(text) => openEmberChat(document.activeElement as HTMLElement | null, text === copy.checkin.talkToEmber ? undefined : text)}
      onNavigate={() => {}}
    />
  );
}
