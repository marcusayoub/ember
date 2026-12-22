"use client";

import { useState, useTransition } from "react";
import { copy } from "@/copy";
import { avoidDeleteAction, avoidRescheduleAction, avoidTomorrowAction, completeCheckinAction } from "@/app/(app)/checkin/actions";
import { Button, Input, Notice } from "@/components/ui";
import { ShinyButton } from "@/components/ui/shiny-button";

export function AvoidanceChoices({ taskId, defaultDate }: { taskId: number; defaultDate: string }) {
  const [time, setTime] = useState("09:00");
  const [date, setDate] = useState(defaultDate);
  const [pending, start] = useTransition();
  const [error, setError] = useState(false);
  const act = (fn: () => Promise<{ error?: boolean }>) =>
    start(async () => {
      const r = await fn();
      setError(Boolean(r.error));
    });
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1">
          <span className="label text-muted">{copy.checkin.tomorrowAt}</span>
          <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="w-32" aria-label={copy.checkin.tomorrowAt} />
        </label>
        <Button disabled={pending} onClick={() => act(() => avoidTomorrowAction(taskId, time))}>
          {copy.checkin.tomorrowAt}
        </Button>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1">
          <span className="label text-muted">{copy.checkin.rescheduleTo}</span>
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-44" aria-label={copy.checkin.rescheduleTo} />
        </label>
        <Button disabled={pending} onClick={() => act(() => avoidRescheduleAction(taskId, date))}>
          {copy.checkin.rescheduleTo}
        </Button>
      </div>
      <Button variant="danger" disabled={pending} onClick={() => act(() => avoidDeleteAction(taskId))}>
        {copy.checkin.deleteTask}
      </Button>
      {error && <Notice tone="alert">{copy.app.saveFailed}</Notice>}
    </div>
  );
}

export function CompleteCheckin({ id }: { id: number }) {
  const [pending, start] = useTransition();
  return (
    <div>
      <ShinyButton disabled={pending} onClick={() => start(async () => void (await completeCheckinAction(id)))}>
        {copy.checkin.done}
      </ShinyButton>
    </div>
  );
}
