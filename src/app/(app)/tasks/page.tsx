import { copy } from "@/copy";
import { taskItem } from "@/components/home/views";
import { TaskList } from "@/components/tasks/TaskList";
import { PageTitle } from "@/components/ui";
import { addDays, formatDate } from "@/domain/dates";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { upcomingTasks } from "@/server/services/tasks";

export const dynamic = "force-dynamic";

export default function UpcomingTasksPage() {
  const ctx = makeCtx(getDb());
  const tasks = upcomingTasks(ctx);
  const dates = [...new Set(tasks.map((t) => t.scheduledDate))];
  const tomorrow = addDays(ctx.today, 1);
  return (
    <div className="flex flex-col gap-4">
      <PageTitle>{copy.tasks.upcoming}</PageTitle>
      <p className="prewrap text-small text-muted">{copy.tasks.upcomingIntro}</p>
      <TaskList
        tasks={tasks.map((t) => ({ ...taskItem(t), group: t.scheduledDate }))}
        groups={dates.map((d) => ({
          key: d,
          heading: d === tomorrow ? `${copy.tasks.tomorrow}, ${formatDate(d)}` : formatDate(d),
        }))}
        emptyText={copy.tasks.noUpcoming}
        showAdd={false}
      />
    </div>
  );
}
