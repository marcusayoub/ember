import { copy } from "@/copy";
import { StartReview } from "@/components/checkin/StartReview";
import { PageTitle, Panel } from "@/components/ui";

/** The weekly review. Nothing runs until you tap Start; Ember then looks back at the week in the chat. */
export default function ReviewPage() {
  return (
    <div className="flex flex-col gap-4">
      <PageTitle back={{ href: "/more", label: copy.nav.more }}>{copy.review.title}</PageTitle>
      <Panel inner="p-4 space-y-3">
        <p className="prewrap text-body text-text">{copy.review.about}</p>
        <StartReview />
      </Panel>
    </div>
  );
}
