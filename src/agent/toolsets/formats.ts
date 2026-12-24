// Ember's list format tools. Each calls the same service the Tasks page calls, so Undo and the no-loss rules hold:
// formats only change where tasks sit, never the tasks.
import { z } from "zod";
import { copy } from "@/copy";
import { FORMAT_SPOTS, LIST_FORMATS, UNPLACED, tryDay, type ListFormat, type MarkedFormat } from "@/domain/listFormats";
import type { Ctx } from "@/server/clock";
import {
  formatState,
  placeTask,
  setDayPlan,
  setFormatExtras,
  setListFormat,
  stopTry,
  tryReviewFor,
  unplaceTask,
} from "@/server/services/listFormats";
import { ServiceError, tasksForDate } from "@/server/services/tasks";
import { act, card } from "../cards";
import { defineTool, pick, registerTool, type AgentTool } from "../tools";

const TUTORIAL_KEYS = ["simple", "outcome", "big3", "o135", "six", "blocks", "boxes", "toBe", "hardest"] as const;
type TutorialKey = (typeof TUTORIAL_KEYS)[number];

/** Ways the person may name each format or extra, squashed to letters and digits. */
const ALIASES: Record<TutorialKey, string[]> = {
  simple: ["simplelist", "simple", "normallist", "normal", "default", "categorylist", "bycategory"],
  outcome: ["outcomelist", "outcome", "resultlist", "results"],
  big3: ["big3andquickwins", "big3quickwins", "bigthree", "big3", "quickwins"],
  o135: ["onethreefive", "135", "o135"],
  six: ["sixinorder", "sixtasks", "six", "6inorder"],
  blocks: ["dayblocks", "timeblocks", "timeblocking", "blocks"],
  boxes: ["fourboxes", "4boxes", "urgentimportant", "boxes", "matrix"],
  toBe: ["tobe", "whoiwanttobe"],
  hardest: ["hardestfirst", "hardesttask", "hardest", "avoiding"],
};

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** The format or extra a name means, preferring the longest alias found in it. */
export function resolveFormatName(raw: string, only: readonly TutorialKey[] = TUTORIAL_KEYS): TutorialKey | null {
  const q = squash(raw);
  if (!q) return null;
  let best: { key: TutorialKey; len: number } | null = null;
  for (const key of only) {
    for (const a of ALIASES[key]) {
      if ((q === a || q.includes(a)) && (!best || a.length > best.len)) best = { key, len: a.length };
    }
  }
  return best?.key ?? null;
}

const formatNames = () => LIST_FORMATS.map((f) => copy.formats.names[f]).join(", ");

const todaysTasks = (ctx: Ctx) => tasksForDate(ctx, ctx.today).map((t) => ({ ...t, name: t.title }));

const getListFormat = defineTool({
  name: "get_list_format",
  description:
    "Read how the Tasks page is laid out: the list format in use, the two extras (To be, Hardest first), today's To be words and hardest task, and a running 7 day try. For a try, it gives the try's day and, once it ends, tasks done and days with tasks placed for the try and the 7 days before, worked out in code. Use it for how did my try go.",
  writes: false,
  schema: z.object({}),
  run(_input, { ctx }) {
    const s = formatState(ctx);
    const t = s.activeTry;
    const hardest = s.plan?.hardestTaskId ? tasksForDate(ctx, ctx.today).find((x) => x.id === s.plan?.hardestTaskId) : undefined;
    return {
      data: {
        format: copy.formats.names[s.format],
        extras: { toBe: s.extras.toBe, hardestFirst: s.extras.hardest },
        toBeToday: s.plan?.toBe ?? null,
        hardestToday: hardest?.title ?? null,
        tryRunning: t
          ? {
              format: copy.formats.names[t.format],
              day: tryDay(t.startDate, ctx.today),
              ends: t.endDate,
              before: copy.formats.names[t.previousFormat],
              numbers: tryReviewFor(ctx, t),
              note: "One week is too short to say a format works better. Report the numbers and ask how it felt.",
            }
          : null,
        allFormats: formatNames(),
      },
    };
  },
});

const explainFormat = defineTool({
  name: "explain_format",
  description:
    "Read what a list format or extra is for: its one line, what it is best for and not great for, and the key of its tutorial. After it, reply with a links block holding that tutorial.",
  writes: false,
  schema: z.object({ format: z.string().min(1).max(60).describe("The format or extra as the person named it") }),
  run(input) {
    const key = resolveFormatName(input.format);
    if (!key) return { question: copy.formats.askWhich(formatNames()) };
    return {
      data: {
        name: copy.formats.names[key],
        about: copy.formats.one[key],
        bestFor: copy.formats.best[key],
        notGreatFor: copy.formats.not[key],
        tutorial: key,
        isExtra: key === "toBe" || key === "hardest",
      },
    };
  },
});

const setListFormatTool = defineTool({
  name: "set_list_format",
  description: `Switch the Tasks page to a list format: ${LIST_FORMATS.map((f) => copy.formats.names[f]).join(", ")}. Every format shows the same tasks; nothing is lost. Ends a running 7 day try.`,
  writes: true,
  schema: z.object({ format: z.string().min(1).max(60).describe("The format as the person named it") }),
  run(input, { ctx, writer }) {
    const key = resolveFormatName(input.format, LIST_FORMATS);
    if (!key) return { question: copy.formats.askWhich(formatNames()) };
    const f = key as ListFormat;
    stopTry(ctx, writer);
    setListFormat(ctx, f, writer);
    return { summary: copy.undo.formatSwitched(copy.formats.names[f]), card: card("format", act.formatSwitched, copy.formats.names[f], { href: "/tasks" }) };
  },
});

