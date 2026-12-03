/**
 * Unsent letter "To" options (consciously-heal-unsent-letter).
 */

import type { HealItem } from "@/lib/heal-store";

export const LETTER_TO_YOURSELF = "Yourself, back then";
export const LETTER_TO_TRUST = "Someone you trust";
export const LETTER_TO_NO_ONE = "No one in particular";
export const LETTER_TO_ELSE = "Someone else…";
export const LETTER_TO_PERPETRATOR = "The person who did it";

/** Person the item is about, when we can work it out — never invent for assault. */
export function letterPersonFromItem(item: HealItem): string | null {
  if (item.type === "assault" || item.type === "abuse") {
    return LETTER_TO_PERPETRATOR;
  }
  const title = item.title.trim();
  const losing = title.match(/^Losing\s+(.+)$/i);
  if (losing?.[1]?.trim()) return losing[1]!.trim();
  const meAnd = title.match(/^Me and\s+(.+)$/i);
  if (meAnd?.[1]?.trim()) return meAnd[1]!.trim();
  const withName = title.match(/^(?:About|With)\s+(.+)$/i);
  if (withName?.[1]?.trim()) return withName[1]!.trim();
  return null;
}

export function letterToOptions(item: HealItem): string[] {
  const person = letterPersonFromItem(item);
  const out = [LETTER_TO_YOURSELF];
  if (person) out.push(person);
  out.push(LETTER_TO_TRUST, LETTER_TO_NO_ONE, LETTER_TO_ELSE);
  return out;
}

export function formatLetterToLabel(to: string | null | undefined): string {
  const t = (to ?? LETTER_TO_YOURSELF).trim() || LETTER_TO_YOURSELF;
  if (t === LETTER_TO_YOURSELF) return "yourself, back then";
  if (t === LETTER_TO_TRUST) return "someone you trust";
  if (t === LETTER_TO_NO_ONE) return "no one in particular";
  if (t === LETTER_TO_PERPETRATOR) return "the person who did it";
  return t;
}

export function letterPreviewPlain(htmlOrText: string): string {
  const plain = htmlOrText
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
  if (plain.length <= 90) return plain;
  return `${plain.slice(0, 87).trim()}…`;
}
