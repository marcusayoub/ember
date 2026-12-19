import { eq } from "drizzle-orm";
import { addDays } from "@/domain/dates";
import { makeCtx } from "../clock";
import type { Db } from "../db";
import { goals, libraryItems } from "../db/schema";
import { createLibraryItem } from "../services/library";
import { savePdf } from "../services/libraryIngest";
import { makeTextPdf } from "./pdf";

/** Demo library: notes, links with their saved text, highlights and one generated PDF. Runs after seedDemo. */
export async function seedDemoLibrary(db: Db, now: Date): Promise<void> {
  const ctx = makeCtx(db, now);
  const allGoals = db.select().from(goals).all();
  const goalFor = (area: string) => allGoals.find((g) => g.area === area)?.id ?? null;
  const g0 = goalFor("Entrepreneurship");
  const g1 = goalFor("Academic");
  const g2 = goalFor("Physical");

  const items: Array<Parameters<typeof createLibraryItem>[1]> = [
    { type: "note", title: "Deep work blocks", body: "Two hour blocks before noon produce most of my best work.\nPhone in another room. One task per block.", tags: ["focus", "work"], area: "Entrepreneurship", goalId: g0 },
    { type: "note", title: "Easy runs stay easy", body: "If I can't talk in full sentences, I'm going too fast.\nMost weekly miles should be conversational.", tags: ["running"], area: "Physical", goalId: g2 },
    { type: "note", title: "Pricing lesson from the first client", body: "Quote a project price, not hours. The client cared about the outcome and the deadline.", tags: ["business", "pricing"], area: "Entrepreneurship", goalId: g0 },
    { type: "note", title: "Morning prayer routine", body: "Short and daily beats long and occasional. Same place, same time, before the phone.", tags: ["routine"], area: "Spiritual" },
    { type: "note", title: "Statistics exam strategy", body: "Do the past papers under time pressure. Review every mistake the same day.", tags: ["study", "statistics"], area: "Academic", goalId: g1 },
    {
      type: "link",
      title: "How spaced repetition works",
      url: "https://en.wikipedia.org/wiki/Spaced_repetition",
      source: "Wikipedia",
      comment: "Use it for statistics formulas",
      body: "Spaced repetition is an evidence based learning technique in which new and more difficult material is reviewed more often, while older and less difficult material is reviewed less often. The spacing effect shows that learning is greater when studying is spread out over time.",
      tags: ["study", "memory"],
      area: "Academic",
      goalId: g1,
    },
    {
      type: "link",
      title: "Sleep and athletic recovery",
      url: "https://en.wikipedia.org/wiki/Sleep_and_learning",
      source: "Wikipedia",
      comment: "Why sleep matters for training and study",
      body: "Sleep supports memory consolidation and physical recovery. Shortened sleep reduces performance on attention tasks and slows recovery after hard training.",
      tags: ["sleep", "recovery"],
      area: "Physical",
    },
    { type: "highlight", title: "Atomic habits", source: "Atomic Habits", author: "James Clear", body: "You do not rise to the level of your goals. You fall to the level of your systems.", comment: "Why the habit list matters more than the goal list", tags: ["habits"] },
    { type: "highlight", title: "Deep Work", source: "Deep Work", author: "Cal Newport", body: "Clarity about what matters provides clarity about what does not.", tags: ["focus"], area: "Entrepreneurship" },
    { type: "highlight", title: "Meditations", source: "Meditations", author: "Marcus Aurelius", body: "You have power over your mind, not outside events. Realize this, and you will find strength.", tags: ["mindset"], area: "Spiritual" },
  ];
  items.forEach((it, i) => {
    const row = createLibraryItem(ctx, it);
    // Spread creation dates so the list and resurfacing look lived in.
    db.update(libraryItems).set({ createdAt: `${addDays(ctx.today, -(60 - i * 5))}T09:00:00.000Z` }).where(eq(libraryItems.id, row.id)).run();
  });

  const pdf = makeTextPdf([
    ["Statistics module 3: hypothesis testing", "", "A hypothesis test compares a null hypothesis with an alternative.", "The p value is the probability of data at least this extreme if the null is true."],
    ["Type I and Type II errors", "", "A Type I error rejects a true null hypothesis.", "A Type II error fails to reject a false null hypothesis.", "Power is one minus the Type II error rate."],
    ["Confidence intervals", "", "A 95 percent confidence interval would contain the true value in 95 of 100 repeated samples.", "Wider intervals come from smaller samples or more variation."],
  ]);
  await savePdf(ctx, pdf, { title: "Hypothesis testing lecture notes", course: "Statistics", tags: ["statistics", "lecture"], area: "Academic", goalId: g1 });
}
