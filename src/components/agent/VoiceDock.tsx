"use client";

import { copy } from "@/copy";
import { Icon } from "@/components/ui/Icon";

/** Placeholder dock for phase 1. The working recorder and text input arrive in phase 3. */
export function VoiceDock() {
  return (
    <div className="pointer-events-none flex h-20 items-center justify-center">
      <button
        type="button"
        disabled
        aria-label={copy.agent.voice}
        className="deco glow pointer-events-auto flex h-16 w-16 items-center justify-center bg-neon text-bg disabled:opacity-60"
      >
        <Icon name="mic" size={28} />
      </button>
    </div>
  );
}
