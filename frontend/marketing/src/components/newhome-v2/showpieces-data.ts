/* Showpiece copy and step timing for /newhome (homepage v2). Generated from the
   homepage-v2-newhome reference; step starts come from its progress keyframes. */

export type Nh2ShowpieceStep = {
  title: string;
  note?: string;
  line: string;
  /** Fraction of the loop where this step begins. */
  start: number;
};

export type Nh2ShowpieceData = {
  id: string;
  ns: string;
  seconds: number;
  eyebrow: string;
  title: string;
  intro: string;
  dark: boolean;
  /** Keyframe prefixes: tab opacity, tab progress line. Captions add `c`, story bars add `s`. */
  tab: string;
  progress: string;
  steps: readonly Nh2ShowpieceStep[];
};

export const NH2_SHOWPIECES = {
  meditate: {
    id: "meditate",
    ns: "med",
    seconds: 12.8,
    eyebrow: "MEDITATE",
    title: "A meditation for exactly where you are.",
    intro: "Say what it’s for in your own words. Consciously asks what it needs to, then writes and voices a meditation for that moment.",
    dark: true,
    tab: "t",
    progress: "p",
    steps: [
      { title: "Say what it’s for", line: "A line is enough. Add a style, a program, a journal entry or a goal if you like.", start: 0.0 },
      { title: "Shape it together", note: "(optional)", line: "Answer a few questions in chat so it fits you more closely, or skip straight to the sound.", start: 0.34 },
      { title: "Pick the sound", line: "Choose the voice and what plays underneath.", start: 0.56 },
      { title: "Press play", line: "Written and voiced for you, with the script to read along.", start: 0.8 },
    ],
  },
  manifest: {
    id: "manifest",
    ns: "mf",
    seconds: 14.4,
    eyebrow: "MANIFEST",
    title: "See it. Hear it. Become it.",
    intro: "Picture the life you want with you in it, tell its story in your own words, and hear it back every night.",
    dark: false,
    tab: "u",
    progress: "q",
    steps: [
      { title: "See yourself there", line: "Add a photo of you once, say what you want to see, and it’s made with you in it.", start: 0.0 },
      { title: "Talk it through", line: "Describe the life you want by voice or typing. It asks about anything you haven’t covered, then writes your story, saying every line positively.", start: 0.2533 },
      { title: "Hear it every night", line: "Your story narrated over your vision board as you fall asleep.", start: 0.56 },
      { title: "Affirm it daily", line: "Fresh affirmations each day, read to you over a soundscape. Keep the ones that land.", start: 0.7644 },
    ],
  },
  journal: {
    id: "journal",
    ns: "jn",
    seconds: 16,
    eyebrow: "JOURNAL",
    title: "Write it down. See what it tells you.",
    intro: "Talk or type your entries, gratitudes, morning pages and passing thoughts. Insights show how you’ve felt and what keeps coming up, and your entries can shape your next meditation.",
    dark: true,
    tab: "v",
    progress: "w",
    steps: [
      { title: "Just talk", line: "Tap the mic and talk. Your words appear as you speak. Add a meditation or life area as context.", start: 0.0 },
      { title: "Gratitudes, morning pages, thoughts", line: "Three good things, 750 words to clear your head, or one line whenever it comes.", start: 0.21 },
      { title: "See your patterns", line: "How you’ve felt, the themes you keep coming back to, and the lines behind them.", start: 0.54 },
      { title: "Turn it into a meditation", line: "Add an entry as context when you create a meditation, and it’s written around what you wrote.", start: 0.81 },
    ],
  },
  heal: {
    id: "heal",
    ns: "hc",
    seconds: 16,
    eyebrow: "HEAL & CHAT",
    title: "Work it through.",
    intro: "For what you’re carrying and what’s on your mind. Heal helps you work through something over time. Chat talks anything through and can act across the app.",
    dark: false,
    tab: "x",
    progress: "y",
    steps: [
      { title: "Name what hurts", line: "Say it in your own words. It asks only what’s missing, then drafts the card for you to check.", start: 0.0 },
      { title: "See where you are", line: "Set how you feel today, then see your mood over time and which feelings are coming back.", start: 0.31 },
      { title: "Try an exercise", line: "Write an unsent letter that’s never sent, with prompts if you’re stuck.", start: 0.51 },
      { title: "Or just talk", line: "Chat knows your journal, Heal items and goals, and can create a meditation or start a step for you.", start: 0.735 },
    ],
  },
  everything: {
    id: "everything",
    ns: "ac",
    seconds: 28.8,
    eyebrow: "EVERYTHING CONNECTS",
    title: "Talk once. It all fits together.",
    intro: "Each part feeds the others. What you write, say and work through can become a meditation, and anything you add can be reflected on in your journal.",
    dark: true,
    tab: "k",
    progress: "l",
    steps: [
      { title: "Effortless onboarding", line: "Ramble about the life you want. It drafts your manifesto, goals and values from it.", start: 0.0 },
      { title: "Set up across the app", line: "Your manifesto, goals and values set up Home and Manifest. Meditate, Journal and Heal are there when you need them.", start: 0.335 },
      { title: "A meditation from anything", line: "Start one from a Heal item, a journal entry, a goal or your story, and it’s written around it.", start: 0.565 },
      { title: "Reflect on anything", line: "Write about a meditation, a goal or what you’re carrying, and the entry stays linked to it.", start: 0.795 },
    ],
  },
} as const satisfies Record<string, Nh2ShowpieceData>;
