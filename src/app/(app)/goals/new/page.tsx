import { copy } from "@/copy";
import { GoalForm } from "@/components/goals/GoalForms";
import { PageTitle, Panel } from "@/components/ui";
import { createGoalAction } from "../../actions";

export default function NewGoalPage() {
  return (
    <div className="flex flex-col gap-4">
      <PageTitle back={{ href: "/goals", label: copy.nav.goals }}>{copy.goals.newGoal}</PageTitle>
      <Panel>
        <GoalForm action={createGoalAction} submitLabel={copy.goals.create} withMilestone />
      </Panel>
    </div>
  );
}
