// Ember's memory tools. A memory is a short lasting fact about the person, shown on What Ember knows.
// Never journal text or health numbers: the runner refuses these tools in a turn that read the journal,
// and remember refuses a health number.
import { z } from "zod";
import { copy } from "@/copy";
import { isHealthNumber } from "@/domain/memory";
import type { Ctx } from "@/server/clock";
import { createMemory, deleteMemory, listMemories, memoryTopic, updateMemory } from "@/server/services/memories";
import { ServiceError } from "@/server/services/tasks";
import { act, card } from "../cards";
import { defineTool, pick, registerTool, type AgentTool, type ToolOutcome } from "../tools";

const text = z.string().min(3).max(200);

function named(ctx: Ctx) {
  return listMemories(ctx).map((m) => ({ ...m, name: m.text }));
}

function memoryError(e: unknown): ToolOutcome {
  if (e instanceof ServiceError && e.code === "memory_exists") return { question: copy.ask.memoryExists };
  if (e instanceof ServiceError && e.code === "memory_full") return { question: copy.ask.memoryFull };
  if (e instanceof z.ZodError) return { question: copy.ask.whatToChange };
  throw e;
}

const remember = defineTool({
  name: "remember",
  description:
    "Keep one short, lasting fact about the person that will help later, such as when they train, how they like to plan or who matters to them. Write it in the third person, plainly, such as Trains before work. Only when they ask you to remember something or say a lasting fact about themselves. Never journal content, health numbers, passing moods or one off plans.",
  writes: true,
  memory: true,
  schema: z.object({ text, topic: memoryTopic.optional() }),
  run(input, { ctx, writer }) {
    if (isHealthNumber(input.text)) return { question: copy.ask.healthMemory };
    try {
      const m = createMemory(ctx, { text: input.text, topic: input.topic, source: "ember" }, writer);
      return { summary: copy.saved.memorySaved(m.text), card: card("memory", act.memorySaved, m.text) };
    } catch (e) {
      return memoryError(e);
    }
  },
});

/** Offers a fact to remember as a card with Accept and Not now; accepting runs remember, so Undo covers it. */
const suggestMemory = defineTool({
  name: "suggest_memory",
  description:
    "Offer one lasting fact to remember, as a card the person accepts with a tap, instead of keeping it straight away. Use it in the evening check in, for something they said that will help later. Same rules as remember: never journal content, health numbers, passing moods or one off plans.",
  writes: true,
  memory: true,
  schema: z.object({ text, topic: memoryTopic.optional() }),
  confirm(input) {
    if (isHealthNumber(input.text)) return { question: copy.ask.healthMemory };
    return { prompt: copy.ember.suggest.memory(input.text), suggestion: true };
  },
  run(input, deps) {
    return remember.run(input, deps);
  },
});

const updateMemoryTool = defineTool({
  name: "update_memory",
  description: "Change one of the things you remember about the person, when they correct it. Name the memory by its words.",
  writes: true,
  memory: true,
  schema: z.object({ memory: z.string().min(1).max(200), text }),
  run(input, { ctx, writer }) {
    if (isHealthNumber(input.text)) return { question: copy.ask.healthMemory };
    const p = pick("memory", input.memory, named(ctx));
    if ("question" in p) return p;
    try {
      const m = updateMemory(ctx, p.item.id, { text: input.text }, writer);
      return { summary: copy.saved.memoryUpdated(m.text), card: card("memory", act.memoryUpdated, m.text) };
    } catch (e) {
      return memoryError(e);
    }
  },
});

const forget = defineTool({
  name: "forget",
  description: "Forget one of the things you remember about the person. They see a confirm card first.",
  writes: true,
  schema: z.object({ memory: z.string().min(1).max(200) }),
  confirm(input, ctx) {
    const p = pick("memory", input.memory, named(ctx));
    if ("question" in p) return p;
    return { prompt: copy.ember.confirm.forget(p.item.text) };
  },
  run(input, { ctx, writer }) {
    const p = pick("memory", input.memory, named(ctx));
    if ("question" in p) return p;
    deleteMemory(ctx, p.item.id, writer);
    return { summary: copy.saved.memoryForgotten(p.item.text), card: card("memory", act.memoryForgotten, p.item.text, { removed: true }) };
  },
});

for (const t of [remember, suggestMemory, updateMemoryTool, forget]) registerTool(t as unknown as AgentTool);
