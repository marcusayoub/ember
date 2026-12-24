"use client";

import { useRef, useState } from "react";
import { copy } from "@/copy";
import { Button } from "@/components/ui";
import { EmberSays } from "./EmberSays";

/** For the Ember preview page: Ember says a tutorial line about three sample tasks, glowing the one it means. */
export function TutorialLineDemo() {
  const [n, setN] = useState(-1);
  const cards = useRef<Array<HTMLLIElement | null>>([]);
  const lines = copy.emberPreview.tutorialLines;
  const step = Math.max(0, n) % lines.length;
  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-2" aria-hidden="true">
        {copy.emberPreview.tutorialTasks.map((t, i) => (
          <li
            key={t}
            ref={(el) => {
              cards.current[i] = el;
            }}
            className={
              n >= 0 && i === step
                ? "rounded-field border border-accent bg-[#2a1209] px-3 py-2.5 text-body font-semibold shadow-[0_0_16px_rgb(255_106_31/0.35)] transition-colors"
                : "rounded-field border border-line bg-surface px-3 py-2.5 text-body transition-colors"
            }
          >
            {t}
          </li>
        ))}
      </ul>
      {n >= 0 && <EmberSays line={lines[step]!} playKey={n} final={step === lines.length - 1} target={() => cards.current[step] ?? null} />}
      <Button variant="secondary" onClick={() => setN((v) => v + 1)}>
        {copy.emberPreview.tutorialPlay}
      </Button>
    </div>
  );
}
