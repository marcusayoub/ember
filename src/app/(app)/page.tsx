import Link from "next/link";
import { copy } from "@/copy";
import { HabitList } from "@/components/habits/HabitList";
import { habitItem, taskItem } from "@/components/home/views";
import { TaskList } from "@/components/tasks/TaskList";
import { SectionHeading } from "@/components/ui";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { getHome } from "@/server/services/home";
import { pendingProposals } from "@/server/services/proposals";
import { upcomingTasks } from "@/server/services/tasks";
import { DailyItem } from "@/components/library/DailyItem";
import { dailyItem } from "@/server/services/library";

export default function HomePage() {
  const ctx = makeCtx(getDb());
  const home = getHome(ctx);
  const habits = home.habits.map(habitItem);
  const tasks = home.tasks.map(taskItem);
  const habitsDone = habits.length > 0 && habits.every((h) => h.complete);
  const tasksDone = tasks.length > 0 && tasks.every((t) => t.done);
  const daily = dailyItem(ctx);
  const pending = pendingProposals(ctx).filter((p) => new Date(p.endAt) > ctx.now).length;
  const upcoming = upcomingTasks(ctx).length;

  return (
    <div className="flex flex-col gap-3">
      <h1 className="sr-only">{copy.home.title}</h1>
      <p className="clip-fade flex h-8 items-center gap-4 text-small">
        <span className={home.alignment ? "text-text" : "text-muted"}>{home.alignment ? copy.home.linked(home.alignment.percent) : copy.home.linkedNone}</span>
        <span aria-hidden="true" className="h-4 w-px shrink-0 bg-line" />
        <span className="text-muted">{home.next ? copy.home.nextMilestone(home.next.title, home.next.daysRemaining) : copy.home.noMilestone}</span>
      </p>

      <div className="grid gap-4 lg:grid-cols-2">
        <section aria-labelledby="habits-heading">
          <SectionHeading
            id="habits-heading"
            done={habitsDone}
            action={
              <Link href="/habits" className="label flex h-11 items-center text-muted hover:text-text">
                {copy.habits.manage}
              </Link>
            }
          >
            {copy.home.habits}
          </SectionHeading>
          <HabitList habits={habits} />
        </section>

        <section aria-labelledby="tasks-heading">
          <SectionHeading
            id="tasks-heading"
            done={tasksDone}
            action={
              <Link href="/tasks" className="label flex h-11 items-center text-muted hover:text-text">
                {copy.tasks.upcomingLink(upcoming)}
              </Link>
            }
          >
            {copy.home.tasks}
          </SectionHeading>
          <TaskList tasks={tasks} />
        </section>
      </div>

      {daily && <DailyItem item={daily} />}

      <Link href="/calendar" className="flex h-11 items-center justify-between border-b border-line text-small hover:text-text">
        <span className={pending ? "text-text" : "text-muted"}>{pending ? copy.home.pendingBlocks(pending) : copy.calendar.title}</span>
        <span className="label text-muted">{copy.calendar.open}</span>
      </Link>
    </div>
  );
}
