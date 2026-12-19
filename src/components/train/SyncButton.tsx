"use client";

import { useState, useTransition } from "react";
import { copy } from "@/copy";
import { syncWhoopAction } from "@/app/(app)/train/health/actions";
import { Button } from "@/components/ui";

export function SyncButton() {
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  return (
    <div className="flex items-center gap-3">
      <Button disabled={pending} onClick={() => start(async () => setFailed(!(await syncWhoopAction()).ok))}>
        {pending ? copy.health.syncing : copy.health.syncNow}
      </Button>
      {failed && <span className="text-small text-alert">{copy.health.syncFailed}</span>}
    </div>
  );
}
