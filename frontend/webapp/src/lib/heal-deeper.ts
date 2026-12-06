/**
 * Heal deeper: thought-behind, guided practices, change summary, released
 * (consciously-heal-deeper).
 */

import { healItemKindLabel } from "@/lib/heal-copy";
import {
  actionsForItem,
  checkinsForItem,
  formatHealDate,
  loadHealStore,
  practiceRunsForItem as storePracticeRuns,
  qualityCheckinsForItem,
  type HealCheckin,
  type HealGuidedPracticeId,
  type HealItem,
  type HealPracticeRun,
  type HealStoreV1,
  type HealThoughtBehind,
  type HealType,
} from "@/lib/heal-store";
import {
  buildThemeRows,
  getEntryAnalysis,
  listEntryAnalyses,
} from "@/lib/journal-history-insights";
import { resolveThemeCanonical } from "@/lib/journal-theme-aliases";
import { themeDisplayName } from "@/lib/journal-theme-normalize";
import {
  journalEntryDateIso,
  loadJournalStore,
  stripHtmlToText,
  type JournalEntry,
} from "@/lib/journal-storage";

export type { HealGuidedPracticeId, HealPracticeRun, HealThoughtBehind };

export type HealPracticeDef = {
  id: HealGuidedPracticeId;
  name: string;
  /** chat | writing (unsent letter) | release (let it go) | timed_writing. */
  mode: "chat" | "timed_writing" | "writing" | "release";
  minutes: number;
  statusHint: string;
  kinds: HealType[] | "all";
};

export const HEAL_GUIDED_PRACTICES: HealPracticeDef[] = [
  {
    id: "then_and_now",
    name: "Then and now",
    mode: "chat",
    minutes: 10,
    statusHint: "What you'd say to the you back then · about 10 min",
    kinds: ["regret", "pattern"],
  },
  {
    id: "question_thought",
    name: "Question the thought",
    mode: "chat",
    minutes: 10,
    statusHint: "A guided chat · about 10 min",
    kinds: "all",
  },
  {
    id: "friend",
    name: "If a friend were carrying this",
    mode: "chat",
    minutes: 5,
    statusHint: "A guided chat · about 5 min",
    kinds: "all",
  },
  {
    id: "unsent_letter",
    name: "Unsent letter",
    mode: "writing",
    minutes: 12,
    statusHint: "Private, never sent",
    kinds: [
      "grief",
      "heartbreak",
      "resentment",
      "regret",
      "self_doubt",
      "worry",
      "other",
      "assault",
      "abuse",
      "loss",
      "illness",
    ],
  },
  {
    id: "hard_day_letter",
    name: "A letter for a hard day",
    mode: "writing",
    minutes: 10,
    statusHint: "Kept for a day when this feels heavy",
    kinds: "all",
  },
  {
    id: "let_it_go",
    name: "Let it go",
    mode: "release",
    minutes: 3,
    statusHint: "3 min · any time it hits",
    kinds: "all",
  },
  {
    id: "write15",
    name: "Write for 15 minutes",
    mode: "timed_writing",
    minutes: 15,
    statusHint: "Timed writing · 15 min",
    kinds: "all",
  },
];

/** Practices shown on the item page Exercises card (heal-item-page-v5). */
export const HEAL_WORK_ON_IT_IDS: HealGuidedPracticeId[] = [
  "then_and_now",
  "friend",
  "unsent_letter",
  "hard_day_letter",
  "let_it_go",
];

export type HealFeelLabel =
  | "Bad day"
  | "Mostly bad"
  | "Mixed"
  | "Mostly good"
  | "Good day";

export function scoreToFeelLabel(score: number): HealFeelLabel {
  if (score <= 2) return "Bad day";
  if (score <= 4) return "Mostly bad";
  if (score <= 6) return "Mixed";
  if (score <= 8) return "Mostly good";
  return "Good day";
}

export function feelLabelToScore(label: HealFeelLabel): number {
  switch (label) {
    case "Bad day":
      return 2;
    case "Mostly bad":
      return 4;
    case "Mixed":
      return 5;
    case "Mostly good":
      return 7;
    case "Good day":
      return 9;
  }
}

/**
 * Continuum left→right / chart bottom→top: index 0 = mood 1 (worst),
 * index 4 = mood 5 (best). Higher is always better — never invert for
 * carrying-it or “heavy” labels (consciously-heal-chart-orientation-v2).
 */
