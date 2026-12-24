import Link from "next/link";
import { copy } from "@/copy";
import { MiniScene } from "@/components/formats/MiniScene";
import { EXTRA_TUTORIALS, FORMAT_TUTORIALS, previewScene, type TutorialKey } from "@/components/formats/scenes";
import { PageTitle, SectionHeading, Tag } from "@/components/ui";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { formatState } from "@/server/services/listFormats";

export const dynamic = "force-dynamic";

/** The format picker: seven formats and two extras, each a small still preview that opens its tutorial. */
export default function FormatsPage() {
  const state = formatState(makeCtx(getDb()));
  const tag = (k: TutorialKey) => (k === state.format ? copy.formats.inUse : (k === "toBe" && state.extras.toBe) || (k === "hardest" && state.extras.hardest) ? copy.formats.on : null);
  const card = (k: TutorialKey) => {
    const name = copy.formats.names[k];
    const t = tag(k);
    return (
      <li key={k}>
        <Link
          href={`/tasks/formats/${k}`}
          className="flex h-full flex-col gap-2 rounded-2xl border border-line bg-[#0e1214] p-3 hover:border-muted focus-visible:border-accent"
        >
          <MiniScene scene={previewScene(k)} />
          <span className="flex items-start justify-between gap-2">
            <span className="text-body font-medium text-text">{name}</span>
            {t && <Tag tone="accent">{t}</Tag>}
          </span>
          <span className="text-small text-muted">{copy.formats.one[k]}</span>
        </Link>
      </li>
    );
  };
  return (
    <div className="flex flex-col gap-6">
      <PageTitle back={{ href: "/tasks", label: copy.tasks.pageTitle }}>{copy.formats.pickerTitle}</PageTitle>
      <p className="prewrap text-small text-muted">{copy.formats.pickerIntro}</p>
      <section aria-labelledby="formats-heading" className="flex flex-col gap-3">
        <SectionHeading id="formats-heading">{copy.formats.formatsHeading}</SectionHeading>
        <ul className="grid grid-cols-2 gap-3">{FORMAT_TUTORIALS.map(card)}</ul>
      </section>
      <section aria-labelledby="extras-heading" className="flex flex-col gap-3">
        <SectionHeading id="extras-heading">{copy.formats.extrasHeading}</SectionHeading>
        <p className="text-small text-muted">{copy.formats.extrasIntro}</p>
        <ul className="grid grid-cols-2 gap-3">{EXTRA_TUTORIALS.map(card)}</ul>
      </section>
    </div>
  );
}
