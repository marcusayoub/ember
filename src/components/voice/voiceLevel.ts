/**
 * The current voice level, 0 to 1, while dictation is listening. A plain value, not React state, because the sound
 * wave and Ember read it every frame.
 */
let level = 0;

export function setVoiceLevel(v: number): void {
  level = Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;
}

export function getVoiceLevel(): number {
  return level;
}
