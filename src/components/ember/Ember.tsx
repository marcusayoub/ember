import Image from "next/image";
import { cx } from "@/components/ui";
import { EMBER_STATES, type EmberState, emberState } from "@/domain/ember";

/** How bright the glow behind Ember is in each state. Never 0, so the dark charcoal always stands apart from a dark background. */
const GLOW: Record<EmberState, number> = { sleepy: 0.45, warm: 0.6, glowing: 0.8, blazing: 1 };

/**
 * Ember, the app's character, at a heat from 0 to 100. The four drawings (public/images/ember-*.png) are lined up
 * on the same 1024 px square, so they sit stacked at one size and position and the current state fades in over the
 * last. Ember breathes slowly and the glow behind it flickers softly; `busy` quickens both, for while the assistant
 * works. Reduced motion stops the movement (globals.css). Decoration only: whatever holds it names it.
 * `size` is the square box, in px or any CSS length; Ember itself is about 90% of the box tall and half as wide.
 * With a CSS length, pass `sizes` too (the box's width for picking an image size, such as "70vh").
 */
export function Ember({
  heat,
  size,
  sizes,
  busy = false,
  className,
  ref,
}: {
  heat: number;
  size: number | string;
  sizes?: string;
  busy?: boolean;
  className?: string;
  ref?: React.Ref<HTMLSpanElement>;
}) {
  const state = emberState(heat);
  return (
    <span
      ref={ref}
      aria-hidden="true"
      data-state={state}
      className={cx("ember", busy && "ember-busy", className)}
      style={{ width: size, height: size, ["--ember-glow" as string]: GLOW[state] }}
    >
      <span className="ember-glow" />
      <span className="ember-body">
        {EMBER_STATES.map((s) => (
          <Image
            key={s}
            src={`/images/ember-${s}.png`}
            alt=""
            width={1024}
            height={1024}
            sizes={sizes ?? (typeof size === "number" ? `${size}px` : "100vw")}
            loading="eager"
            draggable={false}
            className="ember-frame"
            data-on={s === state}
          />
        ))}
      </span>
    </span>
  );
}
