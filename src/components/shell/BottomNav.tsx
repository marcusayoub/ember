"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { copy } from "@/copy";
import { Icon, type IconName } from "@/components/ui/Icon";

const items: Array<{ href: string; label: string; icon: IconName }> = [
  { href: "/habits", label: copy.nav.habits, icon: "habits" },
  { href: "/tasks", label: copy.nav.tasks, icon: "tasks" },
  { href: "/train", label: copy.nav.train, icon: "train" },
  { href: "/goals", label: copy.nav.goals, icon: "goals" },
  { href: "/journal", label: copy.nav.journal, icon: "journal" },
];

export function BottomNav() {
  const pathname = usePathname();
  return (
    <nav aria-label={copy.nav.label} className="border-t border-line bg-bg pb-[env(safe-area-inset-bottom)]">
      <ul className="mx-auto grid h-14 max-w-3xl grid-cols-5">
        {items.map((item) => {
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`) || (item.href === "/habits" && pathname.startsWith("/checkin"));
          return (
            <li key={item.href} className="relative">
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex h-14 flex-col items-center justify-center gap-0.5 text-label font-semibold uppercase tracking-[0.12em] ${active ? "text-text" : "text-muted hover:text-text"}`}
              >
                <span aria-hidden="true" className={`absolute inset-x-3 top-0 h-[3px] rounded-b-pill ${active ? "bg-text" : "bg-transparent"}`} />
                <Icon name={item.icon} size={20} />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
