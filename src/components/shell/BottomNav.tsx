"use client";

import { usePathname, useRouter } from "next/navigation";
import { copy } from "@/copy";
import { iconPaths, type IconName } from "@/components/ui/Icon";
import MeniscusTabBar, { type MeniscusItem } from "@/components/ui/meniscus-liquid-tab-bar";

const tabs: Array<{ href: string; label: string; icon: IconName }> = [
  { href: "/habits", label: copy.nav.habits, icon: "habits" },
  { href: "/tasks", label: copy.nav.tasks, icon: "tasks" },
  { href: "/train", label: copy.nav.train, icon: "train" },
  { href: "/goals", label: copy.nav.goals, icon: "goals" },
  { href: "/journal", label: copy.nav.journal, icon: "journal" },
];

const items: MeniscusItem[] = tabs.map((t) => ({
  label: t.label,
  href: t.href,
  accent: "var(--color-accent)",
  icon: <path d={iconPaths[t.icon]} />,
}));

/** The tab that owns a page, or -1 for pages under More such as Library and Settings. */
export function tabIndexFor(pathname: string) {
  if (pathname.startsWith("/checkin")) return 0;
  return tabs.findIndex((t) => pathname === t.href || pathname.startsWith(`${t.href}/`));
}

/**
 * The liquid bottom bar, fixed to the bottom with its lower edge just above the iPhone home indicator. The selected tab always follows the page: a tap follows
 * the link, and a drag or an arrow key changes page only once the bead settles on a tab.
 */
export function BottomNav() {
  const pathname = usePathname();
  const router = useRouter();
  const value = tabIndexFor(pathname);
  return (
    <nav
      aria-label={copy.nav.label}
      className="flex justify-center px-3 pt-8 pb-[max(0.25rem,calc(env(safe-area-inset-bottom)*0.4))]"
      style={{ background: "linear-gradient(to bottom, transparent, color-mix(in srgb, var(--color-bg) 90%, transparent) 2.5rem, var(--color-bg) 4.5rem)" }}
    >
      <MeniscusTabBar
        items={items}
        value={value}
        theme="dark"
        onChange={(i) => {
          const tab = tabs[i];
          if (tab && i !== value) router.push(tab.href);
        }}
      />
    </nav>
  );
}
