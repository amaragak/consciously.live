/**
 * Heal item Insights: step mood chart, net change, ranges
 * (consciously-heal-item-page-v5 + mood-slider).
 */

import { entriesForHealTheme, scoreToContinuumIndex } from "@/lib/heal-deeper";
import {
  checkinsForItem,
  formatHealDate,
  moodConfirmsForItem,
  qualityCheckinsForItem,
  qualityLabel,
  qualityStateHistoryFor,
  type HealCheckin,
  type HealItem,
  type HealMoodConfirm,
  type HealQualityAnswer,
  type HealQualityStateChange,
  type HealStoreV1,
  type QualityFeelingState,
} from "@/lib/heal-store";
import { journalEntryDateIso } from "@/lib/journal-storage";

export type HealInsightsRangeId =
  | "week"
  | "month"
  | "3months"
  | "year"
  | "all";

export const HEAL_INSIGHTS_RANGE_ORDER: HealInsightsRangeId[] = [
  "week",
  "month",
  "3months",
  "year",
  "all",
];

export const HEAL_INSIGHTS_RANGE_LABEL: Record<HealInsightsRangeId, string> = {
  week: "Week",
  month: "Month",
  "3months": "3 months",
  year: "Year",
  all: "All",
};

const RANGE_MS: Record<Exclude<HealInsightsRangeId, "all">, number> = {
  week: 7 * 86400000,
  month: 31 * 86400000,
  "3months": 92 * 86400000,
  year: 366 * 86400000,
};

/** Plot mood 1–5 from a stored check-in score. Higher is always better. */
export function checkinMoodPoint(score: number): number {
  return scoreToContinuumIndex(score) + 1;
}

export type MoodEvent = {
  at: string;
  mood: number;
  kind: "change" | "confirm";
  score: number;
  note: string | null;
  fromMood?: number | null;
};

export function moodEventsForItem(
  store: HealStoreV1,
  itemId: string,
): MoodEvent[] {
  const changes = checkinsForItem(store, itemId).map((c) => ({
    at: c.createdAt,
    mood: checkinMoodPoint(c.score),
    kind: "change" as const,
    score: c.score,
    note: c.note,
  }));
  const confirms = moodConfirmsForItem(store, itemId).map((c) => ({
    at: c.createdAt,
    mood: checkinMoodPoint(c.score),
    kind: "confirm" as const,
    score: c.score,
    note: null as string | null,
  }));
  return [...changes, ...confirms].sort(
    (a, b) => Date.parse(a.at) - Date.parse(b.at),
  );
}

export function moodEventsInRange(
  events: MoodEvent[],
  range: HealInsightsRangeId,
  now = Date.now(),
): MoodEvent[] {
  if (range === "all") return events;
  const min = now - RANGE_MS[range];
  return events.filter((e) => Date.parse(e.at) >= min);
}

/**
 * Ranges unlocked by data span (+ All). New users (≤1 week of history): Week · All.
 */
export function availableInsightRanges(
  events: MoodEvent[],
  now = Date.now(),
): HealInsightsRangeId[] {
  if (!events.length) return ["week", "all"];
  const oldest = Math.min(...events.map((e) => Date.parse(e.at)));
  const span = Math.max(0, now - oldest);
  const out: HealInsightsRangeId[] = ["week"];
  if (span > RANGE_MS.week) out.push("month");
  if (span > RANGE_MS.month) out.push("3months");
  if (span > RANGE_MS["3months"]) out.push("year");
  out.push("all");
  return out;
}

/** Shortest shown range that covers the data (not All). */
export function defaultInsightRange(
  ranges: HealInsightsRangeId[],
): HealInsightsRangeId {
  const withoutAll = ranges.filter((r) => r !== "all");
  if (!withoutAll.length) return "all";
  return withoutAll[0]!;
}

export function insightRangePhrase(range: HealInsightsRangeId): string {
  switch (range) {
    case "week":
      return "Last week";
    case "month":
      return "Last month";
    case "3months":
      return "Last 3 months";
    case "year":
      return "Last year";
    case "all":
      return "All time";
  }
}

