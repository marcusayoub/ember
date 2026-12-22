import { copy } from "@/copy";
import { CategoryManager } from "@/components/tasks/CategoryManager";
import { PageTitle } from "@/components/ui";
import { makeCtx } from "@/server/clock";
import { getDb } from "@/server/db";
import { categoryTaskCount, listCategories } from "@/server/services/taskCategories";

export const dynamic = "force-dynamic";

export default function ManageCategoriesPage() {
  const ctx = makeCtx(getDb());
  const categories = listCategories(ctx).map((c) => ({ id: c.id, name: c.name, tasks: categoryTaskCount(ctx, c.id) }));
  return (
    <div className="flex flex-col gap-4">
      <PageTitle back={{ href: "/tasks", label: copy.nav.tasks }}>{copy.tasks.categories.title}</PageTitle>
      <p className="prewrap text-small text-muted">{copy.tasks.categories.intro}</p>
      <CategoryManager categories={categories} />
    </div>
  );
}
