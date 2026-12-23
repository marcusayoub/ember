/**
 * Ember must never say something was saved when nothing was. These find sentences in a reply that claim a change,
 * such as "Added call mom to today", "I've logged your run" or "Your tasks have been moved", so the runner can take
 * them out when no tool saved anything. Descriptions of past data ("Reading was logged on 71 days") and offers
 * ("I can clear things one at a time") are not claims.
 */

const VERBS = "added|logged|checked off|ticked off|ticked|moved|saved|created|deleted|removed|marked|scheduled|renamed|archived|paused|resumed|cleared|updated|rescheduled|completed|booked|set|changed|filed|put(?!\\s+off)|proposed";

const CLAIMS = [
  // Starts with the verb, the way Ember reports actions: "Added call mom to today", "Logged 20 pages of reading".
  new RegExp(`^(?:ok(?:ay)?[, ]+|done[, ]+|great[, ]+|sure[, ]+)?(?:i\\s+)?(?:(?:have|'ve)\\s+)?(?:just\\s+|also\\s+)?(?:${VERBS})\\b`, "i"),
  // "I've added", "I have moved", "I just logged", "I marked".
  new RegExp(`\\bi(?:'ve|\\s+have)?\\s+(?:just\\s+|also\\s+|now\\s+)?(?:${VERBS})\\b`, "i"),
  // "has been moved", "have been added", "is now done", "are now in Life".
  new RegExp(`\\b(?:has|have)\\s+(?:now\\s+)?been\\s+(?:${VERBS})\\b`, "i"),
  /\b(?:is|are)\s+now\s+(?:done|complete|checked off|logged|on|in|set|archived|paused)\b/i,
  // "was added to today", "were moved to tomorrow": a passive claim with a destination.
  new RegExp(`\\b(?:was|were)\\s+(?:${VERBS})\\s+(?:to|for|as|into)\\b`, "i"),
  /\byou'?re all set\b/i,
];

// A sentence that negates, asks, offers or depends on a condition is not a claim, and nor is one counting past events ("put off 4 times").
const HEDGE =
  /\?|\b(?:not|nothing|never|no|cannot|can't|couldn't|didn't|won't|wasn't|weren't|isn't|aren't|haven't|hasn't|don't|unable|need|needs|confirm|confirmation|once|until|if|would|will|could|can|should|shall|want|wants|let me|tap|approve|card)\b|\b\d+\s+times\b/i;

function sentences(reply: string): string[] {
  return reply
    .split(/\n+|(?<=[.!])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function isClaim(sentence: string): boolean {
  const s = sentence.trim();
  return CLAIMS.some((re) => re.test(s)) && !HEDGE.test(s);
}

/** The sentences that claim a change. Only meaningful when nothing was saved. */
export function falseClaims(reply: string): string[] {
  return sentences(reply).filter(isClaim);
}

/** Takes out claim sentences, keeping every other line as written. */
export function withoutClaims(reply: string): { reply: string; removed: string[] } {
  const removed: string[] = [];
  const lines = reply.split("\n").map((line) => {
    const parts = line.split(/(?<=[.!])\s+/);
    const kept = parts.filter((p) => {
      if (isClaim(p)) {
        removed.push(p.trim());
        return false;
      }
      return true;
    });
    return kept.join(" ");
  });
  return {
    reply: lines
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim(),
    removed,
  };
}
