import { describe, expect, it } from "vitest";
import { dropIndex, moveItem } from "@/components/ui/useSortable";

// Three rows 48 px tall, stacked with no gap, starting at 100.
const tops = [100, 148, 196];
const heights = [48, 48, 48];

describe("drag to reorder", () => {
  it("stays put until the leading edge crosses a neighbour's middle", () => {
    expect(dropIndex(tops, heights, 0, 0)).toBe(0);
    expect(dropIndex(tops, heights, 0, 24)).toBe(0);
    expect(dropIndex(tops, heights, 0, 25)).toBe(1);
    expect(dropIndex(tops, heights, 2, -24)).toBe(2);
    expect(dropIndex(tops, heights, 2, -25)).toBe(1);
  });

  it("passes several rows in one drag, either way", () => {
    expect(dropIndex(tops, heights, 0, 96)).toBe(2);
    expect(dropIndex(tops, heights, 2, -96)).toBe(0);
    expect(dropIndex(tops, heights, 1, 30)).toBe(2);
    expect(dropIndex(tops, heights, 1, -30)).toBe(0);
  });

  it("lets a tall section pass a short one as soon as its bottom edge crosses that one's middle", () => {
    // An open category 300 px tall above a closed one 48 px tall.
    expect(dropIndex([0, 300], [300, 48], 0, 20)).toBe(0);
    expect(dropIndex([0, 300], [300, 48], 0, 25)).toBe(1);
  });

  it("moves one entry to a new index", () => {
    expect(moveItem(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
    expect(moveItem(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
    expect(moveItem(["a", "b", "c"], 1, 1)).toEqual(["a", "b", "c"]);
  });
});
