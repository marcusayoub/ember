import { notFound } from "next/navigation";
import { copy } from "@/copy";
import { FormatChoice } from "@/components/formats/FormatChoice";
import { FormatTutorial } from "@/components/formats/FormatTutorial";
import { ExtraToggle } from "@/components/formats/Extras";
import { buildScenes, isTutorialKey, tutorialCategories } from "@/components/formats/scenes";
import { PageTitle } from "@/components/ui";
import { isListFormat, tryDay } from "@/domain/listFormats";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { formatState } from "@/server/services/listFormats";
import { listCategories } from "@/server/services/taskCategories";

export const dynamic = "force-dynamic";

/** Formats whose view on the Tasks page is built; the others can be watched but not chosen yet. */
const READY = new Set<string>(["simple", "outcome", "big3", "o135", "six", "blocks", "boxes"]);

export default async function FormatTutorialPage({ params }: { params: Promise<{ format: string }> }) {
  const { format } = await params;
  if (!isTutorialKey(format)) notFound();
  const ctx = makeCtx(getDb());
  const state = formatState(ctx);
  const scenes = buildScenes(format, { categories: format === "simple" ? tutorialCategories(listCategories(ctx).map((c) => c.name)) : undefined });
  const t = state.activeTry;
  return (
    <div className="flex flex-col gap-4">
      <PageTitle back={{ href: "/tasks/formats", label: copy.formats.back }}>{copy.formats.names[format]}</PageTitle>
      <p className="-mt-3 text-small text-muted">{copy.formats.one[format]}</p>
      <FormatTutorial key={format} name={copy.formats.spoken[format] ?? copy.formats.names[format]} scenes={scenes} titles={copy.formats.tutorial.tasks} />
      <dl className="grid gap-2 text-small">
        <div>
          <dt className="font-medium text-accent">{copy.formats.bestLabel}</dt>
          <dd className="prewrap text-text">{copy.formats.best[format]}</dd>
        </div>
        <div>
          <dt className="font-medium text-accent">{copy.formats.notLabel}</dt>
          <dd className="prewrap text-text">{copy.formats.not[format]}</dd>
        </div>
      </dl>
      {format === "toBe" || format === "hardest" ? (
        <ExtraToggle extra={format} on={state.extras[format]} />
      ) : isListFormat(format) && READY.has(format) ? (
        <FormatChoice format={format} current={state.format} tryDay={t && t.format === format ? tryDay(t.startDate, ctx.today) : null} />
      ) : (
        <p className="prewrap text-small text-muted">{copy.formats.soon}</p>
      )}
    </div>
  );
}