export const HEAL_FEEL_OPTIONS: HealFeelLabel[] = [
  "Bad day",
  "Mostly bad",
  "Mixed",
  "Mostly good",
  "Good day",
];

/** Continuum positions 0–4 map to feel labels / scores (0 = low/worst). */
export function continuumIndexToScore(index: number): number {
  const clamped = Math.max(0, Math.min(4, Math.round(index)));
  return feelLabelToScore(HEAL_FEEL_OPTIONS[clamped]!);
}

export function scoreToContinuumIndex(score: number): number {
  const label = scoreToFeelLabel(score);
  return HEAL_FEEL_OPTIONS.indexOf(label);
}

const YEAR_WORDS = [
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
];

/** Relative "how long ago" for hero eyebrow (heal-item-page-v2). */
export function howLongAgoLabel(since: string | null | undefined): string | null {
  if (!since) return null;
  const d = new Date(since);
  if (Number.isNaN(d.getTime())) return null;
  const ms = Date.now() - d.getTime();
  if (ms < 0) return null;
  const years = Math.floor(ms / (365.25 * 24 * 60 * 60 * 1000));
  if (years >= 1) {
    const w = YEAR_WORDS[years - 1];
    const base = w ? `${w} years ago` : `${years} years ago`;
    return years === 1 ? "one year ago" : base;
  }
  const months = Math.floor(ms / (30 * 24 * 60 * 60 * 1000));
  if (months >= 1) {
    return months === 1 ? "one month ago" : `${months} months ago`;
  }
  const weeks = Math.floor(ms / (7 * 24 * 60 * 60 * 1000));
  if (weeks >= 1) {
    return weeks === 1 ? "one week ago" : `${weeks} weeks ago`;
  }
  return "recently";
}

export function itemEyebrow(item: HealItem): string {
  const kind = healItemKindLabel(item);
  // Prefer author/seed when-label (e.g. "two years ago") over computed ago.
  if (item.sinceApprox?.trim()) {
    const phrase = item.sinceApprox.trim();
    // Kindless: eyebrow is only the when (heal-kinds-chip).
    return kind ? `${kind} · ${phrase}` : phrase;
  }
  const ago = howLongAgoLabel(item.since);
  if (ago) return kind ? `${kind} · about ${ago}` : `about ${ago}`;
  if (item.since) {
    const d = new Date(item.since);
    if (!Number.isNaN(d.getTime())) {
      const month = d.toLocaleDateString("en-US", { month: "long" });
      return kind ? `${kind} · since ${month}` : `since ${month}`;
    }
  }
  return kind;
}

export function practicesForItem(item: HealItem): HealPracticeDef[] {
  return HEAL_GUIDED_PRACTICES.filter(
    (p) => p.kinds === "all" || p.kinds.includes(item.type),
  );
}

export function practiceRunsForItem(
  storeOrRuns: HealStoreV1 | HealPracticeRun[],
  itemId: string,
): HealPracticeRun[] {
  if (Array.isArray(storeOrRuns)) {
    return storeOrRuns
      .filter((r) => r.itemId === itemId)
      .slice()
      .sort((a, b) => b.completedAt.localeCompare(a.completedAt));
  }
  return storePracticeRuns(storeOrRuns, itemId);
}

export function latestRunForPractice(
  runs: HealPracticeRun[],
  itemId: string,
  practiceId: HealGuidedPracticeId,
): HealPracticeRun | null {
  return (
    practiceRunsForItem(runs, itemId).find((r) => r.practiceId === practiceId) ??
    null
  );
}

export function practiceStatusLine(
  def: HealPracticeDef,
  run: HealPracticeRun | null,
): string {
  if (!run) {
    if (def.id === "let_it_go") return def.statusHint;
    return "Not started";
  }
  const day = formatHealDate(run.completedAt);
  const after =
    run.checkinAfter != null
      ? ` · ${scoreToFeelLabel(run.checkinAfter).toLowerCase()} after`
      : "";
  return `Done ${day}${after}`;
}

/** Rule-based suggested next: not done, suits kind, not same as last completed. */
export function suggestedNextPractice(
  item: HealItem,
  runs: HealPracticeRun[],
): HealGuidedPracticeId | null {
  const defs = practicesForItem(item).filter((d) => d.mode === "chat");
  const itemRuns = practiceRunsForItem(runs, item.id);
  const lastId = itemRuns[0]?.practiceId ?? null;
  const done = new Set(itemRuns.map((r) => r.practiceId));
  if (item.type === "regret" && !done.has("then_and_now")) {
    return "then_and_now";
  }
  const candidates = defs.filter((d) => !done.has(d.id) && d.id !== lastId);
  if (candidates[0]) return candidates[0].id;
  const anyUndone = defs.find((d) => !done.has(d.id));
  return anyUndone?.id ?? defs.find((d) => d.id !== lastId)?.id ?? null;
}

