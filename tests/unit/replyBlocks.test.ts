import { describe, expect, it } from "vitest";
import { blocksToText, isAppHref, textToBlocks } from "@/domain/replyBlocks";

describe("reply blocks", () => {
  it("turn plain text into one line block per line", () => {
    expect(textToBlocks("Hello\n\n  Still here  \n")).toEqual([
      { type: "line", text: "Hello" },
      { type: "line", text: "Still here" },
    ]);
    expect(textToBlocks("")).toEqual([]);
  });

  it("turn blocks back into plain words, leaving out quick replies and keeping link addresses", () => {
    const text = blocksToText([
      { type: "line", text: "Here is your week" },
      { type: "stats", tiles: [{ label: "Reading, 7 days", value: "57%", detail: "4 of 7 days", change: "Up 3 from the 7 days before" }] },
      { type: "rows", kind: "habits", rows: [{ label: "Prayer", state: "Done", done: true, href: "/habits/1" }] },
      { type: "plan", steps: [{ time: "9:00", text: "Deep work" }, { text: "Groceries" }] },
      { type: "tip", text: "Read after dinner" },
      { type: "choices", options: ["Plan my day"] },
      { type: "links", items: [{ label: "Habits", href: "/habits" }] },
    ]);
    expect(text).toBe(
      ["Here is your week", "Reading, 7 days: 57%, 4 of 7 days, Up 3 from the 7 days before", "Prayer: Done", "9:00 Deep work", "Groceries", "Read after dinner", "[Habits](/habits)"].join("\n"),
    );
  });

  it("link only to pages inside the app", () => {
    for (const ok of ["/habits", "/habits/12", "/train/health", "/library/3#page=4", "/"]) expect(isAppHref(ok), ok).toBe(true);
    for (const bad of ["https://example.com", "//evil.com", "javascript:alert(1)", "/habits/../x", "/a b"]) expect(isAppHref(bad), bad).toBe(false);
  });
});
