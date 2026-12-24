/**
 * A card in the Ember chat for one thing Ember saved: what kind of item it is (which sets the icon), what changed,
 * the item's name as the person wrote it, a detail such as the date or amount, and where Edit opens it.
 * Deleted items have no Edit. Chats saved before cards have only the saved lines, which show as "saved" cards.
 */
export type CardKind =
  | "habit"
  | "task"
  | "workout"
  | "routine"
  | "exercise"
  | "goal"
  | "milestone"
  | "library"
  | "journal"
  | "calendar"
  | "category"
  | "group"
  | "checkin"
  | "memory"
  | "health"
  | "settings"
  | "format"
  | "saved";

export interface ActionCard {
  kind: CardKind;
  /** What changed, such as "Checked off" or "New task". Empty for an old saved line. */
  action: string;
  /** The item's name, as written. */
  title: string;
  detail?: string;
  /** Where Edit opens the item in the app. */
  href?: string;
  removed?: boolean;
  /** A calendar block still waiting for approval: the card shows Approve and Dismiss. */
  proposalId?: number;
}

/** A saved line from before cards, shown as a plain card. */
export function cardFromLine(line: string): ActionCard {
  return { kind: "saved", action: "", title: line };
}
