import { describe, expect, it } from "vitest";
import { type FlatEntry, guessGroup, matchGroup, sameSections, sectionsFromFlat } from "@/domain/habitGroups";

const grp = (groupId: number | null): FlatEntry => ({ kind: "group", groupId });
const hab = (id: number): FlatEntry => ({ kind: "habit", id });

describe("sections from the edit list", () => {
  it("puts each habit in the group whose heading is above it, keeping empty groups", () => {
    expect(sectionsFromFlat([grp(1), hab(10), hab(11), grp(2), grp(3), hab(12)])).toEqual([
      { groupId: 1, ids: [10, 11] },
      { groupId: 2, ids: [] },
      { groupId: 3, ids: [12] },
    ]);
  });

  it("moves a habit into the next group when it is dropped below that heading", () => {
    // Habit 11 dragged from group 1 to just under group 2's heading.
    expect(sectionsFromFlat([grp(1), hab(10), grp(2), hab(11), hab(12)])).toEqual([
      { groupId: 1, ids: [10] },
      { groupId: 2, ids: [11, 12] },
    ]);
  });

  it("puts a habit dropped above the first heading at the top of the first group", () => {
    expect(sectionsFromFlat([hab(11), grp(1), hab(10), grp(null), hab(12)])).toEqual([
      { groupId: 1, ids: [11, 10] },
      { groupId: null, ids: [12] },
    ]);
  });

  it("with no headings at all, every habit is in No group", () => {
    expect(sectionsFromFlat([hab(1), hab(2)])).toEqual([{ groupId: null, ids: [1, 2] }]);
    expect(sectionsFromFlat([])).toEqual([]);
  });

  it("tells a real move from one that changes nothing", () => {
    const before = sectionsFromFlat([grp(1), hab(10), grp(2), hab(11)]);
    expect(sameSections(before, sectionsFromFlat([hab(10), grp(1), grp(2), hab(11)]))).toBe(true);
    expect(sameSections(before, sectionsFromFlat([grp(1), grp(2), hab(10), hab(11)]))).toBe(false);
  });
});

describe("group guess and reply matching", () => {
  const groups = ["Physical", "Spiritual", "Entrepreneurship", "Academic"];

  it("guesses from keywords, only naming a group the user has", () => {
    expect(guessGroup("Morning run", groups)).toBe("Physical");
    expect(guessGroup("Meditate", groups)).toBe("Spiritual");
    expect(guessGroup("Read 10 pages", groups)).toBe("Academic");
    expect(guessGroup("Startup work", groups)).toBe("Entrepreneurship");
    expect(guessGroup("Call mum", groups)).toBeNull();
    expect(guessGroup("Gym", ["Health and body", "Work"])).toBe("Health and body");
    expect(guessGroup("Gym", ["Work"])).toBeNull();
  });

  it("matches a reply to a group whole, ignoring case, quotes and a closing full stop", () => {
    expect(matchGroup("Physical", groups)).toBe("Physical");
    expect(matchGroup("  'spiritual'. ", groups)).toBe("Spiritual");
    expect(matchGroup("**Academic**", groups)).toBe("Academic");
    expect(matchGroup("Physical health", groups)).toBeNull();
    expect(matchGroup("None", groups)).toBeNull();
    expect(matchGroup("", groups)).toBeNull();
  });
});
