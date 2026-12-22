import Link from "next/link";
import { copy } from "@/copy";
import { AskBox } from "@/components/library/AskBox";
import { DailyItem } from "@/components/library/DailyItem";
import { Excerpt } from "@/components/library/Excerpt";
import { cx, Icon, Input, PageTitle, SectionHeading, Tag } from "@/components/ui";
import { formatDate } from "@/domain/dates";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { LIBRARY_TYPES } from "@/server/db/schema";
import { dailyItem, listLibraryItems, searchLibrary } from "@/server/services/library";
import { ShinyButton } from "@/components/ui/shiny-button";

export const dynamic = "force-dynamic";

const typeLabel = (t: string) => copy.library[t as "note" | "link" | "highlight" | "pdf"];

export default async function LibraryPage({ searchParams }: { searchParams: Promise<{ q?: string; type?: string }> }) {
  const sp = await searchParams;
  const ctx = makeCtx(getDb());
  const type = (LIBRARY_TYPES as readonly string[]).includes(sp.type ?? "") ? (sp.type as (typeof LIBRARY_TYPES)[number]) : undefined;
  const q = sp.q?.trim() ?? "";
  const hits = q ? searchLibrary(ctx, q, { type }) : [];
  const items = q ? [] : listLibraryItems(ctx, { type, limit: 50 });
  const daily = q ? null : dailyItem(ctx);
  return (
    <div className="flex flex-col gap-4">
      <PageTitle back={{ href: "/more", label: copy.nav.more }}
        action={
          <ShinyButton size="header" href="/library/new" icon={<Icon name="plus" size={16} />}>
            {copy.library.add}
          </ShinyButton>
        }
      >
        {copy.library.title}
      </PageTitle>
      {daily && <DailyItem item={daily} />}
      <section aria-labelledby="ask-heading" className="space-y-2">
        <SectionHeading id="ask-heading">{copy.library.ask}</SectionHeading>
        <AskBox />
      </section>
      <section aria-labelledby="search-heading" className="space-y-3">
        <SectionHeading id="search-heading">{copy.library.search}</SectionHeading>
        <form role="search" className="flex gap-2">
          <label htmlFor="lib-q" className="sr-only">
            {copy.library.search}
          </label>
          <Input id="lib-q" name="q" defaultValue={q} placeholder={copy.library.search} />
          {type && <input type="hidden" name="type" value={type} />}
          <button type="submit" aria-label={copy.library.searchButton} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-pill border border-line bg-surface text-text">
            <Icon name="search" size={18} />
          </button>
        </form>
        <nav aria-label={copy.library.typeLabel} className="flex flex-wrap gap-1">
          {[undefined, ...LIBRARY_TYPES].map((t) => {
            const params = new URLSearchParams();
            if (q) params.set("q", q);
            if (t) params.set("type", t);
            return (
              <Link
                key={t ?? "all"}
                href={`/library${params.size ? `?${params}` : ""}`}
                aria-current={type === t ? "true" : undefined}
                className={cx("label flex h-11 items-center rounded-pill border px-4", type === t ? "border-text bg-text text-bg" : "border-line text-muted hover:text-text")}
              >
                {t ? typeLabel(t) : copy.library.allTypes}
              </Link>
            );
          })}
        </nav>
        {q ? (
          hits.length === 0 ? (
            <p className="text-body text-muted">{copy.library.noResults}</p>
          ) : (
            <ul>
              <li className="label pb-2 text-muted">{copy.library.results(hits.length)}</li>
              {hits.map((h) => (
                <li key={`${h.id}:${h.pageNumber ?? 0}`} className="border-b border-line">
                  <Link href={h.pageNumber ? `/library/${h.id}#page=${h.pageNumber}` : `/library/${h.id}`} className="block py-3 hover:bg-surface">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="clip-fade text-body text-text">{h.title}</span>
                      <span className="shrink-0 text-small text-muted">{h.pageNumber ? copy.library.page(h.pageNumber) : typeLabel(h.type)}</span>
                    </div>
                    <Excerpt text={h.excerpt} />
                  </Link>
                </li>
              ))}
            </ul>
          )
        ) : items.length === 0 ? (
          <p className="text-body text-muted">{copy.library.empty}</p>
        ) : (
          <ul>
            {items.map((it) => (
              <li key={it.id} className="border-b border-line">
                <Link href={`/library/${it.id}`} className="flex items-center justify-between gap-3 py-3 hover:bg-surface">
                  <div className="min-w-0">
                    <p className="clip-fade text-body text-text">{it.title}</p>
                    <p className="text-small text-muted">{copy.library.savedOn(formatDate(it.createdAt.slice(0, 10)))}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {it.status !== "ok" && <Tag tone="alert">{it.status === "no_text" ? copy.library.noText : copy.library.unreadableShort}</Tag>}
                    <Tag>{typeLabel(it.type)}</Tag>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
