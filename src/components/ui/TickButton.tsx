import type { ButtonHTMLAttributes } from "react";
import { Icon } from "./Icon";

/** Square check control with a 44 px target. Done shows a check mark and glow, never colour alone. */
export function TickButton({ done, label, className = "", ...rest }: { done: boolean; label: string } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      aria-pressed={done}
      aria-label={label}
      className={`flex h-11 w-11 shrink-0 items-center justify-center ${className}`}
      {...rest}
    >
      <span className={`flex h-7 w-7 items-center justify-center border-2 ${done ? "glow border-neon bg-neon text-bg" : "border-muted text-transparent"}`}>
        <Icon name="check" size={18} strokeWidth={3} />
      </span>
    </button>
  );
}
