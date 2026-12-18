import { addDays, type DateStr } from "./dates";

export interface ResurfaceCandidate {
  id: number;
  lastResurfacedOn: DateStr | null;
  resurfacingWeight: number;
}

/** FNV 1a hash mapped to (0, 1). Deterministic, so the pick is stable all day. */
function unitHash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return (h + 1) / 4294967297;
}

export const RESURFACE_GAP_DAYS = 30;

/**
 * One item per day. Keeps today's pick if one was already shown.
 * Otherwise chooses from items not shown in the last 30 days, favouring items never shown,
 * by a weighted draw seeded with the date.
 */
export function pickDailyItem(items: ResurfaceCandidate[], today: DateStr): number | null {
  const shownToday = items.find((i) => i.lastResurfacedOn === today);
  if (shownToday) return shownToday.id;

  const cutoff = addDays(today, -RESURFACE_GAP_DAYS);
  const eligible = items.filter((i) => i.lastResurfacedOn === null || i.lastResurfacedOn <= cutoff);
  if (eligible.length === 0) return null;
  const neverShown = eligible.filter((i) => i.lastResurfacedOn === null);
  const pool = neverShown.length > 0 ? neverShown : eligible;

  let best: { id: number; key: number } | null = null;
  for (const item of pool) {
    const w = Math.max(0.05, item.resurfacingWeight);
    const key = Math.pow(unitHash(`${today}:${item.id}`), 1 / w);
    if (!best || key > best.key) best = { id: item.id, key };
  }
  return best?.id ?? null;
}

export function lessOftenWeight(weight: number): number {
  return Math.max(0.1, Math.round(weight * 0.5 * 100) / 100);
}

export function usefulWeight(weight: number): number {
  return Math.min(3, Math.round(weight * 1.25 * 100) / 100);
}
