"use client";

import { useId, useState } from "react";
import { copy } from "@/copy";
import { emberState } from "@/domain/ember";
import { Ember } from "./Ember";

/** One large Ember driven by a heat slider, to see each look and the fade between them. Changes nothing saved. */
export function EmberSlider({ start }: { start: number }) {
  const [heat, setHeat] = useState(start);
  const id = useId();
  const stateName = copy.ember.states[emberState(heat)];
  return (
    <div className="flex flex-col items-center gap-4">
      <Ember heat={heat} size={240} />
      <div className="flex w-full max-w-sm flex-col gap-2">
        <div className="flex items-baseline justify-between">
          <label htmlFor={id} className="label text-muted">
            {copy.emberPreview.sliderLabel}
          </label>
          <output htmlFor={id} className="text-body font-semibold tabular-nums">
            {copy.emberPreview.sliderValue(heat, stateName)}
          </output>
        </div>
        <input
          id={id}
          type="range"
          min={0}
          max={100}
          step={1}
          value={heat}
          onChange={(e) => setHeat(Number(e.target.value))}
          aria-valuetext={copy.emberPreview.sliderValue(heat, stateName)}
          className="h-11 w-full accent-accent"
        />
      </div>
    </div>
  );
}
