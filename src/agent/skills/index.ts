// Skills: short Markdown guides Ember opens only when it needs them, through the open_skill tool. The voice guide is
// always part of the instructions. The files ship with the server (see outputFileTracingIncludes in next.config.ts).
import fs from "node:fs";
import path from "node:path";

/** Where the guides live, from the project root or the standalone server's folder. */
const DIR = path.join(process.cwd(), "src", "agent", "skills");

/** Every skill Ember can open, with the one line the instructions show for it. */
export const SKILLS = {
  habit_coaching: {
    file: "habit-coaching.md",
    about: "Helping with a habit they keep missing, want to start or restart, or feel they are failing at",
  },
  day_planning: {
    file: "day-planning.md",
    about: "Planning their day, or tomorrow: what to do when, as a draft they approve",
  },
  goal_breakdown: {
    file: "goal-breakdown.md",
    about: "Breaking a goal into milestones, first tasks and maybe a weekly habit, as a draft they approve",
  },
  training: {
    file: "training.md",
    about: "Changing a workout when they are sore, tired, short on time or want it lighter or harder, as a draft they approve",
  },
  weekly_review: {
    file: "weekly-review.md",
    about: "Their weekly review: wins, misses and trends from their numbers, one lesson, and a draft focus for next week",
  },
  brain_dump: {
    file: "brain-dump.md",
    about: "One rambling message, often spoken, with several things to sort into tasks, habits, goals and calendar time",
  },
  list_formats: {
    file: "list-formats.md",
    about: "The Tasks page list formats and extras: explaining one, helping choose, switching, placing tasks, or how a 7 day try went",
  },
} as const;

export type SkillName = keyof typeof SKILLS;
export const SKILL_NAMES = Object.keys(SKILLS) as [SkillName, ...SkillName[]];

const cache = new Map<string, string>();

function read(file: string): string {
  let text = cache.get(file);
  if (text === undefined) {
    text = fs.readFileSync(path.join(DIR, file), "utf8").trim();
    cache.set(file, text);
  }
  return text;
}

export function readSkill(name: SkillName): string {
  return read(SKILLS[name].file);
}

/** The voice guide, included in every request. */
export function voiceGuide(): string {
  return read("voice.md");
}

/** One line per skill, for the instructions. */
export function skillList(): string {
  return SKILL_NAMES.map((n) => `${n}: ${SKILLS[n].about}`).join("\n");
}
