"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { copy } from "@/copy";
import { Button } from "@/components/ui";

export function UndoBatch({ batchId }: { batchId: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const undo = async () => {
    setBusy(true);
    const res = await fetch("/api/undo", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ batchId }) }).catch(() => null);
    const body = (await res?.json().catch(() => null)) as { ok: boolean; skipped: unknown[] } | null;
    setBusy(false);
    if (!body) return;
    if (!body.ok) setNote(copy.agent.undoExpired);
    else if (body.skipped.length) setNote(copy.agent.undoPartial(body.skipped.length));
    router.refresh();
  };
  return (
    <div className="flex flex-col items-end gap-1">
      <Button disabled={busy} onClick={undo}>
        {copy.agent.undo}
      </Button>
      {note && <p className="text-small text-muted">{note}</p>}
    </div>
  );
}
