/**
 * Synthetic journal entries for Admin › Journal themes bulk tests.
 */

export type SyntheticJournalSeed = {
  title: string;
  body: string;
  /** Days ago from today */
  daysAgo: number;
};

const THREADS = {
  album: [
    "Said the album date out loud and actually meant it.",
    "Studio session ran late; the bridge finally clicked.",
    "Worried the chorus is still too soft for radio.",
    "Mixed the vocal again — clearer, less tired.",
    "Pushed the release one week; money for studios is tight.",
  ],
  pitch: [
    "Lay awake replaying the pitch again.",
    "Sent the deck; waiting feels worse than writing it.",
    "Sam asked a hard question I didn't answer well.",
    "Rewrote the opening slide three times.",
    "Got a soft yes — still no numbers.",
  ],
  sleep: [
    "Poor sleep again; mind looping the same scene.",
    "Woke at 3 and started listing costs.",
    "Slept through once — rare enough to notice.",
    "Tried no screens after ten; still restless.",
    "Nap on the couch, then foggy for hours.",
  ],
  money: [
    "Money worry about the next studio block.",
    "Counted invoices; still short for March.",
    "Said no to a cheap gig that would eat the week.",
    "Talked rent with flatmates — careful, not panic.",
    "One payment landed; breathing room until Friday.",
  ],
  sam: [
    "Call with Sam — warm, then suddenly practical.",
    "Texted Sam after the pitch; they were kind.",
    "Missed Sam's message for a day and felt off.",
    "Walked with Sam; talked about the album honestly.",
    "Sam said the bridge was the strongest part.",
  ],
} as const;

function pick<T>(arr: readonly T[], i: number): T {
  return arr[i % arr.length]!;
}

/** ~200 varied entries across a few months with recurring threads. */
export function buildSyntheticJournalSeeds(count = 200): SyntheticJournalSeed[] {
  const out: SyntheticJournalSeed[] = [];
  const keys = Object.keys(THREADS) as Array<keyof typeof THREADS>;
  for (let i = 0; i < count; i++) {
    const primary = pick(keys, i);
    const secondary = pick(keys, i + 2);
    const daysAgo = Math.floor((i / count) * 100) + (i % 7);
    const lineA = pick(THREADS[primary], i);
    const lineB = pick(THREADS[secondary], i + 3);
    const title =
      primary === "album"
        ? "After the session"
        : primary === "pitch"
          ? "After the call"
          : primary === "sleep"
            ? "Morning note"
            : primary === "money"
              ? "Money check"
              : "Talking it through";
    out.push({
      title: `${title} · ${i + 1}`,
      daysAgo,
      body: [
        lineA,
        lineB,
        i % 5 === 0
          ? "Trying to keep the day small and finish one real thing."
          : "Writing it down so it stops circling.",
      ].join(" "),
    });
  }
  return out;
}
