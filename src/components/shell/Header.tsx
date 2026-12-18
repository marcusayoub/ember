import Link from "next/link";
import { copy } from "@/copy";
import { formatDate } from "@/domain/dates";
import { Icon, Tag } from "@/components/ui";

export function Header({ today, demo }: { today: string; demo: boolean }) {
  return (
    <header className="border-b border-line">
      <div className="mx-auto flex h-12 max-w-5xl items-center justify-between gap-3 px-4">
        <div className="flex min-w-0 items-center gap-3">
          <span aria-hidden="true" className="block h-6 w-[3px] bg-neon" />
          <span className="label text-text">{formatDate(today)}</span>
          {demo && <Tag tone="alert">{copy.app.demoLabel}</Tag>}
        </div>
        <div className="flex items-center">
          <Link href="/activity" aria-label={copy.nav.activity} className="flex h-11 w-11 items-center justify-center text-muted hover:text-text">
            <Icon name="activity" size={22} />
          </Link>
          <Link href="/settings" aria-label={copy.nav.settings} className="flex h-11 w-11 items-center justify-center text-muted hover:text-text">
            <Icon name="settings" size={22} />
          </Link>
        </div>
      </div>
    </header>
  );
}
