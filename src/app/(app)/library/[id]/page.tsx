import { notFound } from "next/navigation";
import { copy } from "@/copy";
import { DeleteItem } from "@/components/library/DeleteItem";
import { LibraryForm } from "@/components/library/LibraryForm";
import { Icon, LinkButton, Notice, PageTitle, Panel, Tag } from "@/components/ui";
import { formatDate } from "@/domain/dates";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { LIFE_AREAS } from "@/server/db/schema";
import { listGoals } from "@/server/services/goals";
import { getLibraryItem } from "@/server/services/library";

export const dynamic = "force-dynamic";

export default async function LibraryItemPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ edit?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const ctx = makeCtx(getDb());
  const item = getLibraryItem(ctx, Number(id));
  if (!item) notFound();
  const goals = listGoals(ctx, { status: "active" }).map((g) => ({ id: g.id, title: g.title }));
  const editing = sp.edit === "1";
  return (
    <div className="flex flex-col gap-4">
      <PageTitle back={{ href: "/library", label: copy.nav.library }} action={<Tag>{copy.library[item.type]}</Tag>}>
        <span className="block break-words normal-case">{item.title}</span>
      </PageTitle>
      {item.status === "unreadable" && <Notice tone="alert">{copy.library.statusUnreadable(copy.library.reasons[item.statusDetail ?? "network"] ?? copy.library.reasons.network!)}</Notice>}
      {item.status === "no_text" && <Notice tone="alert">{copy.library.noTextLayer}</Notice>}
      {editing ? (
        <LibraryForm type={item.type} itemId={item.id} values={item} areas={LIFE_AREAS} goals={goals} />
      ) : (
        <>
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-small">
            {item.author && (
              <>
                <dt className="text-muted">{copy.library.author}</dt>
                <dd className="text-text">{item.author}</dd>
              </>
            )}
            {item.source && (
              <>
                <dt className="text-muted">{item.type === "highlight" ? copy.library.book : item.type === "pdf" ? copy.library.course : copy.library.site}</dt>
                <dd className="text-text">{item.source}</dd>
              </>
            )}
            {item.url && (
              <>
                <dt className="text-muted">{copy.library.url}</dt>
                <dd className="break-all">
                  <a href={item.url} target="_blank" rel="noopener noreferrer nofollow" className="text-text underline decoration-accent underline-offset-4">
                    {item.url}
                  </a>
                </dd>
              </>
            )}
            {item.tags.length > 0 && (
              <>
                <dt className="text-muted">{copy.library.tagsLabel}</dt>
                <dd className="text-text">{item.tags.join(", ")}</dd>
              </>
            )}
            {item.area && (
              <>
                <dt className="text-muted">{copy.library.area}</dt>
                <dd className="text-text">{copy.areas[item.area]}</dd>
              </>
            )}
            {item.goal && (
              <>
                <dt className="text-muted">{copy.library.goal}</dt>
                <dd className="text-text">{item.goal.title}</dd>
              </>
            )}
            <dt className="text-muted">{copy.library.saved}</dt>
            <dd className="text-text">{formatDate(item.createdAt.slice(0, 10))}</dd>
          </dl>
          {item.comment && (
            <p className="whitespace-pre-wrap border-l-[3px] border-line pl-3 text-body text-muted">{item.comment}</p>
          )}
          {item.body && (
            <Panel inner="p-4">
              <p className={item.type === "highlight" ? "whitespace-pre-wrap text-heading text-text" : "whitespace-pre-wrap break-words text-body text-text"}>{item.body}</p>
            </Panel>
          )}
          {item.pages.length > 0 && (
            <div className="space-y-3">
              {item.pages.map((p) => (
                <section key={p.id} id={`page=${p.pageNumber}`} className="scroll-mt-4 target:outline target:outline-1 target:outline-text">
                  <Panel inner="p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="label text-muted">{copy.library.page(p.pageNumber)}</h2>
                      {item.filePath && (
                        <a href={`/api/library/${item.id}/file#page=${p.pageNumber}`} target="_blank" rel="noopener" className="label flex h-11 items-center text-muted hover:text-text">
                          {copy.library.openSource}
                        </a>
                      )}
                    </div>
                    <p className="whitespace-pre-wrap break-words text-body text-text">{p.text}</p>
                  </Panel>
                </section>
              ))}
            </div>
          )}
          {item.type === "pdf" && item.filePath && item.pages.length === 0 && (
            <LinkButton href={`/api/library/${item.id}/file`}>{copy.library.openSource}</LinkButton>
          )}
          <div className="flex flex-wrap gap-2">
            <LinkButton href={`/library/${item.id}?edit=1`}>
              <Icon name="edit" size={16} />
              {copy.library.edit}
            </LinkButton>
            <DeleteItem id={item.id} />
          </div>
        </>
      )}
    </div>
  );
}
