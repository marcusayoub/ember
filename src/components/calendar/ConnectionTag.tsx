import { copy } from "@/copy";
import { Tag } from "@/components/ui";
import type { ConnectionState } from "@/server/services/calendar";

/** Honest state: a fake client in demo mode is labelled as demo data, never as connected. */
export function ConnectionTag({ state, demo }: { state: ConnectionState; demo?: boolean }) {
  if (demo && state !== "off") return <Tag tone="alert">{copy.app.demoLabel}</Tag>;
  if (state === "connected") return <Tag tone="accent">{copy.app.connected}</Tag>;
  if (state === "failing" || state === "reauth") return <Tag tone="alert">{copy.app.failing}</Tag>;
  return <Tag>{copy.app.notConnected}</Tag>;
}
