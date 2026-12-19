"use client";

import { useState, useTransition } from "react";
import { copy } from "@/copy";
import { approveProposalAction, dismissProposalAction } from "@/app/(app)/calendar/actions";
import { Button } from "@/components/ui";

export function ProposalActions({ id }: { id: number }) {
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" disabled={pending} onClick={() => start(async () => setMessage((await approveProposalAction(id)).message))}>
          {copy.calendar.approve}
        </Button>
        <Button disabled={pending} onClick={() => start(() => dismissProposalAction(id))}>
          {copy.calendar.dismiss}
        </Button>
      </div>
      {message && (
        <p role="status" className="whitespace-pre-line text-small text-text">
          {message}
        </p>
      )}
    </div>
  );
}
