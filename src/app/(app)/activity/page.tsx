import { copy } from "@/copy";
import { PageTitle } from "@/components/ui";

export default function Page() {
  return <PageTitle>{copy.activity.title}</PageTitle>;
}
