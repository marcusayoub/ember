import Link from "next/link";
import { copy } from "@/copy";
import { JournalComposer } from "@/components/journal/JournalComposer";
import { ShareSwitch } from "@/components/journal/ShareSwitch";
import { Icon, Input, PageTitle, Panel, SectionHeading } from "@/components/ui";
import { formatDate } from "@/domain/dates";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { listJournal } from "@/server/services/journal";

export const dynamic = "force-dynamic";

export default async function JournalPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  const ctx = makeCtx(getDb());
  const entries = listJournal(ctx, q);
  return (
    <div className="flex flex-col gap-4">
      <PageTitle>{copy.journal.title}</PageTitle>
      <p className="whitespace-pre-line border-l-[3px] border-line pl-3 text-small text-muted">{copy.journal.privacy}</p>
      <Panel inner="p-4">
        <JournalComposer />
      </Panel>
      <section aria-labelledby="entries-heading" className="space-y-3">
        <SectionHeading id="entries-heading">{copy.journal.entries}</SectionHeading>
        <form role="search" className="flex gap-2">
          <label htmlFor="journal-q" className="sr-only">
            {copy.journal.search}
          </label>
          <Input id="journal-q" name="q" defaultValue={q ?? ""} placeholder={copy.journal.search} />
          <button type="submit" aria-label={copy.journal.search} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-pill border border-line bg-surface text-text">
            <Icon name="search" size={18} />
          </button>
        </form>
        {entries.length === 0 ? (
          <p className="text-body text-muted">{q ? copy.journal.noResults : copy.journal.noEntries}</p>
        ) : (
          <ul className="space-y-3">
            {entries.map((e) => (
              <Panel as="li" key={e.id} inner="p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="label text-muted">{formatDate(e.date)}</span>
                  <div className="flex items-center gap-1">
                    <ShareSwitch id={e.id} shared={e.sharedWithAgent} />
                    <Link href={`/journal/${e.id}`} aria-label={copy.journal.editEntry(formatDate(e.date))} className="flex h-11 w-11 items-center justify-center text-muted hover:text-text">
                      <Icon name="edit" size={18} />
                    </Link>
                  </div>
                </div>
                <p className="whitespace-pre-wrap break-words text-body text-text">{e.text}</p>
              </Panel>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