export function formatInsightDay(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

/**
 * Step-line segments: flat while value holds, step on change.
 * Gaps after >14 days without change/confirm.
 */
export type MoodStepSegment = {
  points: Array<{ at: number; mood: number }>;
};

export function buildMoodStepSegments(
  events: MoodEvent[],
  rangeEnd = Date.now(),
): {
  segments: MoodStepSegment[];
  markers: Array<{ at: number; mood: number; kind: "change" | "confirm" }>;
} {
  if (!events.length) return { segments: [], markers: [] };
  const markers = events.map((e) => ({
    at: Date.parse(e.at),
    mood: e.mood,
    kind: e.kind,
  }));
  const segments: MoodStepSegment[] = [];
  let current: Array<{ at: number; mood: number }> = [];
  let lastAt = markers[0]!.at;
  let lastMood = markers[0]!.mood;
  current.push({ at: lastAt, mood: lastMood });

  for (let i = 1; i < markers.length; i++) {
    const m = markers[i]!;
    const gapDays = (m.at - lastAt) / 86400000;
    if (gapDays > 14) {
      // Hold flat until 14 days after last touch, then break.
      const holdEnd = lastAt + 14 * 86400000;
      current.push({ at: holdEnd, mood: lastMood });
      segments.push({ points: current });
      current = [{ at: m.at, mood: m.mood }];
    } else if (m.mood !== lastMood) {
      current.push({ at: m.at, mood: lastMood });
      current.push({ at: m.at, mood: m.mood });
    } else {
      current.push({ at: m.at, mood: lastMood });
    }
    lastAt = m.at;
    lastMood = m.mood;
  }

  const sinceLast = (rangeEnd - lastAt) / 86400000;
  if (sinceLast > 14) {
    current.push({ at: lastAt + 14 * 86400000, mood: lastMood });
  } else if (rangeEnd > lastAt) {
    current.push({ at: rangeEnd, mood: lastMood });
  }
  if (current.length) segments.push({ points: current });
  return { segments, markers };
}

export function netChangeLine(
  events: MoodEvent[],
  range: HealInsightsRangeId,
  now = Date.now(),
): string | null {
  const allChanges = events.filter((e) => e.kind === "change");
  if (allChanges.length < 2) return null;
  const inRange = moodEventsInRange(events, range, now);
  if (!inRange.length) return null;
  const a = inRange[0]!.mood;
  const b = inRange[inRange.length - 1]!.mood;
  const delta = b - a;
  const signed = delta > 0 ? `+${delta}` : `${delta}`;
  return `Net change ${a} to ${b} (${signed})`;
}

export const MOOD_EMPTY_NOTE =
  "Move the slider when something shifts. Your changes build up here.";

export type FeelingStateHistoryRow = {
  qualityId: string;
  label: string;
  changes: HealQualityStateChange[];
};

export function feelingStateHistoryRows(
  store: HealStoreV1,
  item: HealItem,
): FeelingStateHistoryRow[] {
  return item.qualities.map((q) => ({
    qualityId: q.id,
    label: qualityLabel(item, q),
    changes: qualityStateHistoryFor(store, item.id, q.id),
  }));
}

export function formatStateHistoryLine(
  changes: HealQualityStateChange[],
): Array<{
  from: QualityFeelingState | null;
  to: QualityFeelingState;
  date: string;
}> {
  if (!changes.length) return [];
  const chronological = changes
    .slice()
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  const out: Array<{
    from: QualityFeelingState | null;
    to: QualityFeelingState;
    date: string;
  }> = [];
  for (let i = 0; i < chronological.length; i++) {
    const row = chronological[i]!;
    const prev = chronological[i - 1]?.state ?? null;
    out.push({
      from: prev,
      to: row.state,
      date: formatHealDate(row.createdAt) || formatInsightDay(row.createdAt),
    });
  }
  return out.reverse();
}

export function journalBarsForItem(item: HealItem): Array<{
  key: string;
  label: string;
  count: number;
}> {
  const entries = entriesForHealTheme(item.journalThemeKey);
  const byMonth = new Map<string, number>();
  for (const e of entries) {
    const iso = journalEntryDateIso(e);
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) continue;
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    byMonth.set(key, (byMonth.get(key) ?? 0) + 1);
  }
  return [...byMonth.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-6)
    .map(([key, count]) => {
      const [y, m] = key.split("-").map(Number);
      const label = new Date(y!, (m ?? 1) - 1, 1).toLocaleDateString("en-US", {
        month: "short",
      });
      return { key, label, count };
    });
}