const setExtrasTool = defineTool({
  name: "set_format_extras",
  description: "Turn the To be or Hardest first extra on or off. Both work with any format.",
  writes: true,
  schema: z.object({ to_be: z.boolean().optional(), hardest_first: z.boolean().optional() }),
  run(input, { ctx, writer }) {
    if (input.to_be === undefined && input.hardest_first === undefined) return { question: copy.formats.askExtra };
    const e = setFormatExtras(ctx, { toBe: input.to_be, hardest: input.hardest_first }, writer);
    const parts = [
      input.to_be !== undefined ? copy.undo.extrasSaved(copy.formats.names.toBe, e.toBe) : null,
      input.hardest_first !== undefined ? copy.undo.extrasSaved(copy.formats.names.hardest, e.hardest) : null,
    ].filter(Boolean) as string[];
    return { summary: parts.join(", "), card: card("format", act.formatExtras, parts.join(", "), { href: "/tasks/formats" }) };
  },
});

const placeTaskTool = defineTool({
  name: "place_task",
  description:
    "Put one of today's tasks in a section of a list format, such as Big 3, Quick wins, Do now or 1 big, or at a time in Day blocks. Use the format in use unless the person names another. Use Not placed yet to take it out. The task itself is not changed.",
  writes: true,
  schema: z.object({
    task: z.string().min(1).max(300).describe("The task as the person named it"),
    section: z.string().min(1).max(60).describe("The section as the person named it"),
    format: z.string().max(60).optional().describe("Only if the person named a format"),
    start: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
      .optional()
      .describe("Day blocks only: HH:MM"),
    minutes: z.number().int().min(5).max(720).optional().describe("Day blocks only"),
  }),
  run(input, { ctx, writer }) {
    const current = formatState(ctx).format;
    const named = input.format ? resolveFormatName(input.format, LIST_FORMATS) : current;
    if (!named) return { question: copy.formats.askWhich(formatNames()) };
    if (named === "simple") return { question: copy.formats.simpleHasNoSections };
    const f = named as MarkedFormat;
    const p = pick("task", input.task, todaysTasks(ctx));
    if ("question" in p) return p;
    const spot = resolveSpot(f, input.section);
    if (!spot) return { question: copy.formats.askSection(sectionNames(f)) };
    const label = copy.formats.spots[f]?.[spot] ?? spot;
    try {
      if (spot === UNPLACED) unplaceTask(ctx, p.item.id, f, writer);
      else placeTask(ctx, { taskId: p.item.id, format: f, spot, startAt: input.start, minutes: input.minutes ?? (input.start ? 30 : undefined) }, writer);
    } catch (e) {
      if (e instanceof ServiceError && e.code === "format_full") return { question: copy.formats.full };
      throw e;
    }
    return {
      summary: copy.undo.taskPlaced(p.item.title, label),
      card: card("task", act.taskPlaced, p.item.title, { id: p.item.id, detail: input.start ? `${label}, ${input.start}` : label }),
    };
  },
});

function sectionNames(f: MarkedFormat): string {
  return [...FORMAT_SPOTS[f].map((s) => copy.formats.spots[f]?.[s.key] ?? s.key), copy.formats.spots[f]?.[UNPLACED] ?? ""].filter(Boolean).join(", ");
}

/** A section by its label or key, loosely: "big three" finds Big 3, "drop" finds Drop. */
function resolveSpot(f: MarkedFormat, raw: string): string | null {
  const q = squash(raw.replace(/three/gi, "3").replace(/\bone\b/gi, "1").replace(/\bfive\b/gi, "5"));
  const spots = [...FORMAT_SPOTS[f].map((s) => s.key), UNPLACED];
  for (const key of spots) {
    const label = squash(copy.formats.spots[f]?.[key] ?? "");
    if (q === squash(key) || (label && (q === label || q.includes(label) || label.includes(q)))) return key;
  }
  if (/notplaced|unplaced|remove|takeout|everythingelse/.test(q)) return UNPLACED;
  return null;
}

const setToBeTool = defineTool({
  name: "set_to_be",
  description: "Save who the person wants to be today, a word or two, for the To be extra. Kept at the top of Tasks for today only.",
  writes: true,
  schema: z.object({ words: z.string().trim().min(1).max(80) }),
  run(input, { ctx, writer }) {
    setDayPlan(ctx, ctx.today, { toBe: input.words }, writer);
    return { summary: copy.undo.toBeSaved, card: card("format", act.toBe, input.words, { href: "/tasks" }) };
  },
});

const setHardestTool = defineTool({
  name: "set_hardest_task",
  description: "Choose the task the person is avoiding today, for the Hardest first extra: it shows first and large on Tasks. The task itself is not changed.",
  writes: true,
  schema: z.object({ task: z.string().min(1).max(300).describe("The task as the person named it") }),
  run(input, { ctx, writer }) {
    const p = pick("task", input.task, todaysTasks(ctx).filter((t) => !t.completedAt));
    if ("question" in p) return p;
    setDayPlan(ctx, ctx.today, { hardestTaskId: p.item.id }, writer);
    return { summary: copy.undo.hardestSaved(p.item.title), card: card("task", act.hardest, p.item.title, { id: p.item.id }) };
  },
});

for (const t of [getListFormat, explainFormat, setListFormatTool, setExtrasTool, placeTaskTool, setToBeTool, setHardestTool]) {
  registerTool(t as unknown as AgentTool);
}
