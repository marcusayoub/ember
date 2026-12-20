import { describe, expect, it } from "vitest";
import { isStaleBuildError } from "@/components/shell/ErrorScreen";

describe("stale build detection", () => {
  it("recognises the errors a page from an older build produces", () => {
    const chunk = new Error("Loading chunk 123 failed.");
    chunk.name = "ChunkLoadError";
    expect(isStaleBuildError(chunk)).toBe(true);
    expect(isStaleBuildError(new Error("Failed to find Server Action \"abc\". This request might be from an older or newer deployment."))).toBe(true);
    expect(isStaleBuildError(new TypeError("Failed to fetch dynamically imported module: /_next/static/chunks/x.js"))).toBe(true);
    expect(isStaleBuildError(new TypeError("Importing a module script failed."))).toBe(true);
  });

  it("leaves real faults alone so they are shown, not reloaded", () => {
    expect(isStaleBuildError(new Error("An error occurred in the Server Components render."))).toBe(false);
    expect(isStaleBuildError(new TypeError("Cannot read properties of undefined"))).toBe(false);
    expect(isStaleBuildError("something")).toBe(false);
  });
});
