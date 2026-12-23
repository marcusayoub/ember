// Drafts: a plan Ember offers as one card of steps. The person can remove a step or edit its main fields, then
// approve all. Pure helpers, shared by the tool, the confirm route and the tests.

/** The fields of a step the person may edit on the card. Anything else in a step stays as Ember wrote it. */
export const EDITABLE_FIELDS = ["title", "name", "date", "at", "minutes"] as const;
export type EditableField = (typeof EDITABLE_FIELDS)[number];

export interface DraftStep {
  tool: string;
  input: Record<string, unknown>;
  label: string;
}

export interface DraftChanges {
  /** Indexes of the steps to leave out. */
  remove?: number[];
  /** New values for a step's editable fields, by step index. */
  edits?: Record<string, Partial<Record<EditableField, string | number>>>;
}

/** The editable fields a step has, with their current values, for the card. */
export function draftFields(step: DraftStep): Partial<Record<EditableField, string | number>> {
  const out: Partial<Record<EditableField, string | number>> = {};
  for (const f of EDITABLE_FIELDS) {
    const v = step.input[f];
    if (typeof v === "string" || typeof v === "number") out[f] = v;
  }
  return out;
}

/**
 * The steps as approved: removed ones dropped, edits applied only to fields the step already has. Unknown
 * indexes and fields are ignored, so the card can never add a field or a step.
 */
export function applyDraftChanges(steps: DraftStep[], changes: DraftChanges = {}): DraftStep[] {
  const removed = new Set(changes.remove ?? []);
  return steps.flatMap((s, i) => {
    if (removed.has(i)) return [];
    const edit = changes.edits?.[String(i)] ?? {};
    const input = { ...s.input };
    for (const f of EDITABLE_FIELDS) {
      const v = edit[f];
      if (v === undefined || !(f in s.input)) continue;
      input[f] = f === "minutes" ? Number(v) : String(v).trim();
    }
    return [{ ...s, input }];
  });
}
