import { cookies } from "next/headers";
import { copy } from "@/copy";
import { parseUndoOffer, UNDO_COOKIE } from "@/domain/undoOffer";
import { BottomNav } from "@/components/shell/BottomNav";
import { Header } from "@/components/shell/Header";
import { EmberChat } from "@/components/agent/EmberChat";
import { ToastProvider } from "@/components/ui/Toast";
import { UndoOffer } from "@/components/ui/UndoOffer";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { env } from "@/server/env";
import { requireSession } from "@/server/session";
import { ensureStartup } from "@/server/startup";
import { openCheckins } from "@/agent/checkins";
import { emberStatusFor } from "@/server/services/habits";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await requireSession();
  ensureStartup();
  const ctx = makeCtx(getDb());
  // The latest ready check in that is not done yet; night replaces morning.
  const open = openCheckins(ctx);
  const checkin = open.find((c) => c.kind === "night")?.kind ?? open[0]?.kind;
  // Set by the last change on this device, so its toast can offer Undo.
  // Ember's heat from the last 7 days of habits, today's count and the fire. Ticking a habit refreshes the layout,
  // so it stays current and Ember can react.
  const ember = emberStatusFor(ctx);
  const offer = parseUndoOffer((await cookies()).get(UNDO_COOKIE)?.value);
  return (
    <ToastProvider>
      <UndoOffer offer={offer} />
      <div className="flex min-h-dvh flex-col">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:bg-accent focus:px-3 focus:py-2 focus:text-bg">
          {copy.app.skipToContent}
        </a>
        <Header today={ctx.today} demo={env().demoMode} checkin={checkin} />
        <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-4 pt-3 pb-[calc(13.5rem+env(safe-area-inset-bottom))]">
          {children}
        </main>
        <div className="fixed inset-x-0 bottom-0 z-30">
          <div className="pointer-events-none mx-auto flex max-w-5xl justify-end px-4 pb-3">
            <EmberChat status={ember} />
          </div>
          <BottomNav />
        </div>
      </div>
    </ToastProvider>
  );
}
