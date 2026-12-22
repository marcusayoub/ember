"use client";

import { useActionState } from "react";
import { copy } from "@/copy";
import { saveItemAction, updateItemAction, type LibraryFormState } from "@/app/(app)/library/actions";
import { Field, Input, Notice, Select, Textarea } from "@/components/ui";
import { ShinyButton } from "@/components/ui/shiny-button";

type ItemType = "note" | "link" | "highlight" | "pdf";

export interface LibraryFormValues {
  title?: string;
  body?: string;
  url?: string | null;
  source?: string | null;
  author?: string | null;
  comment?: string | null;
  tags?: string[];
  area?: string | null;
  goalId?: number | null;
}

export function LibraryForm({
  type,
  itemId,
  values = {},
  areas,
  goals,
}: {
  type: ItemType;
  itemId?: number;
  values?: LibraryFormValues;
  areas: readonly string[];
  goals: Array<{ id: number; title: string }>;
}) {
  const action = itemId ? updateItemAction.bind(null, itemId) : saveItemAction;
  const [state, formAction, pending] = useActionState<LibraryFormState, FormData>(action, {});
  const editing = Boolean(itemId);
  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="type" value={type} />
      {(type === "note" || type === "pdf" || (editing && type !== "highlight")) && (
        <Field label={copy.library.titleField} htmlFor="lib-title">
          <Input id="lib-title" name="title" required={type === "note" || editing} defaultValue={values.title ?? ""} maxLength={300} />
        </Field>
      )}
      {type === "link" && !editing && (
        <Field label={copy.library.url} htmlFor="lib-url">
          <Input id="lib-url" name="url" type="url" required inputMode="url" placeholder={copy.library.urlPlaceholder} defaultValue={values.url ?? ""} />
        </Field>
      )}
      {type === "note" && (
        <Field label={copy.library.body} htmlFor="lib-body">
          <Textarea id="lib-body" name="body" rows={8} defaultValue={values.body ?? ""} />
        </Field>
      )}
      {type === "highlight" && (
        <>
          {editing && <input type="hidden" name="title" value={values.title ?? ""} />}
          <Field label={copy.library.quote} htmlFor="lib-quote">
            <Textarea id="lib-quote" name="body" rows={4} required defaultValue={values.body ?? ""} />
          </Field>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label={copy.library.book} htmlFor="lib-book">
              <Input id="lib-book" name="source" defaultValue={values.source ?? ""} />
            </Field>
            <Field label={copy.library.author} htmlFor="lib-author">
              <Input id="lib-author" name="author" defaultValue={values.author ?? ""} />
            </Field>
          </div>
        </>
      )}
      {type === "pdf" && !editing && (
        <Field label={copy.library.file} htmlFor="lib-file">
          <input id="lib-file" name="file" type="file" accept="application/pdf,.pdf" required className="block w-full text-small text-text file:mr-3 file:h-11 file:rounded-pill file:border file:border-line file:bg-surface file:px-4 file:text-text" />
        </Field>
      )}
      {type === "pdf" && (
        <Field label={copy.library.course} htmlFor="lib-course">
          <Input id="lib-course" name="source" defaultValue={values.source ?? ""} />
        </Field>
      )}
      {(type === "link" || type === "highlight") && (
        <Field label={type === "link" ? copy.library.reason : copy.library.comment} htmlFor="lib-comment">
          <Textarea id="lib-comment" name="comment" rows={2} defaultValue={values.comment ?? ""} />
        </Field>
      )}
      <Field label={copy.library.tags} htmlFor="lib-tags">
        <Input id="lib-tags" name="tags" defaultValue={(values.tags ?? []).join(", ")} />
      </Field>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label={copy.library.area} htmlFor="lib-area">
          <Select id="lib-area" name="area" defaultValue={values.area ?? ""}>
            <option value="">{copy.library.noArea}</option>
            {areas.map((a) => (
              <option key={a} value={a}>
                {copy.areas[a as keyof typeof copy.areas] ?? a}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={copy.library.goal} htmlFor="lib-goal">
          <Select id="lib-goal" name="goalId" defaultValue={values.goalId ? String(values.goalId) : ""}>
            <option value="">{copy.library.noGoal}</option>
            {goals.map((g) => (
              <option key={g.id} value={g.id}>
                {g.title}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      {state.error && <Notice tone="alert">{state.error}</Notice>}
      <ShinyButton type="submit" disabled={pending}>
        {pending ? copy.app.saving : copy.library.saveItem}
      </ShinyButton>
    </form>
  );
}