export function monthKey(iso: string): string {
  return iso.slice(0, 7);
}

export function monthLabel(key: string): string {
  const [y, m] = key.split("-").map(Number);
  if (!y || !m) return key;
  return new Date(y, m - 1, 1).toLocaleDateString("en-US", { month: "short" });
}

export type HealChangeSnapshot = {
  sentence: string;
  sinceLabel: string | null;
  checkinPoints: Array<{ key: string; label: string; score: number }>;
  journalBars: Array<{ key: string; label: string; count: number }>;
  /** Completed next steps to mark on the check-in line. */
  stepMarks: Array<{ key: string; label: string; dateLabel: string; t: number }>;
};

function avg(nums: number[]): number {
  if (!nums.length) return 0;
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}

export function entriesForHealTheme(
  themeKey: string | null | undefined,
): JournalEntry[] {
  if (!themeKey?.trim()) return [];
  const want = resolveThemeCanonical(themeKey);
  const analyses = listEntryAnalyses();
  const byId = new Map(loadJournalStore().entries.map((e) => [e.id, e]));
  const out: JournalEntry[] = [];
  for (const a of analyses) {
    const hit = a.themes.some(
      (t) => resolveThemeCanonical(t.theme) === want,
    );
    if (!hit) continue;
    const e = byId.get(a.entryId);
    if (e) out.push(e);
  }
  return out;
}

/** Rule-built change sentence; hide UI until ≥3 check-ins. */
export function buildHealChangeSnapshot(
  store: HealStoreV1,
  item: HealItem,
): HealChangeSnapshot | null {
  const checkins = checkinsForItem(store, item.id);
  if (checkins.length < 3) return null;

  const byMonth = new Map<string, number[]>();
  for (const c of checkins) {
    const k = monthKey(c.createdAt);
    const arr = byMonth.get(k) ?? [];
    arr.push(c.score);
    byMonth.set(k, arr);
  }
  const checkinPoints = [...byMonth.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-6)
    .map(([key, scores]) => ({
      key,
      label: monthLabel(key),
      score: avg(scores),
    }));

  const journalEntries = entriesForHealTheme(item.journalThemeKey);
  const journalByMonth = new Map<string, number>();
  for (const e of journalEntries) {
    const k = monthKey(journalEntryDateIso(e));
    journalByMonth.set(k, (journalByMonth.get(k) ?? 0) + 1);
  }
  const journalKeys = [...journalByMonth.keys()].sort();
  const journalBars = (journalKeys.length
    ? journalKeys
    : checkinPoints.map((p) => p.key)
  )
    .slice(-6)
    .map((key) => ({
      key,
      label: monthLabel(key),
      count: journalByMonth.get(key) ?? 0,
    }));

  const firstHalf = checkins.slice(0, Math.ceil(checkins.length / 2));
  const secondHalf = checkins.slice(Math.floor(checkins.length / 2));
  const early = avg(firstHalf.map((c) => c.score));
  const late = avg(secondHalf.map((c) => c.score));
  const from = scoreToFeelLabel(Math.round(early)).toLowerCase();
  const to = scoreToFeelLabel(Math.round(late)).toLowerCase();

  let writingBit = "";
  if (journalBars.length >= 2) {
    const earlyJ = avg(
      journalBars.slice(0, Math.ceil(journalBars.length / 2)).map((b) => b.count),
    );
    const lateJ = avg(
      journalBars.slice(Math.floor(journalBars.length / 2)).map((b) => b.count),
    );
    if (earlyJ > 0 && lateJ <= earlyJ * 0.6) {
      writingBit = ", and you're writing about it half as often";
    } else if (earlyJ > 0 && lateJ >= earlyJ * 1.4) {
      writingBit = ", and you're writing about it more often";
    }
  }

  const doneSteps = actionsForItem(store, item.id).filter(
    (a) => a.done && a.doneAt,
  );
  let stepBit = "";
  if (doneSteps.length >= 2 && late > early + 0.4) {
    stepBit = ` Your check-ins went up after both steps you took`;
  } else if (doneSteps.length === 1 && late > early + 0.4) {
    stepBit = ` Your check-ins went up after the step you took`;
  }

  const thoughtHist = item.thoughtBehind?.history?.thought ?? [];
  const lastThoughtChange = thoughtHist[thoughtHist.length - 1];
  let thoughtBit = "";
  if (lastThoughtChange?.at) {
    const when = formatHealDate(lastThoughtChange.at);
    if (when) thoughtBit = ` What you tell yourself about it changed on ${when}`;
  }

  const base =
    from === to
      ? `Still mostly ${to}${writingBit}.`
      : `From ${from} days to ${to}${writingBit}.`;
  const withThought = thoughtBit
    ? `${base.replace(/\.$/, "")}.${thoughtBit}.`
    : base;
  const sentence = stepBit
    ? `${withThought.replace(/\.$/, "")}.${stepBit}.`
    : withThought;

  const first = checkins[0]!;
  const sinceLabel = formatHealDate(first.createdAt) || null;
  const t0 = Date.parse(first.createdAt);
  const t1 = Date.parse(checkins[checkins.length - 1]!.createdAt);
  const span = Math.max(1, t1 - t0);
  const stepMarks = doneSteps.map((a) => {
    const t = Date.parse(a.doneAt!);
    return {
      key: a.id,
      label: a.text,
      dateLabel: formatHealDate(a.doneAt!) || "",
      t: Number.isFinite(t) ? Math.min(1, Math.max(0, (t - t0) / span)) : 0.5,
    };
  });

  return { sentence, sinceLabel, checkinPoints, journalBars, stepMarks };
}

