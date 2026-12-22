import Link from "next/link";
import type { ButtonHTMLAttributes, ComponentProps, ReactNode, TextareaHTMLAttributes } from "react";

import { copy } from "@/copy";
import { Icon } from "./Icon";

export { Icon, type IconName } from "./Icon";

const cx = (...c: Array<string | false | null | undefined>) => c.filter(Boolean).join(" ");

/** A surface with a solid 1 px border and rounded card corners. */
export function Panel({ children, className, inner, as: Tag = "div" }: { children: ReactNode; className?: string; inner?: string; as?: "div" | "section" | "article" | "li" }) {
  return (
    <Tag className={cx("rounded-card bg-line p-px", className)}>
      <div className={cx("h-full rounded-[calc(var(--radius-card)-1px)] bg-surface p-4", inner)}>{children}</div>
    </Tag>
  );
}

/** Section heading on a hard vertical rule. The rule turns turquoise only when the section is done. */
export function SectionHeading({ children, done, action, id }: { children: ReactNode; done?: boolean; action?: ReactNode; id?: string }) {
  return (
    <div className="flex h-8 items-center justify-between gap-3">
      <h2 id={id} className="heading flex items-center gap-3 text-heading font-bold">
        <span aria-hidden="true" className={cx("block h-6 w-[3px] rounded-pill", done ? "bg-accent" : "bg-line")} />
        {children}
      </h2>
      {action}
    </div>
  );
}

/** Page title. back links to the parent page by a fixed path, since the home screen app has no browser back button. */
export function PageTitle({ children, action, back }: { children: ReactNode; action?: ReactNode; back?: { href: string; label: string } }) {
  return (
    <div className="mb-4 border-b border-line pb-2">
      {back && (
        <Link href={back.href} aria-label={copy.nav.back(back.label)} className="label -ml-1 flex h-11 w-fit items-center gap-1 text-muted hover:text-text">
          <Icon name="back" size={16} />
          {back.label}
        </Link>
      )}
      <div className="flex items-end justify-between gap-3">
        <h1 className="heading text-display font-extrabold">{children}</h1>
        {action}
      </div>
    </div>
  );
}

type Variant = "primary" | "secondary" | "danger" | "ghost" | "done";

const variants: Record<Variant, string> = {
  primary: "molten font-bold hover:brightness-110",
  secondary: "bg-surface text-text border border-line hover:border-muted",
  danger: "bg-bg text-alert border border-alert hover:bg-alert hover:text-bg",
  ghost: "bg-transparent text-text hover:bg-raised",
  /** Something already done that a tap takes back, such as a logged workout. */
  done: "bg-bg text-accent border border-accent hover:bg-surface",
};

export function Button({ variant = "secondary", className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      className={cx(
        "inline-flex min-h-11 min-w-11 rounded-pill items-center justify-center gap-2 px-4 text-small uppercase tracking-wider transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        variants[variant],
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

export function LinkButton({ href, variant = "secondary", className, children, ...rest }: { href: string; variant?: Variant; className?: string; children: ReactNode; "aria-label"?: string }) {
  return (
    <Link
      href={href}
      className={cx("inline-flex min-h-11 min-w-11 rounded-pill items-center justify-center gap-2 px-4 text-small uppercase tracking-wider transition-colors", variants[variant], className)}
      {...rest}
    >
      {children}
    </Link>
  );
}

export function Field({ label, htmlFor, hint, error, children }: { label: string; htmlFor: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={htmlFor} className="label text-muted">
        {label}
      </label>
      {children}
      {hint && <p className="prewrap text-small text-muted">{hint}</p>}
      {error && (
        <p role="alert" className="prewrap text-small text-alert">
          {error}
        </p>
      )}
    </div>
  );
}

const control = "min-h-11 w-full rounded-field border border-line bg-bg px-4 py-2 text-body text-text placeholder:text-muted focus:border-accent focus:outline-none";

export function Input({ className, ...rest }: ComponentProps<"input">) {
  return <input className={cx(control, className)} {...rest} />;
}

export function Select({ className, children, ...rest }: ComponentProps<"select">) {
  return (
    <select className={cx(control, "appearance-none", className)} {...rest}>
      {children}
    </select>
  );
}

export function Textarea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cx(control, "min-h-32", className)} {...rest} />;
}

export function Tag({ children, tone = "muted" }: { children: ReactNode; tone?: "muted" | "accent" | "alert" }) {
  const tones = { muted: "border-line text-muted", accent: "border-accent text-accent", alert: "border-alert text-alert" };
  return <span className={cx("label inline-flex h-6 items-center rounded-pill border px-2.5", tones[tone])}>{children}</span>;
}

export function Notice({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "alert" }) {
  return (
    <div role={tone === "alert" ? "alert" : "status"} className={cx("prewrap rounded-field border-l-[3px] bg-surface px-3 py-2 text-small", tone === "alert" ? "border-alert text-alert" : "border-line text-muted")}>
      {children}
    </div>
  );
}

/** A loader that is a single sweeping bar, never three dots. */
export function Sweep({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="relative h-[3px] w-24 overflow-hidden rounded-pill bg-line">
      <span className="sweep absolute inset-y-0 left-0 w-1/3 rounded-pill bg-accent" />
    </div>
  );
}

/**
 * The handle that drags an item to a new place in a list, from useSortable. It takes the touch, so the page
 * does not scroll under the finger, and a focused handle moves its item with the arrow keys.
 */
export function DragHandle({ label, describedBy, className, ...rest }: ComponentProps<"button"> & { label: string; describedBy?: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-describedby={describedBy}
      className={cx(
        "flex h-12 w-10 shrink-0 cursor-grab touch-none select-none items-center justify-center text-muted [-webkit-touch-callout:none] hover:text-text active:cursor-grabbing active:text-accent",
        className,
      )}
      {...rest}
    >
      <Icon name="grip" size={18} />
    </button>
  );
}

export function VisuallyHidden({ children }: { children: ReactNode }) {
  return <span className="sr-only">{children}</span>;
}

export { cx };
