/**
 * Objective "say it positively" check for Story Prepare (consciously-story-by-topic §6).
 * Only two categories, both rule-based: NEGATIVE (framed as what isn't) and
 * HEDGING (maybe / one day / I want to / future tense …). Lines that are
 * already positive are never flagged; there is no ambition category.
 */

export type StoryPositivityFlag = "negative" | "hedging";

const NEGATIVE =
  /\b(?:not|never|no|nothing|nobody|none|nowhere|without|no more|no longer|stop|stops|stopped|stopping|\w+n't|cannot)\b/i;

const HEDGING =
  /\b(?:maybe|perhaps|hopefully|one day|someday|some day|i'll try|i will try|try to|trying to|i want to|i wanna|i'd like to|i would like to|i hope|i'm hoping|i wish|i'd love to|might|will|shall|going to|gonna|\w+'ll)\b/i;

function normalize(line: string): string {
  return line.replace(/[\u2018\u2019\u02BC]/g, "'").toLowerCase();
}

export function storyLinePositivityFlag(line: string): StoryPositivityFlag | null {
  const t = normalize(line);
  if (!t.trim()) return null;
  if (NEGATIVE.test(t)) return "negative";
  if (HEDGING.test(t)) return "hedging";
  return null;
}

/** An accepted rewrite must pass both checks, so it can never be flagged later. */
export function storyLinePassesPositivity(line: string): boolean {
  return storyLinePositivityFlag(line) === null;
}

export function storyPositivityFlagLabel(flag: StoryPositivityFlag): string {
  return flag === "negative" ? "Negative" : "Hedging";
}
