import { notFound } from "next/navigation";
import { copy } from "@/copy";
import { addDays } from "@/domain/dates";
import { PastDays, PauseArchive } from "@/components/habits/HabitControls";
import { HabitForm } from "@/components/habits/HabitForm";
import { PageTitle, Panel, SectionHeading } from "@/components/ui";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { listGroups } from "@/server/services/habitGroups";
import { EDIT_WINDOW_DAYS, getHabit } from "@/server/services/habits";
import { updateHabitAction } from "../../actions";

export default async function HabitPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = makeCtx(getDb());
  const h = getHabit(ctx, Number(id));
  if (!h) notFound();
  const target = h.version.kind === "measured" ? (h.version.target ?? 1) : 1;
  const days = Array.from({ length: EDIT_WINDOW_DAYS }, (_, i) => addDays(ctx.today, -(EDIT_WINDOW_DAYS - 1) + i))
    .filter((d) => d >= (h.versions[0]?.effectiveFrom ?? ctx.today))
    .map((date) => {
      const amount = h.logs.filter((l) => l.date === date).reduce((a, l) => a + l.amount, 0);
      return { date, amount, complete: amount >= target };
    });
  const action = updateHabitAction.bind(null, h.id);

  return (
    <div className="flex flex-col gap-6">
      <PageTitle back={{ href: "/habits", label: copy.nav.habits }}>{h.name}</PageTitle>
      <dl className="grid grid-cols-2 gap-px bg-line">
        <div className="bg-bg p-3">
          <dt className="label text-muted">{copy.habits.current}</dt>
          <dd className="heading text-display font-extrabold">{h.streak.current}</dd>
        </div>
        <div className="bg-bg p-3">
          <dt className="label text-muted">{copy.habits.best}</dt>
          <dd className="heading text-display font-extrabold">{h.streak.best}</dd>
        </div>
      </dl>

      <section className="flex flex-col gap-2">
        <SectionHeading>{copy.habits.editPast}</SectionHeading>
        <p className="text-small text-muted">{copy.habits.pastNote}</p>
        <PastDays habitId={h.id} days={days} kind={h.version.kind} unit={h.version.unit} />
      </section>

      <Panel>
        <HabitForm
          action={action}
          submitLabel={copy.habits.saveChanges}
          showVersionNote
          groups={listGroups(ctx)}
          initial={{
            name: h.name,
            groupId: h.groupId,
            note: h.note,
            kind: h.version.kind,
            target: h.version.target,
            unit: h.version.unit,
            frequency: h.version.frequency,
            timesPerWeek: h.version.timesPerWeek,
          }}
        />
      </Panel>
      <PauseArchive habitId={h.id} paused={h.streak.today.paused} archived={h.status === "archived"} />
    </div>
  );
}
