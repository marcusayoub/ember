import Link from "next/link";
import { copy } from "@/copy";
import { Icon, type IconName, PageTitle } from "@/components/ui";

const rows: Array<{ href: string; label: string; description: string; icon: IconName }> = [
  { href: "/library", label: copy.nav.library, description: copy.more.library, icon: "library" },
  { href: "/memories", label: copy.nav.memories, description: copy.more.memories, icon: "memory" },
  { href: "/review", label: copy.nav.review, description: copy.more.review, icon: "checkin" },
  { href: "/activity", label: copy.nav.activity, description: copy.more.activity, icon: "activity" },
  { href: "/settings", label: copy.nav.settings, description: copy.more.settings, icon: "settings" },
];

export default function MorePage() {
  return (
    <div className="flex flex-col gap-4">
      <PageTitle>{copy.more.title}</PageTitle>
      <ul>
        {rows.map((r) => (
          <li key={r.href} className="border-b border-line">
            <Link href={r.href} className="flex min-h-16 items-center gap-4 py-3 hover:text-accent">
              <Icon name={r.icon} size={22} className="shrink-0 text-muted" />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-body font-semibold">{r.label}</span>
                <span className="text-small text-muted">{r.description}</span>
              </span>
              <Icon name="forward" size={18} className="shrink-0 text-muted" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
