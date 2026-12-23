// Rules for what Ember may keep as a memory. Pure, so the tool and the tests share them.

const HEALTH_WORDS = /\b(hrv|heart|bpm|pulse|sleep|slept|recovery|strain|blood|weigh|weight|weighs|kg|kgs|kilos?|lbs?|pounds|calories?|bmi|body fat)\b/i;

/** A health number, such as "slept 6 hours" or "HRV around 50": Ember never keeps one as a memory. */
export function isHealthNumber(text: string): boolean {
  return /\d/.test(text) && HEALTH_WORDS.test(text);
}

/** Memories as lines for the model, oldest first, each with its topic. */
export function memoryLines(list: Array<{ text: string; topic: string }>): string {
  return list.map((m) => `${m.topic}: ${m.text}`).join("\n");
}
