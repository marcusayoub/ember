import { notFound } from "next/navigation";
import { copy } from "@/copy";
import { formatDate } from "@/domain/dates";
import { DeleteMilestone, GoalForm, MilestoneAchieved, MilestoneForm } from "@/components/goals/GoalForms";
import { taskItem } from "@/components/home/views";
import { TaskList } from "@/components/tasks/TaskList";
import { PageTitle, Panel, SectionHeading } from "@/components/ui";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { getGoal } from "@/server/services/goals";
import { RelevantItems } from "@/components/library/RelevantItems";
import { relevantItems } from "@/server/services/library";
import { tasksForMilestone } from "@/server/services/tasks";
import { createMilestoneAction, updateGoalAction } from "../../actions";

export default async function GoalPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = makeCtx(getDb());
  const goal = getGoal(ctx, Number(id));
  if (!goal) notFound();

  return (
    <div className="flex flex-col gap-6">
      <PageTitle back={{ href: "/goals", label: copy.nav.goals }}>{goal.title}</PageTitle>
      <p className="text-muted">
        {[copy.areas[goal.area], goal.targetDate ? copy.goals.due(formatDate(goal.targetDate)) : copy.goals.noDate, copy.goals.progress(goal.progress.achieved, goal.progress.total)].join(", ")}
      </p>
      {goal.why && <p className="prewrap border-l-[3px] border-line pl-3">{goal.why}</p>}

      <section className="flex flex-col gap-3" aria-labelledby="milestones-heading">
        <SectionHeading id="milestones-heading" done={goal.progress.total > 0 && goal.progress.achieved === goal.progress.total}>
          {copy.goals.milestones}
        </SectionHeading>
        {goal.milestones.length === 0 && <p className="text-muted">{copy.goals.needsMilestone}</p>}
        {goal.milestones.map((m) => {
          const tasks = tasksForMilestone(ctx, m.id).map(taskItem);
          return (
            <Panel key={m.id} as="article" inner="flex flex-col gap-2">
              <div className="flex items-start gap-2">
                <MilestoneAchieved milestoneId={m.id} goalId={goal.id} achieved={Boolean(m.achievedAt)} title={m.title} />
                <div className="flex min-w-0 flex-1 flex-col">
                  <h3 className="heading text-heading font-bold">{m.title}</h3>
                  <p className="text-small text-muted">
                    {[m.measure || null, m.targetDate ? copy.goals.due(formatDate(m.targetDate)) : copy.goals.noDate, copy.goals.milestoneProgress(m.progress.done, m.progress.total)]
                      .filter(Boolean)
                      .join(", ")}
                  </p>
                </div>
                <DeleteMilestone milestoneId={m.id} goalId={goal.id} />
              </div>
              <TaskList tasks={tasks} milestoneId={m.id} addDate={ctx.today} />
            </Panel>
          );
        })}
        <Panel>
          <MilestoneForm action={createMilestoneAction.bind(null, goal.id)} />
        </Panel>
      </section>

      <details className="group">
        <summary className="label flex min-h-11 cursor-pointer list-none items-center text-muted hover:text-text [&::-webkit-details-marker]:hidden">{copy.app.edit}</summary>
        <Panel className="mt-2">
          <GoalForm
            action={updateGoalAction.bind(null, goal.id)}
            submitLabel={copy.app.save}
            initial={{ title: goal.title, area: goal.area, why: goal.why, targetDate: goal.targetDate, status: goal.status }}
          />
        </Panel>
      </details>
      <RelevantItems hits={relevantItems(ctx, [goal.title, goal.why ?? ""])} />
    </div>
  );
}
