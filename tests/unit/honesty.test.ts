import { describe, expect, it } from "vitest";
import { falseClaims, isClaim, withoutClaims } from "@/domain/honesty";

describe("claims of a change", () => {
  it.each([
    "Added call mom to today",
    "Logged 20 pages of reading",
    "I've moved the quiz to Friday",
    "I have checked off morning prayer",
    "I just logged your run",
    "Your tasks have been moved to tomorrow",
    "Run is now done",
    "Email Kayla was added to Entrepreneurship",
    "Done, deleted the groceries task",
    "You're all set",
  ])("finds %j", (s) => {
    expect(isClaim(s)).toBe(true);
  });

  it.each([
    "Reading was logged on 71 days, but its streak is 0 right now",
    '"File expense receipts" has been put off 4 times',
    "You finished 13 tasks from 10 to 16 Dec 2026",
    "Bench was moved 2 times this month",
    "I've put up a card to move your 5 open tasks to tomorrow",
    "I can clear things one at a time here, such as tasks, habits or saved workouts",
    "Deleting it needs your confirmation",
    "Which one should I mark done?",
    "I could not find a habit called flying lessons, so nothing was logged",
    "I didn't add anything",
    "Tap Confirm and I will delete it",
    "Your morning prayer streak is 69 days",
    "It only goes on your calendar once you approve it in the app",
    "These are the streaks and the logged day counts I can see",
    "I proposed a one hour block, it isn't on your calendar until you approve it",
  ])("does not flag %j", (s) => {
    expect(isClaim(s)).toBe(false);
  });

  it("lists every claim in a reply", () => {
    expect(falseClaims("Logged your run\nAdded call mom to today\nYour streak is 10 weeks")).toEqual(["Logged your run", "Added call mom to today"]);
  });

  it("takes claims out and keeps the rest as written", () => {
    const r = withoutClaims("Logged your run. Your streak is 10 weeks\nAdded call mom to today\n\nAnything else?");
    expect(r.removed).toEqual(["Logged your run.", "Added call mom to today"]);
    expect(r.reply).toBe("Your streak is 10 weeks\n\nAnything else?");
  });
});
