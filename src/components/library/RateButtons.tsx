"use client";

import { useState, useTransition } from "react";
import { copy } from "@/copy";
import { rateAction } from "@/app/(app)/library/actions";

export function RateButtons({ id }: { id: number }) {
  const [done, setDone] = useState(false);
  const [, start] = useTransition();
  if (done) return <span className="label text-muted">{copy.library.thanks}</span>;
  const rate = (r: "useful" | "less") =>
    start(async () => {
      await rateAction(id, r);
      setDone(true);
    });
  return (
    <div className="-ml-2 flex gap-1 sm:ml-0">
      <button type="button" onClick={() => rate("useful")} className="label h-11 px-2 text-muted hover:text-text">
        {copy.library.useful}
      </button>
      <button type="button" onClick={() => rate("less")} className="label h-11 px-2 text-muted hover:text-text">
        {copy.library.lessOften}
      </button>
    </div>
  );
}
