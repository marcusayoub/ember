import Link from "next/link";
import { copy, formatWeekdays } from "@/copy";
import { PageTitle } from "@/components/ui";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { listRoutines } from "@/server/services/routines";
import { ShinyButton } from "@/components/ui/shiny-button";

export const dynamic = "force-dynamic";

export default function RoutinesPage() {
  const routines = listRoutines(makeCtx(getDb()));
  return (
    <div className="flex flex-col gap-4">
      <PageTitle back={{ href: "/train", label: copy.nav.train }}
        action={
          <ShinyButton size="header" href="/train/routines/new">
            {copy.train.newSaved}
          </ShinyButton>
        }
      >
        {copy.train.savedWorkouts}
      </PageTitle>
      <p className="prewrap text-small text-muted">{copy.train.savedIntro}</p>
      {routines.length === 0 ? (
        <p className="prewrap text-body text-muted">{copy.train.noSaved}</p>
      ) : (
        <ul>
          {routines.map((r) => (
            <li key={r.id} className="border-b border-line">
              <Link href={`/train/routines/${r.id}`} className="block py-3 hover:bg-surface">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 text-body text-text">{r.name}</span>
                  <span className="shrink-0 text-small text-muted">{formatWeekdays(r.days)}</span>
                </span>
                {r.details.trim() && <span className="prewrap mt-1 block text-small text-muted">{r.details.trim()}</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
