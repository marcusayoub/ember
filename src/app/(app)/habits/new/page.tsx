import { copy } from "@/copy";
import { HabitForm } from "@/components/habits/HabitForm";
import { PageTitle, Panel } from "@/components/ui";
import { createHabitAction } from "../../actions";

export default function NewHabitPage() {
  return (
    <div className="flex flex-col gap-4">
      <PageTitle>{copy.home.addHabit}</PageTitle>
      <Panel>
        <HabitForm action={createHabitAction} submitLabel={copy.habits.create} />
      </Panel>
    </div>
  );
}
