import Link from "next/link";
import { copy } from "@/copy";
import { Panel } from "@/components/ui";
import { RateButtons } from "./RateButtons";

/** The resurfaced item, collapsed to its title and first line. */
export function DailyItem({ item }: { item: { id: number; title: string; body: string; comment: string | null; source: string | null } }) {
  const first = (item.body || item.comment || item.source || "").split("\n").find((l) => l.trim()) ?? "";
  return (
    <Panel inner="p-3">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between sm:gap-2">
        <Link href={`/library/${item.id}`} className="min-w-0 sm:flex-1 hover:text-text">
          <p className="label text-muted">{copy.library.fromYourLibrary}</p>
          <p className="clip-fade text-body text-text">{item.title}</p>
          {first && <p className="clip-fade text-small text-muted">{first}</p>}
        </Link>
        <RateButtons id={item.id} />
      </div>
    </Panel>
  );
}
