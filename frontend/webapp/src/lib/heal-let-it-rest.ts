/**
 * Let it rest / How far you've come (consciously-heal-let-it-rest).
 */

import { entriesForHealTheme } from "@/lib/heal-deeper";
import { checkinMoodPoint, moodEventsForItem } from "@/lib/heal-insights";
import {
  actionsForItem,
  checkinsForItem,
  formatHealDate,
  qualityFeelingState,
  qualityLabel,
  qualityStateHistoryFor,
  resolveThoughtField,
  type HealItem,
  type HealStoreV1,
  type QualityFeelingState,
} from "@/lib/heal-store";
import { getEntryAnalysis } from "@/lib/journal-history-insights";
import { journalRowsForHealItem } from "@/lib/journal-links";
import {
  journalEntryDateIso,
  stripHtmlToText,
  type JournalEntry,
} from "@/lib/journal-storage";

const SIX_WEEKS_MS = 42 * 86400000;

export const FEELING_STATE_SHORT: Record<QualityFeelingState, string> = {
  not_yet: "Not yet",
  coming_back: "Coming back",
  back: "Back",
};

export function itemStartedAt(item: HealItem): string {
  return item.setupAt || item.createdAt;
}

/** Done + visible on Resting (not soft-archived). */
export function isRestingHealItem(item: HealItem): boolean {
  if (item.archivedAt) return false;
  return (
    item.status === "at_peace" ||
    item.status === "lighter" ||
    item.status === "released"
  );
}

/** Soft-archived — hidden from overview; shown under Archived on /heal/rested. */
export function isArchivedHealItem(item: HealItem): boolean {
  return Boolean(item.archivedAt);
}

/** @deprecated Resting is the overview bucket; kept for old Resolved call sites. */
export function isResolvedHealItem(item: HealItem): boolean {
  return isRestingHealItem(item);
}

function linkedJournalEntries(item: HealItem): JournalEntry[] {
  const merged = new Map<string, JournalEntry>();
  for (const row of journalRowsForHealItem(item.id)) {
    merged.set(row.entry.id, row.entry);
  }
  for (const e of entriesForHealTheme(item.journalThemeKey)) {
    merged.set(e.id, e);
  }
  return [...merged.values()].sort(
    (a, b) =>
      Date.parse(journalEntryDateIso(a)) - Date.parse(journalEntryDateIso(b)),
  );
}

function entryQuote(entry: JournalEntry): string {
  const a = getEntryAnalysis(entry.id);
  const quote = a?.themes[0]?.sentences[0]?.trim();
  if (quote) return quote;
  const plain = stripHtmlToText(entry.contentHtml).trim();
  const line = plain.split(/\n/).map((s) => s.trim()).find(Boolean);
  return line || entry.title.trim() || "";
}

function earlySetupQuote(item: HealItem): { text: string; at: string } | null {
  const happened = resolveThoughtField(
    item.thoughtBehind,
    "whatHappened",
    true,
  ).trim();
  const thought = resolveThoughtField(
    item.thoughtBehind,
    "thought",
    true,
  ).trim();
  const about = item.aboutText?.trim() || "";
  const text = thought || happened || about;
  if (!text) return null;
  return { text, at: item.setupAt || item.createdAt };
}

function recentUserLine(
  item: HealItem,
): { text: string; at: string } | null {
  const journals = linkedJournalEntries(item);
  if (journals.length) {
    const latest = journals[journals.length - 1]!;
    const text = entryQuote(latest);
    if (text) {
      return { text, at: journalEntryDateIso(latest) };
    }
  }
  const talk = (item.setupMessages ?? []).filter(
    (m) => m.role === "user" && m.text.trim(),
  );
  if (talk.length) {
    const last = talk[talk.length - 1]!;
    return {
      text: last.text.trim(),
      at: item.setupReopenedAt || item.updatedAt,
    };
  }
  return null;
}

export function feelingStatesChanged(
  store: HealStoreV1,
  item: HealItem,
): boolean {
  return item.qualities.some((q) => {
    const hist = qualityStateHistoryFor(store, item.id, q.id);
    if (hist.length < 2) {
      return qualityFeelingState(store, item.id, q.id) !== "not_yet";
    }
    const first = hist
      .slice()
      .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))[0]!;
    const now = qualityFeelingState(store, item.id, q.id);
    return now !== first.state;
  });
}

