import { redirect } from "next/navigation";
import { copy } from "@/copy";
import { Panel } from "@/components/ui";
import { isSetUp } from "@/server/auth";
import { getDb } from "@/server/db";
import { SetupForm } from "../AuthForms";

export const dynamic = "force-dynamic";

export default function SetupPage() {
  if (isSetUp(getDb())) redirect("/login");
  const zones = Intl.supportedValuesOf("timeZone");
  if (!zones.includes("UTC")) zones.unshift("UTC");
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 p-6">
      <div>
        <p className="label text-muted">{copy.app.name}</p>
        <h1 className="heading text-display font-extrabold">{copy.auth.setupTitle}</h1>
      </div>
      <p className="prewrap text-muted">{copy.auth.setupIntro}</p>
      <Panel>
        <SetupForm zones={zones} />
      </Panel>
    </main>
  );
}
