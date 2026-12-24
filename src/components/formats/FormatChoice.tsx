"use client";

import { useTransition } from "react";
import { copy } from "@/copy";
import { Button } from "@/components/ui";
import { useToast } from "@/components/ui/Toast";
import type { ListFormat } from "@/domain/listFormats";
import { chooseFormatAction, tryFormatAction } from "@/app/(app)/tasks/formats/actions";

/**
 * "Use this format" and "Try for 7 days" under a tutorial. Both say already in use for the format the Tasks page
 * shows now; during a try of this format the second shows which day it is.
 */
export function FormatChoice({ format, current, tryDay }: { format: ListFormat; current: ListFormat; tryDay: number | null }) {
  const [pending, start] = useTransition();
  const toast = useToast();
  const inUse = format === current;
  const act = (fn: (f: string) => Promise<{ error?: string }>) =>
    start(async () => {
      const r = await fn(format);
      if (r.error) toast({ message: r.error, tone: "alert" });
    });
  return (
    <div className="grid grid-cols-2 gap-2.5">
      <Button variant={inUse ? "done" : "secondary"} className="min-h-[50px]" disabled={inUse || pending} onClick={() => act(chooseFormatAction)}>
        {inUse ? copy.formats.alreadyInUse : copy.formats.use}
      </Button>
      <Button variant={inUse ? "done" : "primary"} className="min-h-[50px]" disabled={inUse || pending} onClick={() => act(tryFormatAction)}>
        {tryDay !== null && inUse ? copy.formats.tryDay(tryDay) : inUse ? copy.formats.alreadyInUse : copy.formats.tryIt}
      </Button>
    </div>
  );
}
