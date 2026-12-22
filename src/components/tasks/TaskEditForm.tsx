"use client";

import { useActionState, useTransition } from "react";
import { copy } from "@/copy";
import { Button, Field, Input, Notice, Select } from "@/components/ui";
import { type ActionResult, deleteTaskAction, updateTaskAction } from "@/app/(app)/actions";
import { ShinyButton } from "@/components/ui/shiny-button";

export function TaskEditForm({
  task,
  milestones,
  categories,
}: {
  task: { id: number; title: string; scheduledDate: string; milestoneId: number | null; categoryId: number | null };
  milestones: Array<{ id: number; title: string; goalTitle: string }>;
  categories: Array<{ id: number; name: string }>;
}) {
  const [state, action, pending] = useActionState<ActionResult, FormData>(updateTaskAction.bind(null, task.id), {});
  const [deleting, start] = useTransition();
  return (
    <form action={action} className="flex flex-col gap-4">
      <Field label={copy.tasks.title} htmlFor="title">
        <Input id="title" name="title" defaultValue={task.title} required maxLength={300} />
      </Field>
      <Field label={copy.tasks.categories.category} htmlFor="categoryId">
        <Select id="categoryId" name="categoryId" defaultValue={task.categoryId ? String(task.categoryId) : ""}>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
          <option value="">{copy.tasks.categories.none}</option>
        </Select>
      </Field>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={copy.tasks.date} htmlFor="scheduledDate">
          <Input id="scheduledDate" name="scheduledDate" type="date" defaultValue={task.scheduledDate} required />
        </Field>
        <Field label={copy.goals.linkTo} htmlFor="milestoneId" hint={milestones.length === 0 ? copy.goals.needsMilestone : undefined}>
          <Select id="milestoneId" name="milestoneId" defaultValue={task.milestoneId ? String(task.milestoneId) : ""}>
            <option value="">{copy.goals.noLink}</option>
            {milestones.map((m) => (
              <option key={m.id} value={m.id}>
                {`${m.goalTitle}: ${m.title}`}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      {state.error && <Notice tone="alert">{state.error}</Notice>}
      {state.ok && <Notice>{copy.app.saved}</Notice>}
      <div className="flex flex-wrap justify-between gap-2">
        <ShinyButton type="submit" disabled={pending}>
          {pending ? copy.app.saving : copy.app.save}
        </ShinyButton>
        <Button type="button" variant="danger" disabled={deleting} onClick={() => start(async () => void (await deleteTaskAction(task.id)))}>
          {copy.tasks.delete}
        </Button>
      </div>
    </form>
  );
}
