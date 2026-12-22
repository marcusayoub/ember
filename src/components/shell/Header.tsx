import Link from "next/link";
import { copy } from "@/copy";
import { formatDate } from "@/domain/dates";
import { Icon, Tag } from "@/components/ui";

export function Header({ today, demo, checkin }: { today: string; demo: boolean; checkin?: "morning" | "night" }) {
  return (
    <header className="border-b border-line">
      <div className="mx-auto flex h-12 max-w-5xl items-center justify-between gap-3 px-4">
        <div className="flex min-w-0 items-center gap-3">
          <span aria-hidden="true" className="block h-6 w-[3px] rounded-pill bg-accent" />
          <span className="label whitespace-nowrap text-text">{formatDate(today)}</span>
          {demo && <Tag tone="alert">{copy.app.demoLabel}</Tag>}
        </div>
        <div className="flex items-center gap-1">
          {checkin && (
            <Link
              href={`/checkin/${checkin}`}
              aria-label={copy.home.checkinReady(checkin === "morning" ? copy.checkin.morning : copy.checkin.night)}
              className="label flex h-11 items-center gap-2 whitespace-nowrap px-2 text-accent hover:text-text"
            >
              <Icon name="checkin" size={20} />
              {copy.nav.checkin}
            </Link>
          )}
          <Link href="/more" className="label flex h-11 items-center gap-2 whitespace-nowrap px-2 text-muted hover:text-text">
            <Icon name="more" size={20} />
            {copy.nav.more}
          </Link>
        </div>
      </div>
    </header>
  );
}
