/**
 * Story chat intake — 8 core questions + optional "go deeper" prompts
 * restored from the original Story prompt library (manifesto-story-prompts).
 */

export type StoryChatQuestion = {
  id: string;
  label: string;
  /** Short cue for the model when asking about this topic. */
  askHint: string;
  core: boolean;
  /** Lower = ask sooner among uncovered cores. */
  priority: number;
  /**
   * For deeper prompts: the core question id this deepens.
   * Cores have parentId null.
   */
  parentId: string | null;
  /** Original prompt wording (ask as this, or label for cores). */
  wording: string;
};

/** Map original Story prompt topics → chat core ids. */
const TOPIC_TO_CORE: Record<string, string> = {
  home: "live",
  work: "work",
  money: "money",
  people: "people",
  body: "body",
  rhythm: "day",
  feel: "feel",
  who: "become",
};

const CORE_DEFS: Array<{
  id: string;
  label: string;
  askHint: string;
  priority: number;
}> = [
  {
    id: "live",
    label: "Where you live",
    askHint: "where they live / home / place",
    priority: 1,
  },
  {
    id: "work",
    label: "Your work",
    askHint: "work / vocation / what they do",
    priority: 2,
  },
  {
    id: "money",
    label: "Money and freedom",
    askHint: "money, freedom, time, resources",
    priority: 3,
  },
  {
    id: "people",
    label: "The people around you",
    askHint: "people around them — partner, family, friends",
    priority: 4,
  },
  {
    id: "body",
    label: "Your health and body",
    askHint: "health, body, energy, physical life",
    priority: 5,
  },
  {
    id: "day",
    label: "How a normal day goes",
    askHint: "a normal day / daily rhythm",
    priority: 6,
  },
  {
    id: "feel",
    label: "How you feel",
    askHint: "how they feel day to day",
    priority: 7,
  },
  {
    id: "become",
    label: "Who you've become",
    askHint: "who they've become / identity",
    priority: 8,
  },
];

/** Original fine-grained topic prompts (from manifesto-story-prompts TOPICS). */
const DEEPER_DEFS: Array<{ id: string; topic: string; wording: string }> = [
  { id: "who-1", topic: "who", wording: "What are you known for?" },
  {
    id: "who-2",
    topic: "who",
    wording: "How would your friends describe you now?",
  },
  { id: "who-3", topic: "who", wording: "What are you proud of?" },
  {
    id: "who-4",
    topic: "who",
    wording: "What do you no longer put up with?",
  },
  {
    id: "who-5",
    topic: "who",
    wording: "What do you believe about yourself now?",
  },
  {
    id: "feel-1",
    topic: "feel",
    wording: "How do you feel when you wake up?",
  },
  {
    id: "feel-2",
    topic: "feel",
    wording: "How do you feel on a normal day?",
  },
  {
    id: "feel-3",
    topic: "feel",
    wording: "What used to stress you that doesn't now?",
  },
  {
    id: "feel-4",
    topic: "feel",
    wording: "When do you feel most at ease?",
  },
  {
    id: "feel-5",
    topic: "feel",
    wording: "What makes you laugh these days?",
  },
  {
    id: "people-1",
    topic: "people",
    wording: "Who are the people closest to you now?",
  },
  {
    id: "people-2",
    topic: "people",
    wording: "How do you treat the people closest to you?",
  },
  {
    id: "people-3",
    topic: "people",
    wording: "Who do you spend most of your time with?",
  },
  {
    id: "people-4",
    topic: "people",
    wording: "What do people come to you for?",
  },
  {
    id: "people-5",
    topic: "people",
    wording: "Who have you helped, and how?",
  },
  { id: "home-1", topic: "home", wording: "Where do you live now?" },
  { id: "home-2", topic: "home", wording: "Describe your home." },
  {
    id: "home-3",
    topic: "home",
    wording: "What do you see when you look out of the window?",
  },
  {
    id: "home-4",
    topic: "home",
    wording: "What's your favourite place at home?",
  },
  { id: "home-5", topic: "home", wording: "Who lives with you?" },
  {
    id: "work-1",
    topic: "work",
    wording: "What do you do for work now?",
  },
  {
    id: "work-2",
    topic: "work",
    wording: "What does a normal working day look like?",
  },
  { id: "work-3", topic: "work", wording: "Who do you work with?" },
  {
    id: "work-4",
    topic: "work",
    wording: "What are you most proud of at work?",
  },
  {
    id: "work-5",
    topic: "work",
    wording: "How much do you work, and when do you stop?",
  },
  {
    id: "body-1",
    topic: "body",
    wording: "How does your body feel now?",
  },
  {
    id: "body-2",
    topic: "body",
    wording: "What do you eat on a normal day?",
  },
  {
    id: "body-3",
    topic: "body",
    wording: "How do you move your body each week?",
  },
  { id: "body-4", topic: "body", wording: "How do you sleep?" },
  {
    id: "body-5",
    topic: "body",
    wording: "What can your body do now that it couldn't before?",
  },
  {
    id: "money-1",
    topic: "money",
    wording: "How much do you earn now?",
  },
  {
    id: "money-2",
    topic: "money",
    wording: "What does money let you do now?",
  },
  {
    id: "money-3",
    topic: "money",
    wording: "How do you feel when you check your bank balance?",
  },
  {
    id: "money-4",
    topic: "money",
    wording: "What have you bought that you used to only want?",
  },
  {
    id: "money-5",
    topic: "money",
    wording: "What do you give away, and to whom?",
  },
  {
    id: "rhythm-1",
    topic: "rhythm",
    wording: "What does your morning look like?",
  },
  {
    id: "rhythm-2",
    topic: "rhythm",
    wording: "What does a normal weekday look like, start to finish?",
  },
  {
    id: "rhythm-3",
    topic: "rhythm",
    wording: "What do you do in the evenings?",
  },
  {
    id: "rhythm-4",
    topic: "rhythm",
    wording: "What does a perfect weekend look like?",
  },
  {
    id: "rhythm-5",
    topic: "rhythm",
    wording: "What do you do every day without fail?",
  },
];

