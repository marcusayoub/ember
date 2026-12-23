import { copy } from "@/copy";
import { MemoryList } from "@/components/memories/MemoryList";
import { PageTitle } from "@/components/ui";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { listMemories } from "@/server/services/memories";

export const dynamic = "force-dynamic";

export default function MemoriesPage() {
  const memories = listMemories(makeCtx(getDb())).map((m) => ({ id: m.id, text: m.text, topic: m.topic, source: m.source }));
  return (
    <div className="flex flex-col gap-4">
      <PageTitle back={{ href: "/more", label: copy.nav.more }}>{copy.memories.title}</PageTitle>
      <p className="prewrap text-small text-muted">{copy.memories.intro}</p>
      <MemoryList memories={memories} />
    </div>
  );
}