/** Enough history to show How far you've come. */
export function hasHowFarData(store: HealStoreV1, item: HealItem): boolean {
  const started = Date.parse(itemStartedAt(item));
  if (!Number.isFinite(started) || Date.now() - started < SIX_WEEKS_MS) {
    return false;
  }
  const changes = checkinsForItem(store, item.id).length;
  if (changes < 3) return false;

  if (item.sensitive) {
    const journals = linkedJournalEntries(item);
    const lost = (item.lostFeelings ?? []).length > 0;
    const chart = moodEventsForItem(store, item.id).length > 0;
    return chart && (journals.length > 0 || lost);
  }

  const early = earlySetupQuote(item);
  const recent = recentUserLine(item);
  const words = Boolean(early && recent && early.text !== recent.text);
  const feelings = feelingStatesChanged(store, item);
  return words || feelings;
}

export type HowFarQuote = {
  label: string;
  date: string;
  text: string;
};

export function howFarQuotes(
  item: HealItem,
): { early: HowFarQuote; recent: HowFarQuote } | null {
  if (item.sensitive) {
    const journals = linkedJournalEntries(item);
    if (journals.length < 1) return null;
    const first = journals[0]!;
    const last = journals[journals.length - 1]!;
    const earlyText = entryQuote(first);
    const recentText = entryQuote(last);
    if (!earlyText || !recentText) return null;
    if (first.id === last.id) return null;
    return {
      early: {
        label: "When you started",
        date: formatHealDate(journalEntryDateIso(first)) || "",
        text: earlyText,
      },
      recent: {
        label: "More recently",
        date: formatHealDate(journalEntryDateIso(last)) || "",
        text: recentText,
      },
    };
  }
  const early = earlySetupQuote(item);
  const recent = recentUserLine(item);
  if (!early || !recent) return null;
  if (early.text === recent.text) return null;
  return {
    early: {
      label: "When you started",
      date: formatHealDate(early.at) || "",
      text: early.text,
    },
    recent: {
      label: "More recently",
      date: formatHealDate(recent.at) || "",
      text: recent.text,
    },
  };
}

export function howFarMoodSpan(
  store: HealStoreV1,
  itemId: string,
): { first: number; current: number; firstAt: string; currentAt: string } | null {
  const changes = moodEventsForItem(store, itemId).filter(
    (e) => e.kind === "change",
  );
  if (!changes.length) return null;
  const chronological = changes
    .slice()
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const first = chronological[0]!;
  const last = chronological[chronological.length - 1]!;
  return {
    first: first.mood,
    current: last.mood,
    firstAt: first.at,
    currentAt: last.at,
  };
}

export function howFarFeelingRows(
  store: HealStoreV1,
  item: HealItem,
): Array<{
  id: string;
  label: string;
  from: QualityFeelingState;
  to: QualityFeelingState;
}> {
  return item.qualities
    .map((q) => {
      const hist = qualityStateHistoryFor(store, item.id, q.id)
        .slice()
        .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
      const from = hist[0]?.state ?? "not_yet";
      const to = qualityFeelingState(store, item.id, q.id);
      return {
        id: q.id,
        label: qualityLabel(item, q),
        from,
        to,
      };
    })
    .filter((row) => row.from !== row.to || item.qualities.length > 0);
}

export function nextStepsDoneCount(
  store: HealStoreV1,
  itemId: string,
): number {
  return actionsForItem(store, itemId).filter((a) => a.done).length;
}

export function howFarSummaryLine(
  store: HealStoreV1,
  item: HealItem,
): string | null {
  const span = howFarMoodSpan(store, item.id);
  if (!span) return null;
  const a = formatHealDate(span.firstAt) || "";
  const b = formatHealDate(span.currentAt) || "";
  if (!a || !b) return `${span.first} to ${span.current}`;
  return `${a} to ${b} · ${span.first} to ${span.current}`;
}

/** Theme-tagged journal activity after resting → "Came up again lately". */
export function restingCameUpAgain(item: HealItem): boolean {
  if (!isRestingHealItem(item) || !item.restedAt) return false;
  const restedMs = Date.parse(item.restedAt);
  if (!Number.isFinite(restedMs)) return false;
  return linkedJournalEntries(item).some(
    (e) => Date.parse(journalEntryDateIso(e)) > restedMs,
  );
}

export function firstMoodPoint(score: number): number {
  return checkinMoodPoint(score);
}
