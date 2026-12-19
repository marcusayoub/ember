import Link from "next/link";
import { copy } from "@/copy";
import { cx } from "@/components/ui";

export function TrainTabs({ active }: { active: "workouts" | "health" }) {
  const tabs = [
    { id: "workouts", href: "/train", label: copy.train.workouts },
    { id: "health", href: "/train/health", label: copy.train.health },
  ] as const;
  return (
    <nav aria-label={copy.train.title} className="mb-4 flex border-b border-line">
      {tabs.map((t) => (
        <Link
          key={t.id}
          href={t.href}
          aria-current={active === t.id ? "page" : undefined}
          className={cx("label relative flex h-11 items-center px-4", active === t.id ? "text-text" : "text-muted hover:text-text")}
        >
          {t.label}
          <span aria-hidden="true" className={cx("absolute inset-x-2 bottom-0 h-[3px]", active === t.id ? "bg-text" : "bg-transparent")} />
        </Link>
      ))}
    </nav>
  );
}
