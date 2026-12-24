// Cards for what Ember saved. Each tool that saves returns one beside its summary, so the chat can show the kind of
// item, what changed, a detail and an Edit button that opens the item. Edit goes only to pages inside the app.
import { copy } from "@/copy";
import type { ActionCard, CardKind } from "@/domain/actionCards";
import { addDays, formatDate } from "@/domain/dates";
import type { Ctx } from "@/server/clock";

const PAGE: Partial<Record<CardKind, (id: number) => string>> = {
  habit: (id) => `/habits/${id}`,
  task: (id) => `/tasks/${id}`,
  workout: (id) => `/train/${id}`,
  routine: (id) => `/train/routines/${id}`,
  goal: (id) => `/goals/${id}`,
  library: (id) => `/library/${id}`,
};

/** Pages for kinds with no page of their own per item. */
const LIST: Partial<Record<CardKind, string>> = {
  task: "/tasks",
  journal: "/journal",
  calendar: "/calendar",
  category: "/tasks/categories",
  group: "/habits",
  memory: "/memories",
  health: "/train/health",
  settings: "/settings",
  exercise: "/train",
  format: "/tasks",
};

export function card(
  kind: CardKind,
  action: string,
  title: string,
  opts: { detail?: string; id?: number; href?: string; removed?: boolean } = {},
): ActionCard {
  // A deleted item has nothing to open.
  const href = opts.removed ? undefined : (opts.href ?? (opts.id !== undefined ? PAGE[kind]?.(opts.id) : undefined) ?? LIST[kind]);
  return {
    kind,
    action,
    title,
    ...(opts.detail ? { detail: opts.detail } : {}),
    ...(href ? { href } : {}),
    ...(opts.removed ? { removed: true } : {}),
  };
}

/** Today, Tomorrow, Yesterday or the date, for a card's detail. */
export function when(ctx: Ctx, date: string): string {
  const c = copy.ember.cards;
  if (date === ctx.today) return c.today;
  if (date === addDays(ctx.today, 1)) return c.tomorrow;
  if (date === addDays(ctx.today, -1)) return c.yesterday;
  return formatDate(date);
}

export const act = copy.ember.cards.action;
