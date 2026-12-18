import { describe, expect, it } from "vitest";
import { cleanAgentText, findBannedCharacters } from "@/domain/textClean";

describe("agent text cleaning", () => {
  it("removes dashes used as separators", () => {
    expect(cleanAgentText("Saved your run — nice work")).toBe("Saved your run, nice work");
    expect(cleanAgentText("Reading – 20 pages")).toBe("Reading, 20 pages");
    expect(cleanAgentText("Bench - 3 sets")).toBe("Bench, 3 sets");
  });

  it("writes number ranges with to", () => {
    expect(cleanAgentText("Free 8–10 and 14-16")).toBe("Free 8 to 10 and 14 to 16");
  });

  it("writes negative change as down", () => {
    expect(cleanAgentText("HRV changed by -3 ms")).toBe("HRV changed by down 3 ms");
  });

  it("replaces hyphens inside words", () => {
    expect(cleanAgentText("Your follow-up check-in")).toBe("Your follow up check in");
  });

  it("removes bullets, list markers and markdown emphasis", () => {
    expect(cleanAgentText("Saved:\n- Run\n* Reading\n• Bench\n1. Squat")).toBe("Saved:\nRun\nReading\nBench\nSquat");
    expect(cleanAgentText("**Bold** and `code`")).toBe("Bold and code");
  });

  it("removes ellipses and middle dots", () => {
    expect(cleanAgentText("Thinking… done")).toBe("Thinking done");
    expect(cleanAgentText("Wait... ok")).toBe("Wait ok");
    expect(cleanAgentText("Run · Read")).toBe("Run, Read");
  });

  it("puts each sentence on its own line without closing full stops", () => {
    expect(cleanAgentText("Saved your run. Logged 20 pages. Anything else?")).toBe("Saved your run\nLogged 20 pages\nAnything else?");
  });

  it("keeps decimal points", () => {
    expect(cleanAgentText("Strain was 12.5 today.")).toBe("Strain was 12.5 today");
  });

  it("writes ISO dates in the app's date format", () => {
    expect(cleanAgentText("Moved to 2026-12-21.")).toBe("Moved to 21 Dec 2026");
  });

  it("leaves web addresses, email addresses and library links alone", () => {
    expect(cleanAgentText("See https://example.com/a-b?x=1-2 and [Deep work](/library/12). Mail me@my-site.com.")).toBe(
      "See https://example.com/a-b?x=1-2 and [Deep work](/library/12)\nMail me@my-site.com",
    );
  });

  it("produces text with no banned characters", () => {
    const messy = "Done — 3–5 sets… • middle · dot - end. Next...";
    expect(findBannedCharacters(cleanAgentText(messy))).toEqual([]);
  });
});

describe("banned character finder", () => {
  it("flags dashes, bullets, ellipses and dots", () => {
    expect(findBannedCharacters("a — b")).toContain("—");
    expect(findBannedCharacters("a – b")).toContain("–");
    expect(findBannedCharacters("a - b")).toContain("-");
    expect(findBannedCharacters("a • b")).toContain("•");
    expect(findBannedCharacters("a · b")).toContain("·");
    expect(findBannedCharacters("a…")).toContain("…");
    expect(findBannedCharacters("a...")).toContain("...");
    expect(findBannedCharacters("Done.")).toContain("closing full stop");
  });

  it("allows decimal points, addresses and percent signs", () => {
    expect(findBannedCharacters("Strain 12.5, 62%")).toEqual([]);
    expect(findBannedCharacters("https://example.com/a-b")).toEqual([]);
  });
});
