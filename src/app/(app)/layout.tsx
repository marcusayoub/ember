import { copy } from "@/copy";
import { BottomNav } from "@/components/shell/BottomNav";
import { Header } from "@/components/shell/Header";
import { VoiceDock } from "@/components/agent/VoiceDock";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { env } from "@/server/env";
import { requireSession } from "@/server/session";
import { ensureStartup } from "@/server/startup";
import { openCheckins } from "@/agent/checkins";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await requireSession();
  ensureStartup();
  const ctx = makeCtx(getDb());
  // The latest ready check in that is not done yet; night replaces morning.
  const open = openCheckins(ctx);
  const checkin = open.find((c) => c.kind === "night")?.kind ?? open[0]?.kind;
  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:bg-neon focus:px-3 focus:py-2 focus:text-bg">
        {copy.app.skipToContent}
      </a>
      <Header today={ctx.today} demo={env().demoMode} checkin={checkin} />
      <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-4 pt-3 pb-44">
        {children}
      </main>
      <div className="fixed inset-x-0 bottom-0 z-30 pb-[env(safe-area-inset-bottom)]">
        <VoiceDock />
        <BottomNav />
      </div>
    </div>
  );
}
