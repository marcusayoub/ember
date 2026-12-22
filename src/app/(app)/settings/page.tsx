import { copy } from "@/copy";
import { Button, PageTitle, Panel } from "@/components/ui";
import { PushToggle } from "@/components/shell/PushToggle";
import { getDb } from "@/server/db";
import { env } from "@/server/env";
import { getSettings } from "@/server/settings";
import { logoutAction } from "../../(auth)/actions";
import { SettingsForm } from "./SettingsForm";
import { Connections } from "./Connections";
import { DataPanel } from "./DataPanel";
import { makeCtx } from "@/server/clock";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const settings = getSettings(getDb());
  const zones = Intl.supportedValuesOf("timeZone");
  if (!zones.includes("UTC")) zones.unshift("UTC");
  return (
    <div className="flex flex-col gap-6">
      <PageTitle back={{ href: "/more", label: copy.nav.more }}
        action={
          <form action={logoutAction}>
            <Button type="submit" variant="ghost">
              {copy.auth.signOut}
            </Button>
          </form>
        }
      >
        {copy.settings.title}
      </PageTitle>
      <Panel>
        <SettingsForm settings={settings} zones={zones} />
      </Panel>
      <Panel inner="p-4">
        <Connections ctx={makeCtx(getDb())} />
      </Panel>
      <Panel inner="p-4 space-y-3">
        <h2 className="heading text-h3">{copy.settings.notifications}</h2>
        <PushToggle publicKey={env().vapidPublicKey || null} />
      </Panel>
      <Panel inner="p-4">
        <DataPanel />
      </Panel>
    </div>
  );
}
