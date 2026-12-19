import { notFound } from "next/navigation";
import { copy } from "@/copy";
import { formatDate } from "@/domain/dates";
import { TaskEditForm } from "@/components/tasks/TaskEditForm";
import { PageTitle, Panel, Tag } from "@/components/ui";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { linkableMilestones } from "@/server/services/goals";
import { getTask } from "@/server/services/tasks";
import { RelevantItems } from "@/components/library/RelevantItems";
import { relevantItems } from "@/server/services/library";
import { tasksForDate } from "@/server/services/tasks";

export default async function TaskPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = makeCtx(getDb());
  const task = getTask(ctx, Number(id));
  if (!task || task.deletedAt) notFound();
  const milestones = linkableMilestones(ctx);

  return (
    <div className="flex flex-col gap-4">
      <PageTitle>{task.title}</PageTitle>
      <div className="flex flex-wrap items-center gap-2 text-small text-muted">
        <span>{formatDate(task.scheduledDate)}</span>
        {task.rolloverCount > 0 && <Tag tone={task.rolloverCount >= 3 ? "alert" : "muted"}>{copy.tasks.rolledLong(task.rolloverCount)}</Tag>}
      </div>
      <Panel>
        <TaskEditForm
          task={{ id: task.id, title: task.title, scheduledDate: task.scheduledDate, milestoneId: task.milestoneId }}
          milestones={milestones}
        />
      </Panel>
      <RelevantItems hits={relevantItems(ctx, [task.title, tasksForDate(ctx, task.scheduledDate).find((t) => t.id === task.id)?.goalTitle ?? ""])} />
    </div>
  );
}