export const STORY_CHAT_QUESTIONS: readonly StoryChatQuestion[] = [
  ...CORE_DEFS.map(
    (c): StoryChatQuestion => ({
      id: c.id,
      label: c.label,
      askHint: c.askHint,
      core: true,
      priority: c.priority,
      parentId: null,
      wording: c.label,
    }),
  ),
  ...DEEPER_DEFS.map((d, i): StoryChatQuestion => {
    const parentId = TOPIC_TO_CORE[d.topic] ?? "become";
    return {
      id: d.id,
      label: d.wording.replace(/\?$/, ""),
      askHint: d.wording,
      core: false,
      priority: 100 + i,
      parentId,
      wording: d.wording,
    };
  }),
] as const;

export const STORY_CHAT_CORE = STORY_CHAT_QUESTIONS.filter((q) => q.core);
/** @deprecated Use STORY_CHAT_DEEPER — kept for call sites that said extras. */
export const STORY_CHAT_EXTRAS = STORY_CHAT_QUESTIONS.filter((q) => !q.core);
export const STORY_CHAT_DEEPER = STORY_CHAT_EXTRAS;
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

export function deeperForCore(coreId: string): StoryChatQuestion[] {
  return STORY_CHAT_DEEPER.filter((q) => q.parentId === coreId);
}

export function uncoveredDeeperForCore(
  coreId: string,
  coveredIds: ReadonlySet<string>,
): StoryChatQuestion[] {
  return deeperForCore(coreId).filter((q) => !coveredIds.has(q.id));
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
  const skipped = STORY_CHAT_CORE.filter(
    (q) => !coveredIds.has(q.id) && skippedIds.has(q.id),
  ).sort((a, b) => a.priority - b.priority);
  return skipped[0]?.id ?? null;
}

/** Next uncovered deeper prompt (optionally under one core). */
export function nextDeeperQuestionId(
  coveredIds: ReadonlySet<string>,
  underCoreId?: string | null,
): string | null {
  const pool = underCoreId
    ? uncoveredDeeperForCore(underCoreId, coveredIds)
    : STORY_CHAT_DEEPER.filter((q) => !coveredIds.has(q.id));
  return pool[0]?.id ?? null;
}
