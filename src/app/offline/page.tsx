import { copy } from "@/copy";
import { Panel } from "@/components/ui";

export const dynamic = "force-static";

export default function OfflinePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 p-6">
      <h1 className="heading text-display font-extrabold">{copy.app.name}</h1>
      <Panel>
        <p className="prewrap">{copy.app.offline}</p>
      </Panel>
    </main>
  );
}
