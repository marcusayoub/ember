import { copy } from "@/copy";
import { RoutineForm } from "@/components/train/RoutineForm";
import { PageTitle } from "@/components/ui";
import { createRoutineAction } from "../../actions";

export default function NewRoutinePage() {
  return (
    <div className="flex flex-col gap-4">
      <PageTitle back={{ href: "/train/routines", label: copy.nav.routines }}>{copy.train.newSaved}</PageTitle>
      <RoutineForm action={createRoutineAction} submitLabel={copy.train.createSaved} />
    </div>
  );
}
