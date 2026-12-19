import { copy } from "@/copy";
import { Notice, PageTitle, Tag } from "@/components/ui";
import { TrainTabs } from "../TrainTabs";

export const dynamic = "force-dynamic";

export default function HealthPage() {
  return (
    <div className="flex flex-col gap-4">
      <PageTitle action={<Tag>{copy.app.notConnected}</Tag>}>{copy.train.title}</PageTitle>
      <TrainTabs active="health" />
      <Notice>{copy.train.healthSoon}</Notice>
    </div>
  );
}
