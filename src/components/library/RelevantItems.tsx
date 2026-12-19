import Link from "next/link";
import { copy } from "@/copy";
import { SectionHeading } from "@/components/ui";
import type { SearchHit } from "@/server/services/library";
import { Excerpt } from "./Excerpt";

/** Up to 3 library matches beside a task or goal. Renders nothing when there is no good match. */
export function RelevantItems({ hits }: { hits: SearchHit[] }) {
  if (hits.length === 0) return null;
  return (
    <section aria-labelledby="relevant-heading" className="space-y-1">
      <SectionHeading id="relevant-heading">{copy.library.relevant}</SectionHeading>
      <ul>
        {hits.map((h) => (
          <li key={`${h.id}:${h.pageNumber ?? 0}`} className="border-b border-line">
            <Link href={h.pageNumber ? `/library/${h.id}#page=${h.pageNumber}` : `/library/${h.id}`} className="block py-2 hover:bg-surface">
              <p className="clip-fade text-body text-text">{h.title}</p>
              <Excerpt text={h.excerpt} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