/**
 * Released when every quality has been felt (A bit or Yes) in most of the
 * last few weeks' quality check-ins. Falls back to score ≥ 7 when no qualities.
 */
export function shouldOfferReleased(
  store: HealStoreV1,
  item: HealItem,
): boolean {
  if (item.status !== "active") return false;
  if (item.releasedOfferDismissedAt) return false;
  const cutoff = Date.now() - 21 * 86_400_000;

  if (item.qualities.length > 0) {
    const rows = qualityCheckinsForItem(store, item.id).filter(
      (r) => Date.parse(r.createdAt) >= cutoff,
    );
    if (rows.length < 3) return false;
    return item.qualities.every((q) => {
      const answers = rows
        .map((r) => r.answers[q.id])
        .filter((a): a is NonNullable<typeof a> => a != null);
      if (answers.length < 2) return false;
      const felt = answers.filter((a) => a === "yes" || a === "a_bit").length;
      return felt / answers.length >= 0.6;
    });
  }

  const rows = checkinsForItem(store, item.id);
  if (rows.length < 3) return false;
  const recent = rows.filter((r) => Date.parse(r.createdAt) >= cutoff);
  if (recent.length < 3) return false;
  return recent.every((r) => r.score >= 7);
}

export function thoughtIsEmpty(t: HealThoughtBehind | null | undefined): boolean {
  return !t?.thought?.trim();
}

export function journalLinesForReleased(
  item: HealItem,
  limit = 3,
): string[] {
  const entries = entriesForHealTheme(item.journalThemeKey)
    .slice()
    .sort(
      (a, b) =>
        Date.parse(journalEntryDateIso(a)) - Date.parse(journalEntryDateIso(b)),
    );
  if (!entries.length) return [];
  const pick = [
    ...entries.slice(0, 2),
    ...entries.slice(-1),
  ].slice(0, limit);
  return pick
    .map((e) => {
      const a = getEntryAnalysis(e.id);
      const quote = a?.themes[0]?.sentences[0];
      if (quote) return quote;
      return stripHtmlToText(e.contentHtml).split(/\n/)[0]?.trim() || e.title;
    })
    .filter(Boolean);
}

export function linkedThemeDisplay(item: HealItem): string | null {
  if (!item.journalThemeKey) return null;
  return themeDisplayName(item.journalThemeKey);
}

export function listHealThemeOptions(): Array<{ key: string; name: string }> {
  const entries = loadJournalStore().entries;
  const analyses = new Map(listEntryAnalyses().map((a) => [a.entryId, a]));
  return buildThemeRows(entries, analyses, "all").map((row) => ({
    key: resolveThemeCanonical(row.name),
    name: row.name,
  }));
}

/**
 * Themes that look like carrying-it topics must never appear as Heal
 * journal suggestions (consciously-heal-carrying-it-v2).
 */
const CARRYING_THEME_RE =
  /\b(rape|raped|assault|abused|abuse|molest|incest|stalked|domestic\s*violence|coercive\s*control|miscarriage|stillbirth|bereavement|died|death|suicide|cancer|dementia|terminal)\b/i;

