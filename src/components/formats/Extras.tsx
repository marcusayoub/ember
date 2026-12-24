"use client";

import { useState, useTransition } from "react";
import { copy } from "@/copy";
import { Button, Field, Input, Select, cx } from "@/components/ui";
import { useToast } from "@/components/ui/Toast";
import { type TaskItem, useTaskActions } from "@/components/tasks/TaskList";
import { setExtraAction, setHardestAction, setToBeAction } from "@/app/(app)/tasks/formats/actions";
import { FormatCard } from "./FormatBoard";

function useSave() {
  const [pending, start] = useTransition();
  const toast = useToast();
  const save = (fn: () => Promise<{ error?: string }>, after?: () => void) =>
    start(async () => {
      const r = await fn().catch(() => ({ error: copy.app.saveFailed }));
      if (r.error) toast({ message: r.error, tone: "alert" });
      else after?.();
    });
  return { pending, save };
}

/** Turn it on or Turn it off, under an extra's tutorial. */
export function ExtraToggle({ extra, on }: { extra: "toBe" | "hardest"; on: boolean }) {
  const { pending, save } = useSave();
  return (
    <div className="flex flex-col gap-2">
      {on && <p className="prewrap text-small text-muted">{copy.formats.extraIsOn}</p>}
      <Button variant={on ? "secondary" : "primary"} className="min-h-[50px]" disabled={pending} onClick={() => save(() => setExtraAction(extra, !on))}>
        {on ? copy.formats.extraOff : copy.formats.extraOn}
      </Button>
    </div>
  );
}

/** To be: who the user wants to be today, kept at the top of Tasks all day. */
export function ToBeCard({ words }: { words: string | null }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(words ?? "");
  const { pending, save } = useSave();
  if (words && !editing) {
    return (
      <div className="fmt-res-card">
        <p className="label text-[#ff9a5c]">{copy.formats.toBeLabel}</p>
        <p className="text-body text-[#ffe9d9]">{words}</p>
        <div className="flex items-center justify-between gap-2">
          <p className="text-small text-muted">{copy.formats.toBeNext}</p>
          <Button variant="ghost" onClick={() => setEditing(true)}>
            {copy.formats.change}
          </Button>
        </div>
      </div>
    );
  }
  return (
    <form
      className="fmt-res-card gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (value.trim()) save(() => setToBeAction(value), () => setEditing(false));
      }}
    >
      <Field label={copy.formats.toBeField} htmlFor="to-be">
        <div className="flex gap-2">
          <Input id="to-be" value={value} onChange={(e) => setValue(e.target.value)} placeholder={copy.formats.toBePlaceholder} maxLength={80} required />
          <Button type="submit" variant="primary" disabled={pending || !value.trim()}>
            {copy.formats.save}
          </Button>
        </div>
      </Field>
    </form>
  );
}

/** Hardest first: the task being avoided, first and large above any format, with a celebration when it is done. */
export function HardestCard({ task, options }: { task: TaskItem | null; options: { id: number; title: string }[] }) {
  const [editing, setEditing] = useState(false);
  const [choice, setChoice] = useState(String(options[0]?.id ?? ""));
  const { pending, save } = useSave();
  const list = useTaskActions(task ? [task] : []);
  const t = list.items[0] ?? null;

  if (t && !editing) {
    return (
      <section aria-labelledby="hardest-heading" className="flex flex-col gap-2">
        <h3 id="hardest-heading" className="flex items-center justify-between gap-2">
          <span className="label text-accent">{copy.formats.hardestLabel}</span>
          <Button variant="ghost" onClick={() => setEditing(true)}>
            {copy.formats.change}
          </Button>
        </h3>
        <div className={cx(t.done && "fmt-celebrate rounded-xl")}>
          <FormatCard t={t} big glow={!t.done} onTick={() => list.setDone(t, !t.done)} />
        </div>
        <p className="prewrap text-small text-[#ff9a5c]" aria-live="polite">
          {t.done ? copy.formats.hardestDone : ""}
        </p>
      </section>
    );
  }
  if (options.length === 0) return <p className="text-small text-muted">{copy.formats.hardestNone}</p>;
  return (
    <form
      className="flex flex-col gap-2 rounded-2xl border border-accent bg-[#2a1209] p-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (choice) save(() => setHardestAction(Number(choice)), () => setEditing(false));
      }}
    >
      <p className="prewrap text-body font-medium text-[#ffe9d9]">{copy.formats.hardestAsk}</p>
      <Field label={copy.formats.hardestField} htmlFor="hardest-task">
        <Select id="hardest-task" value={choice} onChange={(e) => setChoice(e.target.value)}>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.title}
            </option>
          ))}
        </Select>
      </Field>
      <Button type="submit" variant="primary" disabled={pending || !choice}>
        {copy.formats.hardestChoose}
      </Button>
    </form>
  );
}
