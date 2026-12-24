import { copy } from "@/copy";
import { Ember } from "@/components/ember/Ember";
import { EmberSlider } from "@/components/ember/EmberSlider";
import { TutorialLineDemo } from "@/components/formats/TutorialLineDemo";
import { Panel, PageTitle, SectionHeading } from "@/components/ui";
import { EMBER_BANDS, EMBER_STATES, emberState } from "@/domain/ember";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { emberStatusFor } from "@/server/services/habits";

/** A look at Ember's four states, a slider to try any heat, and today's real heat. Not in the nav; nothing here saves. */
export default function EmberPreviewPage() {
  const ctx = makeCtx(getDb());
  const { heat, onFire } = emberStatusFor(ctx);
  return (
    <div className="flex flex-col gap-6">
      <PageTitle back={{ href: "/more", label: copy.more.title }}>{copy.emberPreview.title}</PageTitle>
      <p className="prewrap text-body text-muted">{copy.emberPreview.intro}</p>

      <section aria-labelledby="ember-today" className="flex flex-col gap-3">
        <SectionHeading id="ember-today">{copy.emberPreview.todayTitle}</SectionHeading>
        <Panel inner="flex items-center gap-4">
          <Ember variant="button" heat={heat} onFire={onFire} size={96} />
          <div className="flex flex-col gap-1">
            <p className="text-body font-semibold">{copy.emberPreview.today(heat, onFire ? copy.ember.onFire : copy.ember.states[emberState(heat)])}</p>
            <p className="prewrap text-small text-muted">{copy.emberPreview.how}</p>
          </div>
        </Panel>
      </section>

      <section aria-labelledby="ember-states" className="flex flex-col gap-3">
        <SectionHeading id="ember-states">{copy.emberPreview.statesTitle}</SectionHeading>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {EMBER_STATES.map((s) => (
            <li key={s}>
              <Panel inner="flex flex-col items-center gap-2 text-center">
                <Ember variant="still" heat={EMBER_BANDS[s].to} size={120} />
                <span className="text-body font-semibold">{copy.ember.states[s]}</span>
                <span className="text-small text-muted">{copy.emberPreview.range(EMBER_BANDS[s].from, EMBER_BANDS[s].to)}</span>
              </Panel>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="ember-tutorial" className="flex flex-col gap-3">
        <SectionHeading id="ember-tutorial">{copy.emberPreview.tutorialTitle}</SectionHeading>
        <Panel>
          <TutorialLineDemo />
        </Panel>
      </section>

      <section aria-labelledby="ember-try" className="flex flex-col gap-3">
        <SectionHeading id="ember-try">{copy.emberPreview.tryTitle}</SectionHeading>
        <Panel>
          <EmberSlider start={heat} />
        </Panel>
      </section>
    </div>
  );
}
