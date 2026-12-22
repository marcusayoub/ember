import { copy } from "@/copy";
import { HabitForm } from "@/components/habits/HabitForm";
import { PageTitle, Panel } from "@/components/ui";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { listGroups } from "@/server/services/habitGroups";
import { createHabitAction } from "../../actions";

export default function NewHabitPage() {
  const groups = listGroups(makeCtx(getDb()));
  return (
    <div className="flex flex-col gap-4">
      <PageTitle back={{ href: "/habits", label: copy.nav.habits }}>{copy.home.addHabit}</PageTitle>
      <Panel>
        <HabitForm action={createHabitAction} submitLabel={copy.habits.create} groups={groups} />
      </Panel>
    </div>
  );
}
