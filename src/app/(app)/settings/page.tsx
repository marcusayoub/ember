import { copy } from "@/copy";
import { Button, PageTitle, Panel } from "@/components/ui";
import { getDb } from "@/server/db";
import { getSettings } from "@/server/settings";
import { logoutAction } from "../../(auth)/actions";
import { SettingsForm } from "./SettingsForm";

export default function SettingsPage() {
  const settings = getSettings(getDb());
  const zones = Intl.supportedValuesOf("timeZone");
  if (!zones.includes("UTC")) zones.unshift("UTC");
  return (
    <div className="flex flex-col gap-6">
      <PageTitle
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
    </div>
  );
}
