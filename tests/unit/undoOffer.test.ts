import { describe, expect, it } from "vitest";
import { encodeUndoOffer, parseUndoOffer } from "@/domain/undoOffer";

describe("undo offer cookie", () => {
  it("round trips a batch id and its line, including any characters in a name", () => {
    const offer = { id: 12, message: "Deleted Café; rent, \"May\"" };
    expect(parseUndoOffer(encodeUndoOffer(offer))).toEqual(offer);
  });

  it("ignores a missing, damaged or wrong shaped cookie", () => {
    expect(parseUndoOffer(undefined)).toBeNull();
    expect(parseUndoOffer("%E0%A4%A")).toBeNull();
    expect(parseUndoOffer(encodeURIComponent(JSON.stringify({ id: "1", message: "x" })))).toBeNull();
    expect(parseUndoOffer(encodeURIComponent(JSON.stringify({ id: 0, message: "x" })))).toBeNull();
  });
});
