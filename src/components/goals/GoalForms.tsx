"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { copy } from "@/copy";
import { Button, Field, Input, Notice, Select, Textarea } from "@/components/ui";
import { TickButton } from "@/components/ui/TickButton";
import { type ActionResult, deleteMilestoneAction, setMilestoneAchievedAction } from "@/app/(app)/actions";
import { ShinyButton } from "@/components/ui/shiny-button";

const AREAS = ["Physical", "Spiritual", "Academic", "Entrepreneurship"] as const;

type FormAction = (prev: ActionResult, form: FormData) => Promise<ActionResult>;

export function GoalForm({
  action,
  initial,
  submitLabel,
  withMilestone,
}: {
  action: FormAction;
  initial?: { title: string; area: string; why: string; targetDate: string | null; status: string };
  submitLabel: string;
  withMilestone?: boolean;
}) {
  const [state, formAction, pending] = useActionState<ActionResult, FormData>(action, {});
  return (
    <form action={formAction} className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={copy.goals.goalTitle} htmlFor="title">
          <Input id="title" name="title" required maxLength={200} defaultValue={initial?.title} />
        </Field>
        <Field label={copy.goals.area} htmlFor="area">
          <Select id="area" name="area" defaultValue={initial?.area ?? "Entrepreneurship"}>
            {AREAS.map((a) => (
              <option key={a} value={a}>
                {copy.areas[a]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={copy.goals.targetDate} htmlFor="targetDate">
          <Input id="targetDate" name="targetDate" type="date" defaultValue={initial?.targetDate ?? ""} />
        </Field>
        {initial && (
          <Field label={copy.goals.status} htmlFor="status">
            <Select id="status" name="status" defaultValue={initial.status}>
              <option value="active">{copy.goals.active}</option>
              <option value="achieved">{copy.goals.achieved}</option>
              <option value="dropped">{copy.goals.dropped}</option>
            </Select>
          </Field>
        )}
      </div>
      <Field label={copy.goals.why} htmlFor="why">
        <Textarea id="why" name="why" maxLength={2000} defaultValue={initial?.why} className="min-h-20" />
      </Field>
      {withMilestone && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label={copy.goals.newMilestone} htmlFor="milestone" hint={copy.goals.needsMilestone}>
            <Input id="milestone" name="milestone" maxLength={200} />
          </Field>
          <Field label={copy.goals.targetDate} htmlFor="milestoneDate">
            <Input id="milestoneDate" name="milestoneDate" type="date" />
          </Field>
        </div>
      )}
      {state.error && <Notice tone="alert">{state.error}</Notice>}
      {state.ok && <Notice>{copy.app.saved}</Notice>}
      <div>
        <ShinyButton type="submit" disabled={pending}>
          {pending ? copy.app.saving : submitLabel}
        </ShinyButton>
      </div>
    </form>
  );
}

export function MilestoneForm({ action }: { action: FormAction }) {
  const [state, formAction, pending] = useActionState<ActionResult, FormData>(action, {});
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) ref.current?.reset();
  }, [state]);
  return (
    <form ref={ref} action={formAction} className="grid grid-cols-1 gap-3 sm:grid-cols-[2fr_2fr_1fr_auto] sm:items-end">
      <Field label={copy.goals.milestoneTitle} htmlFor="m-title">
        <Input id="m-title" name="title" required maxLength={200} />
      </Field>
      <Field label={copy.goals.measure} htmlFor="m-measure">
        <Input id="m-measure" name="measure" maxLength={500} />
      </Field>
      <Field label={copy.goals.targetDate} htmlFor="m-date">
        <Input id="m-date" name="targetDate" type="date" />
      </Field>
      <Button type="submit" disabled={pending}>
        {copy.goals.addMilestone}
      </Button>
      {state.error && <Notice tone="alert">{state.error}</Notice>}
    </form>
  );
}

export function MilestoneAchieved({ milestoneId, goalId, achieved, title }: { milestoneId: number; goalId: number; achieved: boolean; title: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <TickButton
        done={achieved}
        disabled={pending}
        label={`${achieved ? copy.goals.unmarkAchieved : copy.goals.markAchieved} ${title}`}
        onClick={() =>
          start(async () => {
            const r = await setMilestoneAchievedAction(milestoneId, goalId, !achieved);
            setError(r.error ?? null);
          })
        }
      />
      {error && <Notice tone="alert">{error}</Notice>}
    </>
  );
}

export function DeleteMilestone({ milestoneId, goalId }: { milestoneId: number; goalId: number }) {
  const [pending, start] = useTransition();
  return (
    <Button variant="ghost" disabled={pending} onClick={() => start(async () => void (await deleteMilestoneAction(milestoneId, goalId)))}>
      {copy.app.remove}
    </Button>
  );
}
