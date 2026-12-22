import { notFound } from "next/navigation";
import { copy } from "@/copy";
import { JournalEditor } from "@/components/journal/JournalEditor";
import { PageTitle } from "@/components/ui";
import { formatDate } from "@/domain/dates";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { getJournalEntry } from "@/server/services/journal";

export const dynamic = "force-dynamic";

export default async function JournalEntryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const entry = getJournalEntry(makeCtx(getDb()), Number(id));
  if (!entry) notFound();
  return (
    <div>
      <PageTitle back={{ href: "/journal", label: copy.nav.journal }}>{formatDate(entry.date)}</PageTitle>
      {entry.updatedAt && <p className="mb-3 text-small text-muted">{copy.journal.edited(formatDate(entry.updatedAt.slice(0, 10)))}</p>}
      <JournalEditor id={entry.id} text={entry.text} />
    </div>
  );
}
