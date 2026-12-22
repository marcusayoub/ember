"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { copy } from "@/copy";
import { askAction } from "@/app/(app)/library/actions";
import type { AskResult } from "@/agent/ask";
import { AgentText } from "@/components/agent/AgentText";
import { Button, Input } from "@/components/ui";

export function AskBox() {
  const [q, setQ] = useState("");
  const [result, setResult] = useState<AskResult | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="space-y-3">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!q.trim()) return;
          start(async () => setResult(await askAction(q)));
        }}
      >
        <label htmlFor="ask-q" className="sr-only">
          {copy.library.ask}
        </label>
        <Input id="ask-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder={copy.library.askPlaceholder} />
        <Button type="submit" disabled={pending || !q.trim()}>
          {copy.library.askButton}
        </Button>
      </form>
      {pending && <p className="label sweep text-muted">{copy.agent.thinking}</p>}
      {result && !pending && (
        <div role="status" className="space-y-2">
          {result.kind === "nothing" && <p className="text-body text-muted">{copy.library.nothingFound}</p>}
          {result.kind === "answer" && <AgentText text={result.answer} />}
          {(result.kind === "not_connected" || result.kind === "failed") && (
            <>
              <p className="text-small text-muted">{result.kind === "failed" ? copy.library.askFailed : copy.library.agentOffline}</p>
              <ul className="space-y-1">
                {result.hits.map((h) => (
                  <li key={`${h.id}:${h.pageNumber ?? 0}`}>
                    <Link href={h.pageNumber ? `/library/${h.id}#page=${h.pageNumber}` : `/library/${h.id}`} className="text-body text-text underline decoration-accent underline-offset-4">
                      {h.title}
                      {h.pageNumber ? `, ${copy.library.page(h.pageNumber)}` : ""}
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  );
}