export function themeLooksLikeCarryingIt(name: string): boolean {
  return CARRYING_THEME_RE.test(name.trim());
}

/** Recurring journal themes that do not yet have a linked Heal item. */
export function listOpenHealJournalThemes(): Array<{
  key: string;
  name: string;
  entryCount: number;
}> {
  try {
    const entries = loadJournalStore().entries;
    const analyses = new Map(listEntryAnalyses().map((a) => [a.entryId, a]));
    const linked = new Set(
      loadHealStore()
        .items.map((i) => i.journalThemeKey)
        .filter((k): k is string => Boolean(k))
        .map((k) => resolveThemeCanonical(k)),
    );
    return buildThemeRows(entries, analyses, "all")
      .filter((row) => row.entryCount >= 2)
      .filter((row) => !linked.has(resolveThemeCanonical(row.name)))
      .filter((row) => !themeLooksLikeCarryingIt(row.name))
      .map((row) => ({
        key: resolveThemeCanonical(row.name),
        name: row.name,
        entryCount: row.entryCount,
      }));
  } catch {
    return [];
  }
}

export function practiceSteps(
  practiceId: HealGuidedPracticeId,
  opts?: { sensitive?: boolean },
): string[] {
  switch (practiceId) {
    case "then_and_now":
      return ["Who you were", "What you believed", "What you'd say"];
    case "question_thought":
      return [
        "Does it feel true?",
        "What happens when you believe it?",
        "Who would you be without it?",
        "Turn it around",
      ];
    case "friend":
      // Carrying-it: skip "Their story" so they never retell it.
      return opts?.sensitive
        ? ["What you'd tell them", "Read it back"]
        : ["Their story", "What you'd tell them", "Read it back"];
    case "unsent_letter":
      // Was: ["Write it", "Read it back", "Keep or let go"]
      return ["Write it", "Keep or delete"];
    case "hard_day_letter":
      return ["How to make it", "Write it", "The letter"];
    case "let_it_go":
      return ["Notice it", "Allow it", "Let it go", "Now"];
    case "write15":
      return ["Write for 15 minutes"];
  }
}

export function practiceResultLabel(practiceId: HealGuidedPracticeId): string {
  switch (practiceId) {
    case "then_and_now":
      return "What you'd say to you back then";
    case "question_thought":
      return "How you see it now";
    case "friend":
      return "What I'd tell a friend";
    case "unsent_letter":
      return "Unsent letter";
    case "hard_day_letter":
      return "A letter for a hard day";
    case "let_it_go":
      return "Let it go";
    case "write15":
      return "Writing";
  }
}

/** Consecutive calendar days with a check-in, ending today or yesterday. */
export function checkInStreakDays(
  store: HealStoreV1,
  itemId: string,
): number {
  const rows = checkinsForItem(store, itemId);
  if (!rows.length) return 0;
  const days = new Set(
    rows.map((r) => {
      const d = new Date(r.createdAt);
      return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    }),
  );
  const start = new Date();
  const keyOf = (d: Date) =>
    `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  // Allow streak to count if last check-in was yesterday (not yet today).
  if (!days.has(keyOf(start))) {
    start.setDate(start.getDate() - 1);
    if (!days.has(keyOf(start))) return 0;
  }
  let streak = 0;
  const cursor = new Date(start);
  while (days.has(keyOf(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

/** Journal snippets for practice chat context. */
export function healJournalContext(item: HealItem, maxChars = 1200): string {
  const entries = entriesForHealTheme(item.journalThemeKey)
    .slice()
    .sort(
      (a, b) =>
        Date.parse(journalEntryDateIso(b)) - Date.parse(journalEntryDateIso(a)),
    )
    .slice(0, 6);
  if (!entries.length) return "";
  const parts: string[] = [];
  let used = 0;
  for (const e of entries) {
    const text = stripHtmlToText(e.contentHtml).trim();
    if (!text) continue;
    const chunk = text.slice(0, 280);
    if (used + chunk.length > maxChars) break;
    parts.push(chunk);
    used += chunk.length;
  }
  return parts.join("\n---\n");
}

export function isBadDayScore(score: number | null | undefined): boolean {
  return score != null && score <= 4;
}

export function latestCheckinScore(
  store: HealStoreV1,
  itemId: string,
): HealCheckin | null {
  const rows = checkinsForItem(store, itemId);
  return rows[rows.length - 1] ?? null;
}
