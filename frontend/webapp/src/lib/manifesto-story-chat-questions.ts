/**
 * Story chat intake question set — core (~8) + extras.
 * Labels match the chat checklist UI.
 */

export type StoryChatQuestion = {
  id: string;
  label: string;
  /** Short cue for the model when asking about this topic. */
  askHint: string;
  core: boolean;
  /** Lower = ask sooner among uncovered cores. */
  priority: number;
};

export const STORY_CHAT_QUESTIONS: readonly StoryChatQuestion[] = [
  {
    id: "live",
    label: "Where you live",
    askHint: "where they live / home / place",
    core: true,
    priority: 1,
  },
  {
    id: "work",
    label: "Your work",
    askHint: "work / vocation / what they do",
    core: true,
    priority: 2,
  },
  {
    id: "money",
    label: "Money and freedom",
    askHint: "money, freedom, time, resources",
    core: true,
    priority: 3,
  },
  {
    id: "people",
    label: "The people around you",
    askHint: "people around them — partner, family, friends",
    core: true,
    priority: 4,
  },
  {
    id: "body",
    label: "Your health and body",
    askHint: "health, body, energy, physical life",
    core: true,
    priority: 5,
  },
  {
    id: "day",
    label: "How a normal day goes",
    askHint: "a normal day / daily rhythm",
    core: true,
    priority: 6,
  },
  {
    id: "feel",
    label: "How you feel",
    askHint: "how they feel day to day",
    core: true,
    priority: 7,
  },
  {
    id: "become",
    label: "Who you've become",
    askHint: "who they've become / identity",
    core: true,
    priority: 8,
  },
  {
    id: "travel",
    label: "Travel",
    askHint: "travel",
    core: false,
    priority: 20,
  },
  {
    id: "place",
    label: "A place you love",
    askHint: "a place they love",
    core: false,
    priority: 21,
  },
  {
    id: "proud",
    label: "Something you're proud of",
    askHint: "something they're proud of",
    core: false,
    priority: 22,
  },
  {
    id: "letgo",
    label: "What you've let go of",
    askHint: "what they've let go of",
    core: false,
    priority: 23,
  },
] as const;

export const STORY_CHAT_CORE = STORY_CHAT_QUESTIONS.filter((q) => q.core);
export const STORY_CHAT_EXTRAS = STORY_CHAT_QUESTIONS.filter((q) => !q.core);
export const STORY_CHAT_CORE_COUNT = STORY_CHAT_CORE.length;

export const STORY_CHAT_STARTERS = [
  "Describe a normal day…",
  "What's different about this life?",
  "Who's there with you?",
] as const;

export function storyChatQuestionById(
  id: string,
): StoryChatQuestion | undefined {
  return STORY_CHAT_QUESTIONS.find((q) => q.id === id);
}

export function nextCoreQuestionId(
  coveredIds: ReadonlySet<string>,
  skippedIds: ReadonlySet<string>,
  forcedId: string | null,
): string | null {
  if (forcedId && !coveredIds.has(forcedId)) return forcedId;
  const uncovered = STORY_CHAT_CORE.filter(
    (q) => !coveredIds.has(q.id) && !skippedIds.has(q.id),
  ).sort((a, b) => a.priority - b.priority);
  if (uncovered[0]) return uncovered[0].id;
  // After non-skipped are done, revisit skipped cores.
  const skipped = STORY_CHAT_CORE.filter(
    (q) => !coveredIds.has(q.id) && skippedIds.has(q.id),
  ).sort((a, b) => a.priority - b.priority);
  return skipped[0]?.id ?? null;
}
