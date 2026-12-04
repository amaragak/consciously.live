/**
 * A letter for a hard day — helpers (consciously-heal-hard-day-letter).
 */

import { checkinMoodPoint } from "@/lib/heal-insights";
import {
  checkinsForItem,
  entriesForItem,
  formatHealDate,
  latestCheckin,
  type HealEntry,
  type HealItem,
  type HealStoreV1,
} from "@/lib/heal-store";
import { stripHtmlToText } from "@/lib/journal-storage";

export const HARD_DAY_LETTER_PROMPT = "hard_day_letter";
export const HARD_DAY_LETTER_TO = "You, on a hard day";

export function hardDayLetterForItem(
  store: HealStoreV1,
  itemId: string,
): HealEntry | null {
  const letters = entriesForItem(store, itemId)
    .filter(
      (e) =>
        e.kind === "letter" && e.promptKey === HARD_DAY_LETTER_PROMPT,
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return letters[0] ?? null;
}

export function hardDayLetterStatusLine(
  store: HealStoreV1,
  itemId: string,
): string {
  const letter = hardDayLetterForItem(store, itemId);
  if (!letter) return "Kept for a day when this feels heavy";
  const date = formatHealDate(letter.createdAt);
  return date ? `Written ${date} · Listen any time` : "Listen any time";
}

export function hardDayLetterWrittenLabel(letter: HealEntry): string {
  const date = formatHealDate(letter.createdAt);
  return date ? `Written ${date}` : "Written";
}

/** Mood qualifies for the hard-day offer (score ≤2 or drop ≥2 mood points in a week). */
export function moodQualifiesForHardDayOffer(
  store: HealStoreV1,
  itemId: string,
  latestScore: number | null,
): boolean {
  if (latestScore == null) return false;
  if (latestScore <= 2) return true;
  const latestMood = checkinMoodPoint(latestScore);
  const weekAgo = Date.now() - 7 * 86400000;
  const recent = checkinsForItem(store, itemId).filter(
    (c) => Date.parse(c.createdAt) >= weekAgo,
  );
  if (recent.length < 2) return false;
  const peak = Math.max(...recent.map((c) => checkinMoodPoint(c.score)));
  return peak - latestMood >= 2;
}

export function shouldShowHardDayLetterOffer(
  store: HealStoreV1,
  item: HealItem,
  latestScore: number | null,
): boolean {
  const letter = hardDayLetterForItem(store, item.id);
  if (!letter) return false;
  // Mood chart uses 1–5 points; hide when the latest point is above 2.
  if (latestScore != null && checkinMoodPoint(latestScore) > 2) return false;
  if (!moodQualifiesForHardDayOffer(store, item.id, latestScore)) return false;
  const notNow = item.hardDayLetterNotNowAt;
  if (!notNow) return true;
  const last = latestCheckin(store, item.id);
  if (!last) return true;
  return Date.parse(last.createdAt) > Date.parse(notNow);
}

export function letterPlainPreview(html: string): string {
  return stripHtmlToText(html).replace(/\s+/g, " ").trim();
}

export function formatHardDayLetterMeta(letter: HealEntry): string {
  const date = formatHealDate(letter.createdAt);
  return date
    ? `To you, on a hard day · ${date}`
    : "To you, on a hard day";
}
