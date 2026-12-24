"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { copy } from "@/copy";
import { Button, Field, Textarea, cx } from "@/components/ui";
import { useToast } from "@/components/ui/Toast";
import type { ListFormat, TryReview as Review } from "@/domain/listFormats";
import { finishTryAction } from "@/app/(app)/tasks/formats/actions";

const FEELINGS = ["good", "okay", "hard"] as const;
const show = (n: number | null) => (n === null ? copy.formats.reviewNone : String(n));

/**
 * The end of a 7 day try: plain numbers from code for the try and the week before, an honest line that one week is
 * too short to judge, how it felt, and Keep, Go back or Try another. It never says one format is better.
 */
export function TryReview({ format, previous, review }: { format: ListFormat; previous: ListFormat; review: Review }) {
  const [feeling, setFeeling] = useState<(typeof FEELINGS)[number] | null>(null);
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  const toast = useToast();
  const router = useRouter();
  const name = copy.formats.names[format];
  const finish = (decision: "keep" | "back" | "another") =>
    start(async () => {
      if (!feeling) return;
      const r = await finishTryAction({ feeling, note, decision }).catch(() => ({ error: copy.app.saveFailed }));
      if (r.error) toast({ message: r.error, tone: "alert" });
      else if (decision === "another") router.push("/tasks/formats");
    });
  return (
    <section id="try-review" aria-labelledby="try-review-heading" className="flex scroll-mt-4 flex-col gap-3 rounded-2xl border border-accent bg-[#2a1209] p-3">
      <h2 id="try-review-heading" className="text-body font-semibold text-[#ffe9d9]">
        {copy.formats.reviewTitle(name)}
      </h2>
      <table className="w-full text-small">
        <thead>
          <tr className="text-muted">
            <th scope="col" className="py-1 text-left font-normal">
              <span className="sr-only">{copy.formats.reviewTitle(name)}</span>
            </th>
            <th scope="col" className="py-1 text-right font-normal">
              {copy.formats.reviewDuring}
            </th>
            <th scope="col" className="py-1 text-right font-normal">
              {copy.formats.reviewBefore}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr className="border-t border-line/40">
            <th scope="row" className="py-1.5 text-left font-medium">
              {copy.formats.reviewDone}
            </th>
            <td className="py-1.5 text-right">{show(review.during.done)}</td>
            <td className="py-1.5 text-right">{show(review.before.done)}</td>
          </tr>
          <tr className="border-t border-line/40">
            <th scope="row" className="py-1.5 text-left font-medium">
              {copy.formats.reviewPlaced}
            </th>
            <td className="py-1.5 text-right">{show(review.during.placedDays)}</td>
            <td className="py-1.5 text-right">{show(review.before.placedDays)}</td>
          </tr>
        </tbody>
      </table>
      <div className="flex flex-col gap-1">
        <p className="label text-[#ff9a5c]">{copy.formats.reviewPerDay}</p>
        <ol className="grid grid-cols-7 gap-1 text-center text-small">
          {review.during.donePerDay.map((n, i) => (
            <li key={i} className="flex flex-col rounded-lg bg-bg py-1">
              <span className="text-muted">{i + 1}</span>
              <span className="sr-only">{copy.formats.reviewDayLabel(i + 1)}</span>
              <span>{show(n)}</span>
            </li>
          ))}
        </ol>
      </div>
      <p className="prewrap text-small text-[#ffe9d9]">{copy.formats.reviewEmber}</p>
      <div role="group" aria-label={copy.formats.reviewFeel} className="flex flex-col gap-2">
        <p className="font-medium">{copy.formats.reviewFeel}</p>
        <div className="flex gap-2">
          {FEELINGS.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={feeling === f}
              onClick={() => setFeeling(f)}
              className={cx("min-h-11 flex-1 rounded-pill border px-3 text-small", feeling === f ? "border-accent bg-bg text-text" : "border-line text-muted hover:border-muted")}
            >
              {copy.formats.feelings[f]}
            </button>
          ))}
        </div>
      </div>
      <Field label={copy.formats.reviewNote} htmlFor="try-note">
        <Textarea id="try-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={2} />
      </Field>
      <div className="flex flex-col gap-2">
        <Button variant="primary" disabled={!feeling || pending} onClick={() => finish("keep")}>
          {copy.formats.reviewKeep(name)}
        </Button>
        {previous !== format && (
          <Button variant="secondary" disabled={!feeling || pending} onClick={() => finish("back")}>
            {copy.formats.reviewBack(copy.formats.names[previous])}
          </Button>
        )}
        <Button variant="secondary" disabled={!feeling || pending} onClick={() => finish("another")}>
          {copy.formats.reviewAnother}
        </Button>
      </div>
    </section>
  );
}
