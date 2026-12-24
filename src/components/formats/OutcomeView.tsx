"use client";

import { useState, useTransition } from "react";
import { copy } from "@/copy";
import { Button, Field, Input, Textarea, cx } from "@/components/ui";
import { useToast } from "@/components/ui/Toast";
import { type TaskItem, TaskList, useTaskActions } from "@/components/tasks/TaskList";
import { setOutcomeAction } from "@/app/(app)/tasks/formats/actions";
import { FormatCard, type BoardSection } from "./FormatBoard";

export interface OutcomeData {
  plan: { outcome: string | null; why: string | null; goalId: number | null } | null;
  goals: { id: number; title: string; why: string }[];
  suggestedGoalId: number | null;
}

/**
 * The Outcome list: today's result and why at the top, then the actions chosen for it, glowing, then everything
 * else, with tasks linked to the chosen goal first. The result is saved for today only and never changes the goal.
 */
export function OutcomeView({
  data,
  actions,
  rest,
  move,
}: {
  data: OutcomeData;
  actions: BoardSection;
  rest: BoardSection;
  move: (t: TaskItem) => React.ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  const outcome = data.plan?.outcome ?? null;
  const goal = data.goals.find((g) => g.id === data.plan?.goalId) ?? null;
  const list = useTaskActions(actions.tasks);
  const linked = goal ? rest.tasks.filter((t) => t.goalId === goal.id) : [];
  const others = goal ? rest.tasks.filter((t) => t.goalId !== goal.id) : rest.tasks;

  return (
    <div className="flex flex-col gap-5">
      {outcome && !editing ? (
        <div className="flex flex-col gap-2">
          <div className="fmt-res-card">
            <p className="label text-[#ff9a5c]">{copy.formats.tutorial.result}</p>
            <p className="text-body text-[#ffe9d9]">{outcome}</p>
            {goal && goal.title !== outcome && <p className="text-small text-muted">{copy.formats.outcomeFromGoal(goal.title)}</p>}
          </div>
          <div className="fmt-res-card">
            <p className="label text-[#ff9a5c]">{copy.formats.tutorial.why}</p>
            <p className={cx("prewrap text-body", data.plan?.why ? "text-[#ffe9d9]" : "text-muted")}>{data.plan?.why || copy.formats.outcomeNoWhy}</p>
          </div>
          <Button variant="ghost" className="self-end" onClick={() => setEditing(true)}>
            {copy.formats.outcomeChange}
          </Button>
        </div>
      ) : (
        <OutcomeChooser data={data} onDone={() => setEditing(false)} />
      )}

      <section aria-labelledby="spot-action" className="flex flex-col gap-2">
        <h3 id="spot-action" className="flex items-center justify-between gap-2">
          <span className="label text-accent">{copy.formats.spots.outcome?.action}</span>
          <span className="text-small text-muted">{copy.formats.sectionCount(list.items.length)}</span>
        </h3>
        {list.items.length === 0 && <p className="prewrap text-small text-muted">{copy.formats.emptySpot}</p>}
        <ul className="flex flex-col gap-2">
          {list.items.map((t) => (
            <li key={t.id}>
              <FormatCard t={t} glow={!t.done} onTick={() => list.setDone(t, !t.done)} extra={move(t)} />
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="spot-unplaced" className="flex flex-col gap-2">
        <h3 id="spot-unplaced" className="flex items-center justify-between gap-2">
          <span className="label text-accent">{copy.formats.spots.outcome?.unplaced}</span>
          <span className="text-small text-muted">{copy.formats.sectionCount(rest.tasks.length)}</span>
        </h3>
        {goal && linked.length > 0 && (
          <>
            <p className="text-small text-muted">{copy.formats.outcomeLinked(goal.title)}</p>
            <TaskList tasks={linked} showAdd={false} rowExtra={move} emptyText="" />
            <p className="mt-2 text-small text-muted">{copy.formats.outcomeRest}</p>
          </>
        )}
        <TaskList tasks={others} rowExtra={move} emptyText={rest.tasks.length || actions.tasks.length ? "" : copy.home.noTasks} />
      </section>
    </div>
  );
}

function OutcomeChooser({ data, onDone }: { data: OutcomeData; onDone: () => void }) {
  const [pending, start] = useTransition();
  const toast = useToast();
  const [outcome, setOutcome] = useState(data.plan?.outcome ?? "");
  const [why, setWhy] = useState(data.plan?.why ?? "");
  const save = (input: { outcome: string; outcomeWhy: string; goalId: number | null }) =>
    start(async () => {
      const r = await setOutcomeAction(input).catch(() => ({ error: copy.app.saveFailed }));
      if (r.error) toast({ message: r.error, tone: "alert" });
      else onDone();
    });
  const goals = [...data.goals].sort((a, b) => Number(b.id === data.suggestedGoalId) - Number(a.id === data.suggestedGoalId));
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-accent bg-[#2a1209] p-3">
      <p className="text-body font-medium text-[#ffe9d9]">{copy.formats.outcomeAsk}</p>
      {goals.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="label text-[#ff9a5c]">{copy.formats.outcomeFromGoals}</p>
          <ul className="flex flex-col gap-2">
            {goals.map((g) => (
              <li key={g.id}>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => save({ outcome: g.title, outcomeWhy: g.why, goalId: g.id })}
                  className={cx(
                    "flex min-h-12 w-full flex-col items-start justify-center gap-0.5 rounded-xl border px-3 py-2 text-left hover:border-muted disabled:opacity-50",
                    g.id === data.suggestedGoalId ? "border-accent bg-bg" : "border-line bg-bg",
                  )}
                >
                  <span className="font-medium text-text">{g.title}</span>
                  {g.why && <span className="prewrap text-small text-muted">{g.why}</span>}
                  {g.id === data.suggestedGoalId && <span className="label text-accent">{copy.formats.outcomeSuggested}</span>}
                </button>
              </li>
            ))}
          </ul>
          <p className="label mt-1 text-[#ff9a5c]">{copy.formats.outcomeOwn}</p>
        </div>
      )}
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (outcome.trim()) save({ outcome, outcomeWhy: why, goalId: null });
        }}
      >
        <Field label={copy.formats.outcomeField} htmlFor="outcome-result">
          <Input id="outcome-result" value={outcome} onChange={(e) => setOutcome(e.target.value)} maxLength={200} required />
        </Field>
        <Field label={copy.formats.outcomeWhyField} htmlFor="outcome-why">
          <Textarea id="outcome-why" value={why} onChange={(e) => setWhy(e.target.value)} maxLength={400} rows={2} />
        </Field>
        <Button type="submit" variant="primary" disabled={pending || !outcome.trim()}>
          {copy.formats.outcomeSave}
        </Button>
      </form>
    </div>
  );
}
