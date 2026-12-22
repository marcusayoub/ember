import { redirect } from "next/navigation";
import { copy } from "@/copy";
import { Panel } from "@/components/ui";
import { isSetUp } from "@/server/auth";
import { getDb } from "@/server/db";
import { hasSession } from "@/server/session";
import { LoginForm } from "../AuthForms";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if (!isSetUp(getDb())) redirect("/setup");
  if (await hasSession()) redirect("/habits");
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 p-6">
      <div>
        <p className="label text-muted">{copy.app.name}</p>
        <h1 className="heading text-display font-extrabold">{copy.auth.loginTitle}</h1>
      </div>
      <Panel>
        <LoginForm />
      </Panel>
    </main>
  );
}
