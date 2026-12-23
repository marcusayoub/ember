import { EmberScreen } from "@/components/ember/EmberScreen";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { emberViewFor } from "@/server/services/habits";

/** Ember full size at today's heat. Opened from the round button; nothing here saves. */
export default function EmberPage() {
  return <EmberScreen view={emberViewFor(makeCtx(getDb()))} />;
}
