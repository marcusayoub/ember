import Link from "next/link";
import { copy } from "@/copy";
import { LibraryForm } from "@/components/library/LibraryForm";
import { cx, PageTitle } from "@/components/ui";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { LIBRARY_TYPES, LIFE_AREAS } from "@/server/db/schema";
import { listGoals } from "@/server/services/goals";

export const dynamic = "force-dynamic";

export default async function NewLibraryItemPage({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  const sp = await searchParams;
  const type = (LIBRARY_TYPES as readonly string[]).includes(sp.type ?? "") ? (sp.type as (typeof LIBRARY_TYPES)[number]) : "note";
  const goals = listGoals(makeCtx(getDb()), { status: "active" }).map((g) => ({ id: g.id, title: g.title }));
  return (
    <div className="flex flex-col gap-4">
      <PageTitle back={{ href: "/library", label: copy.nav.library }}>{copy.library.add}</PageTitle>
      <nav aria-label={copy.library.typeLabel} className="flex border-b border-line">
        {LIBRARY_TYPES.map((t) => (
          <Link key={t} href={`/library/new?type=${t}`} aria-current={t === type ? "page" : undefined} className={cx("label relative flex h-11 items-center px-3", t === type ? "text-text" : "text-muted hover:text-text")}>
            {copy.library[t]}
            <span aria-hidden="true" className={cx("absolute inset-x-2 bottom-0 h-[3px]", t === type ? "bg-text" : "bg-transparent")} />
          </Link>
        ))}
      </nav>
      <LibraryForm key={type} type={type} areas={LIFE_AREAS} goals={goals} />
    </div>
  );
}