export function recentMoodChangeRows(
  store: HealStoreV1,
  item: HealItem,
  limit = 12,
): Array<{
  id: string;
  date: string;
  kind: "change" | "confirm";
  line: string;
  note: string | null;
}> {
  // Ends only on the slider — never middle value labels (heal-overview-cards).
  const events = moodEventsForItem(store, item.id);
  const changes = events.filter((e) => e.kind === "change");
  const out: Array<{
    id: string;
    date: string;
    kind: "change" | "confirm";
    line: string;
    note: string | null;
  }> = [];

  for (let i = events.length - 1; i >= 0 && out.length < limit; i--) {
    const e = events[i]!;
    const date = formatHealDate(e.at) || formatInsightDay(e.at);
    if (e.kind === "confirm") {
      out.push({
        id: `confirm-${e.at}-${e.mood}`,
        date,
        kind: "confirm",
        line: `Still ${e.mood}`,
        note: null,
      });
      continue;
    }
    const prevChange = [...changes]
      .reverse()
      .find((c) => Date.parse(c.at) < Date.parse(e.at));
    if (prevChange) {
      const dir =
        e.mood > prevChange.mood
          ? "Moved up"
          : e.mood < prevChange.mood
            ? "Moved down"
            : "Moved";
      out.push({
        id: `change-${e.at}-${e.mood}`,
        date,
        kind: "change",
        line: `${dir}, ${prevChange.mood} → ${e.mood}`,
        note: e.note,
      });
    } else {
      out.push({
        id: `change-${e.at}-${e.mood}`,
        date,
        kind: "change",
        line: `${e.mood}`,
        note: e.note,
      });
    }
  }
  return out;
}

const FEELING_ANSWER_LABEL: Record<HealQualityAnswer, string> = {
  no: "No",
  a_bit: "A bit",
  yes: "Yes",
};

/** Dated findings check-ins for Insights (never change feeling state). */
export function recentFeelingCheckinRows(
  store: HealStoreV1,
  item: HealItem,
  limit = 12,
): Array<{
  id: string;
  date: string;
  entry: string | null;
  lines: string[];
  note: string | null;
}> {
  return qualityCheckinsForItem(store, item.id)
    .slice(0, limit)
    .map((row) => {
      const idea = item.fillItIdeas.find((f) => f.id === row.ideaId);
      const entry = idea
        ? item.useOwnWords && idea.textOwn?.trim()
          ? idea.textOwn
          : idea.text
        : null;
      const lines = item.qualities
        .filter((q) => row.answers[q.id] != null)
        .map((q) => {
          const a = row.answers[q.id]!;
          return `${qualityLabel(item, q)} · ${FEELING_ANSWER_LABEL[a]}`;
        });
      return {
        id: row.id,
        date: formatHealDate(row.createdAt) || formatInsightDay(row.createdAt),
        entry,
        lines,
        note: row.note,
      };
    })
    .filter((row) => row.lines.length > 0 || row.note?.trim());
}

/** @deprecated use moodEventsForItem */
export function itemCheckinsChronological(
  store: HealStoreV1,
  itemId: string,
): HealCheckin[] {
  return checkinsForItem(store, itemId)
    .slice()
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
}

/** @deprecated */
export function checkinsInRange(
  checkins: HealCheckin[],
  range: HealInsightsRangeId,
  now = Date.now(),
): HealCheckin[] {
  if (range === "all") return checkins;
  const min = now - RANGE_MS[range];
  return checkins.filter((c) => Date.parse(c.createdAt) >= min);
}

/** @deprecated */
export function moodTrendLine(): string | null {
  return null;
}

/** @deprecated */
export function recentCheckinRows() {
  return [];
}
