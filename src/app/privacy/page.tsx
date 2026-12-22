import { copy } from "@/copy";
import { Panel } from "@/components/ui";

export const dynamic = "force-static";

export const metadata = { title: `${copy.privacy.title} | ${copy.app.name}` };

/** Public, so a provider such as Whoop can link to it without signing in. */
export default function PrivacyPage() {
  const t = copy.privacy;
  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col gap-6 p-6">
      <header className="border-b border-line pb-2">
        <p className="label text-muted">{copy.app.name}</p>
        <h1 className="heading text-display font-extrabold">{t.title}</h1>
        <p className="text-small text-muted">{t.updated}</p>
      </header>
      {t.sections.map((s) => (
        <Panel key={s.heading} as="section" inner="flex flex-col gap-2">
          <h2 className="heading text-heading font-bold">{s.heading}</h2>
          <p className="prewrap text-muted">{s.body}</p>
        </Panel>
      ))}
    </main>
  );
}
