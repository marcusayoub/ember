import { describe, expect, it } from "vitest";
import { clampHeat, emberHeat, emberState } from "@/domain/ember";

describe("emberState", () => {
  it("splits heat into the four bands at their edges", () => {
    expect(emberState(0)).toBe("sleepy");
    expect(emberState(30)).toBe("sleepy");
    expect(emberState(31)).toBe("warm");
    expect(emberState(65)).toBe("warm");
    expect(emberState(66)).toBe("glowing");
    expect(emberState(90)).toBe("glowing");
    expect(emberState(91)).toBe("blazing");
    expect(emberState(100)).toBe("blazing");
  });

  it("rounds and clamps odd input", () => {
    expect(emberState(30.4)).toBe("sleepy");
    expect(emberState(30.6)).toBe("warm");
    expect(emberState(-20)).toBe("sleepy");
    expect(emberState(250)).toBe("blazing");
    expect(clampHeat(Number.NaN)).toBe(0);
  });
});

const day = (date: string, pct: number | null) => ({ date, pct });

describe("emberHeat", () => {
  const today = "2026-12-22";

  it("weighs the previous 6 days at 60% and today at 40%", () => {
    const days = [
      day("2026-12-16", 100), day("2026-12-17", 50), day("2026-12-18", 50),
      day("2026-12-19", 100), day("2026-12-20", 50), day("2026-12-21", 50), day(today, 25),
    ];
    // history mean 400/6 = 66.67; 0.6 × 66.67 + 0.4 × 25 = 50
    expect(emberHeat(days, today)).toBe(50);
  });

  it("only looks at the 6 days before today", () => {
    const days = [day("2026-12-10", 0), day("2026-12-15", 0), ...["16", "17", "18", "19", "20", "21"].map((d) => day(`2026-12-${d}`, 100)), day(today, 100)];
    expect(emberHeat(days, today)).toBe(100);
  });

  it("averages the earlier days that exist when there are fewer than 6", () => {
    expect(emberHeat([day("2026-12-21", 80), day(today, 30)], today)).toBe(60);
  });

  it("skips earlier days with nothing due", () => {
    expect(emberHeat([day("2026-12-20", null), day("2026-12-21", 100), day(today, 0)], today)).toBe(60);
  });

  it("uses today alone with no history yet", () => {
    expect(emberHeat([day(today, 40)], today)).toBe(40);
  });

  it("uses the history alone when nothing is due today", () => {
    expect(emberHeat([day("2026-12-20", 70), day("2026-12-21", 90), day(today, null)], today)).toBe(80);
  });

  it("is 0 when nothing was ever due", () => {
    expect(emberHeat([], today)).toBe(0);
    expect(emberHeat([day(today, null)], today)).toBe(0);
  });
});
