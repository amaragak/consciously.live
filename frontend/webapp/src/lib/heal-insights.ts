/**
 * Heal item Insights: step mood chart, net change, ranges
 * (consciously-heal-item-page-v5 + mood-slider).
 */

import { entriesForHealTheme, scoreToContinuumIndex } from "@/lib/heal-deeper";
import {
  checkinsForItem,
  formatHealDate,
  qualityCheckinsForItem,
  qualityLabel,
  qualityStateHistoryFor,
  type HealCheckin,
  type HealItem,
  type HealQualityAnswer,
  type HealQualityStateChange,
  type HealStoreV1,
  type QualityFeelingState,
} from "@/lib/heal-store";
// Was: moodConfirmsForItem / HealMoodConfirm for chart confirms.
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
  // Confirmed events stay in store but are ignored for chart/line
  // (consciously-heal-no-stale-journal-links-v2).
  /* Was: include moodConfirms as hollow "confirm" dots.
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
  */
  return changes.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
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

/**
 * Default chart range from data span (consciously-heal-steps-tracker-fix-v2).
 * More than a month of data → Month; a month or less → Week.
 * Was: largest shown range other than All (chart-inline-lost-hero).
 * Was before that: shortest (Week).
 */
export function defaultInsightRange(
  ranges: HealInsightsRangeId[],
): HealInsightsRangeId {
  // availableInsightRanges adds "3months" only when span > one month.
  if (
    (ranges.includes("3months") || ranges.includes("year")) &&
    ranges.includes("month")
  ) {
    return "month";
  }
  if (ranges.includes("week")) return "week";
  if (ranges.includes("all")) return "all";
  return ranges[0] ?? "week";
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

/** Phrase inside net-change copy, e.g. "the last 3 months". */
export function insightRangeNetPhrase(range: HealInsightsRangeId): string {
  switch (range) {
    case "week":
      return "the last week";
    case "month":
      return "the last month";
    case "3months":
      return "the last 3 months";
    case "year":
      return "the last year";
    case "all":
      return "all time";
  }
}

/** True when we have a single value — show note, no connecting line. */
export function moodHasSingleValue(events: MoodEvent[]): boolean {
  return events.filter((e) => e.kind === "change").length === 1;
}

/**
 * Chart x-window.
 * - Single value total (new user): first at left, selected range ahead with
 *   faint empty days (consciously-heal-journal-steps).
 * - With history: trailing window ending now; held value carries into the
 *   range (consciously-heal-chart-inline-lost-hero).
 */
export function moodChartWindow(
  range: HealInsightsRangeId,
  events: MoodEvent[],
  now = Date.now(),
): { min: number; max: number } {
  if (!events.length) {
    if (range === "all") return { min: now - RANGE_MS.week, max: now };
    return { min: now - RANGE_MS[range], max: now };
  }
  // New-user / single value: pin first to the left, empty days ahead.
  if (moodHasSingleValue(events)) {
    const firstAt = Math.min(...events.map((e) => Date.parse(e.at)));
    if (range === "all") {
      return { min: firstAt, max: Math.max(now, firstAt + RANGE_MS.week) };
    }
    return { min: firstAt, max: firstAt + RANGE_MS[range] };
  }
  // History: last N days (or all) ending today.
  if (range === "all") {
    const firstAt = Math.min(...events.map((e) => Date.parse(e.at)));
    return { min: firstAt, max: now };
  }
  return { min: now - RANGE_MS[range], max: now };
}

/**
 * Events to plot for a range, with hold carried into the window start.
 */
export function moodSeriesForRange(
  events: MoodEvent[],
  range: HealInsightsRangeId,
  now = Date.now(),
): MoodEvent[] {
  if (!events.length) return [];
  if (moodHasSingleValue(events)) return events;

  const { min, max } = moodChartWindow(range, events, now);
  const inWindow = events.filter((e) => {
    const t = Date.parse(e.at);
    return t >= min && t <= max;
  });
  const before = events.filter((e) => Date.parse(e.at) < min);
  const prior = before.length ? before[before.length - 1]! : null;
  const series: MoodEvent[] = [];
  if (prior) {
    series.push({
      ...prior,
      at: new Date(min).toISOString(),
    });
  }
  for (const e of inWindow) {
    // Avoid duplicating a point already placed at min via carry.
    if (
      prior &&
      Math.abs(Date.parse(e.at) - min) < 1000 &&
      e.mood === prior.mood
    ) {
      continue;
    }
    series.push(e);
  }
  return series;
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
  // Held values carry forward flat to rangeEnd — no gap breaks
  // (consciously-heal-chart-inline-lost-hero).
  /* Was: break the polyline after >14 days without a touch. */
  const points: Array<{ at: number; mood: number }> = [];
  let lastAt = markers[0]!.at;
  let lastMood = markers[0]!.mood;
  points.push({ at: lastAt, mood: lastMood });

  for (let i = 1; i < markers.length; i++) {
    const m = markers[i]!;
    if (m.mood !== lastMood) {
      points.push({ at: m.at, mood: lastMood });
      points.push({ at: m.at, mood: m.mood });
    } else {
      points.push({ at: m.at, mood: lastMood });
    }
    lastAt = m.at;
    lastMood = m.mood;
  }

  if (rangeEnd > lastAt) {
    points.push({ at: rangeEnd, mood: lastMood });
  }
  return { segments: [{ points }], markers };
}

export function netChangeLine(
  events: MoodEvent[],
  range: HealInsightsRangeId,
  now = Date.now(),
): string | null {
  const allChanges = events.filter((e) => e.kind === "change");
  // Need two or more values before a line / net change (heal-journal-steps).
  if (allChanges.length < 2) return null;
  const series = moodSeriesForRange(events, range, now);
  if (series.length < 1) return null;
  const a = series[0]!.mood;
  const b = series[series.length - 1]!.mood;
  const delta = b - a;
  const signed = delta > 0 ? `+${delta}` : `${delta}`;
  return `Net change over ${insightRangeNetPhrase(range)}: ${a} to ${b} (${signed})`;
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
