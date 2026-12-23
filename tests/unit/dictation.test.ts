import { describe, expect, it } from "vitest";
import { allFinal, applyLiveEvent, joinStretches, levelFromRms, needsFallback, PauseDetector, type LiveEvent, type Stretch } from "@/components/voice/dictation";

const delta = (item_id: string, d: string): LiveEvent => ({ type: "conversation.item.input_audio_transcription.delta", item_id, delta: d });
const done = (item_id: string, transcript: string): LiveEvent => ({ type: "conversation.item.input_audio_transcription.completed", item_id, transcript });
const failed = (item_id: string): LiveEvent => ({ type: "conversation.item.input_audio_transcription.failed", item_id });

const run = (events: LiveEvent[]) => events.reduce<Stretch[]>(applyLiveEvent, []);

describe("applyLiveEvent", () => {
  it("adds words to a stretch as tentative, then replaces them with the final text", () => {
    let s = run([delta("a", "I ran"), delta("a", " and read")]);
    expect(s).toEqual([{ id: "a", text: "I ran and read", final: false }]);
    s = applyLiveEvent(s, done("a", " I ran and read 20 pages "));
    expect(s).toEqual([{ id: "a", text: "I ran and read 20 pages", final: true }]);
  });

  it("keeps stretches in the order they were first heard", () => {
    const s = run([delta("a", "one"), delta("b", "two"), done("b", "Two"), done("a", "One")]);
    expect(joinStretches(s)).toBe("One Two");
  });

  it("ignores late words for a stretch that is already final, and other events", () => {
    const s = run([done("a", "Done"), delta("a", " extra"), { type: "input_audio_buffer.committed", item_id: "a" }]);
    expect(s).toEqual([{ id: "a", text: "Done", final: true }]);
  });

  it("marks a failed stretch and keeps its words", () => {
    const s = run([delta("a", "hello"), failed("a")]);
    expect(s).toEqual([{ id: "a", text: "hello", final: false, failed: true }]);
    expect(allFinal(s)).toBe(true);
  });

  it("uses one stretch when the event has no item id", () => {
    const s = run([{ type: "conversation.item.input_audio_transcription.delta", delta: "hi" }]);
    expect(s[0]?.id).toBe("current");
  });
});

describe("joinStretches", () => {
  it("joins with single spaces and skips empty stretches", () => {
    expect(
      joinStretches([
        { id: "a", text: " one ", final: true },
        { id: "b", text: "", final: true },
        { id: "c", text: "two", final: false },
      ]),
    ).toBe("one two");
  });
});

describe("needsFallback", () => {
  const ok: Stretch[] = [{ id: "a", text: "hi", final: true }];
  it("is not needed when live worked and every stretch is final", () => {
    expect(needsFallback({ liveHealthy: true, stretches: ok, heardSpeech: true })).toBe(false);
  });
  it("is needed when live broke, even with text", () => {
    expect(needsFallback({ liveHealthy: false, stretches: ok, heardSpeech: true })).toBe(true);
  });
  it("is needed when a stretch failed or never settled", () => {
    expect(needsFallback({ liveHealthy: true, stretches: [{ id: "a", text: "hi", final: false }], heardSpeech: true })).toBe(true);
    expect(needsFallback({ liveHealthy: true, stretches: [{ id: "a", text: "hi", final: false, failed: true }], heardSpeech: true })).toBe(true);
  });
  it("is needed when speech was heard and no words came back", () => {
    expect(needsFallback({ liveHealthy: true, stretches: [], heardSpeech: true })).toBe(true);
    expect(needsFallback({ liveHealthy: true, stretches: [], heardSpeech: false })).toBe(false);
  });
});

describe("levelFromRms", () => {
  it("maps silence to 0, loud to 1, and is monotonic", () => {
    expect(levelFromRms(0)).toBe(0);
    expect(levelFromRms(0.001)).toBe(0);
    expect(levelFromRms(1)).toBe(1);
    expect(levelFromRms(0.03)).toBeGreaterThan(levelFromRms(0.01));
  });
});

describe("PauseDetector", () => {
  /** Feeds a level every 16 ms for a span, returning the times at which a commit came. */
  function feed(d: PauseDetector, level: number, from: number, ms: number): number[] {
    const out: number[] = [];
    for (let t = from; t < from + ms; t += 16) if (d.feed(level, t) === "commit") out.push(t);
    return out;
  }

  it("learns the room, then commits after a pause in speech", () => {
    const d = new PauseDetector();
    expect(feed(d, 0.1, 0, 1000)).toEqual([]);
    expect(feed(d, 0.6, 1000, 1500)).toEqual([]);
    expect(d.heard).toBe(true);
    expect(d.open).toBe(true);
    const commits = feed(d, 0.1, 2500, 1000);
    expect(commits).toHaveLength(1);
    expect((commits[0] ?? 0) - 2500).toBeGreaterThanOrEqual(600);
    expect(d.open).toBe(false);
  });

  it("does not commit for a short breath", () => {
    const d = new PauseDetector();
    feed(d, 0.1, 0, 1000);
    feed(d, 0.6, 1000, 500);
    expect(feed(d, 0.1, 1500, 300)).toEqual([]);
    expect(feed(d, 0.6, 1800, 500)).toEqual([]);
  });

  it("commits during long unbroken speech so its words settle", () => {
    const d = new PauseDetector({ maxStretchMs: 2000 });
    feed(d, 0.1, 0, 1000);
    expect(feed(d, 0.6, 1000, 5000).length).toBeGreaterThanOrEqual(2);
  });

  it("never commits in silence", () => {
    const d = new PauseDetector();
    expect(feed(d, 0.05, 0, 5000)).toEqual([]);
    expect(d.heard).toBe(false);
  });
});
