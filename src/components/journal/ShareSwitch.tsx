"use client";

import { useOptimistic, useTransition } from "react";
import { copy } from "@/copy";
import { setSharedAction } from "@/app/(app)/journal/actions";
import { cx } from "@/components/ui";

/** A switch per entry. Its state is shown in words as well as position, never by colour alone. */
export function ShareSwitch({ id, shared }: { id: number; shared: boolean }) {
  const [value, setValue] = useOptimistic(shared);
  const [, start] = useTransition();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={value}
      aria-label={copy.journal.share}
      onClick={() =>
        start(async () => {
          setValue(!value);
          await setSharedAction(id, !value);
        })
      }
      className="flex h-11 items-center gap-2"
    >
      <span aria-hidden="true" className={cx("relative inline-block h-6 w-11 rounded-pill border", value ? "border-accent bg-accent" : "border-line bg-bg")}>
        <span className={cx("absolute top-0.5 h-[18px] w-[18px] rounded-pill transition-[left]", value ? "left-[22px] bg-bg" : "left-0.5 bg-muted")} />
      </span>
      <span className={cx("label", value ? "text-text" : "text-muted")}>{value ? copy.journal.shared : copy.journal.private}</span>
    </button>
  );
}
