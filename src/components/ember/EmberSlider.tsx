"use client";

import { useId, useState } from "react";
import { copy } from "@/copy";
import { emberOnFire, emberState } from "@/domain/ember";
import { Ember } from "./Ember";

/** The campfire Ember driven by a heat slider, to see each look and the fire at 100. Changes nothing saved. */
export function EmberSlider({ start }: { start: number }) {
  const [heat, setHeat] = useState(start);
  const id = useId();
  // Heat 100 is on fire, as on the Ember page.
  const onFire = emberOnFire({ heat, due: 0, left: 0 });
  const stateName = onFire ? copy.ember.onFire : copy.ember.states[emberState(heat)];
  return (
    <div className="flex flex-col items-center gap-4">
      <Ember variant="campfire" live heat={heat} onFire={onFire} size={200} onTap={() => {}} tapLabel={copy.emberPage.tap} />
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
