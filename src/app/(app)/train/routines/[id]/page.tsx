import { notFound } from "next/navigation";
import { copy } from "@/copy";
import { RoutineForm } from "@/components/train/RoutineForm";
import { Button, PageTitle } from "@/components/ui";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { getRoutine } from "@/server/services/routines";
import { deleteRoutineAction, updateRoutineAction } from "../../actions";

export const dynamic = "force-dynamic";

export default async function EditRoutinePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const routine = getRoutine(makeCtx(getDb()), Number(id));
  if (!routine) notFound();
  return (
    <div className="flex flex-col gap-4">
      <PageTitle back={{ href: "/train/routines", label: copy.nav.routines }}>{routine.name}</PageTitle>
      <RoutineForm action={updateRoutineAction.bind(null, routine.id)} initial={{ name: routine.name, details: routine.details, days: routine.days }} submitLabel={copy.app.save} />
      <form action={deleteRoutineAction.bind(null, routine.id)} className="space-y-2 border-t border-line pt-4">
        <p className="text-small text-muted">{copy.train.deleteSavedNote}</p>
        <Button type="submit" variant="danger">
          {copy.train.deleteSaved}
        </Button>
      </form>
    </div>
  );
}
