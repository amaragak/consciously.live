/**
 * Settled per-entry theme tagging for Insights (consciously-journal-themes).
 * Tags after ~10 minutes unchanged; skips small edits; Haiku once per run.
 */

import {
  analyzeJournalEntryRemote,
  getMedimadeApiBase,
} from "@/lib/medimade-api";
import {
  contentHashForEntry,
  getEntryAnalysis,
  htmlToPlain,
  listEntryAnalyses,
  upsertEntryAnalysis,
} from "@/lib/journal-history-insights";
import {
  isGratitudeEntry,
  journalEntryDateIso,
  loadJournalStore,
  stripHtmlToText,
  type JournalEntry,
} from "@/lib/journal-storage";
import { fetchUserSettings } from "@/lib/settings-api";
import {
  filterAndCanonicalizeThemes,
  plainTextChangeRatio,
} from "@/lib/journal-theme-normalize";
import { loadHealStore, activeHealItems } from "@/lib/heal-store";
import { loadIdeateStore } from "@/lib/plan-ideate-store";
import { isDemoIdeateDream } from "@/lib/ideate-demo-seed";

/** 10 minutes after last meaningful save before tagging. */
const SETTLE_MS = 10 * 60 * 1000;
const MIN_WORDS = 30;
/** Re-tag only when text changed more than ~15%. */
const MIN_CHANGE_RATIO = 0.15;
const SETTINGS_TTL_MS = 60_000;
export const JOURNAL_ENTRY_ANALYSIS_CHANGED = "mm-journal-entry-analysis-changed";

type Pending = {
  timer: ReturnType<typeof setTimeout>;
  entry: JournalEntry;
};

const pending = new Map<string, Pending>();
const inflight = new Set<string>();

let optInCache: { value: boolean; at: number } | null = null;

/** Call after the opt-in setting changes so the next check re-reads it. */
export function invalidateJournalInsightsOptInCache(next?: boolean): void {
  optInCache = typeof next === "boolean" ? { value: next, at: Date.now() } : null;
}

export async function isJournalInsightsOptedIn(): Promise<boolean> {
  if (optInCache && Date.now() - optInCache.at < SETTINGS_TTL_MS) {
    return optInCache.value;
  }
  if (!getMedimadeApiBase()) return false;
  try {
    const { settings } = await fetchUserSettings();
    optInCache = { value: settings.ai.insightsFromJournal, at: Date.now() };
    return optInCache.value;
  } catch {
    return optInCache?.value ?? false;
  }
}

function wordCount(plain: string): number {
  return plain.trim().split(/\s+/).filter(Boolean).length;
}

function entryEligible(entry: JournalEntry): boolean {
  if (isGratitudeEntry(entry)) return false;
  return wordCount(htmlToPlain(entry.contentHtml || "")) >= MIN_WORDS;
}

function analysisFresh(entry: JournalEntry): boolean {
  const existing = getEntryAnalysis(entry.id);
  return Boolean(existing && existing.contentHash === contentHashForEntry(entry));
}

function changeIsMeaningful(entry: JournalEntry): boolean {
  const existing = getEntryAnalysis(entry.id);
  if (!existing) return true;
  if (existing.contentHash === contentHashForEntry(entry)) return false;
  const prevPlain =
    existing.taggedPlain ||
    /* older analyses */ "";
  const nextPlain = stripHtmlToText(
    `${entry.title || ""}\n${entry.contentHtml || ""}`,
  );
  if (!prevPlain) return true;
  return plainTextChangeRatio(prevPlain, nextPlain) >= MIN_CHANGE_RATIO;
}

function knownThemeNames(): string[] {
  const counts = new Map<string, { name: string; n: number }>();
  for (const a of listEntryAnalyses()) {
    for (const t of a.themes ?? []) {
      const name = t.theme?.trim();
      if (!name) continue;
      const key = name.toLowerCase();
      const cur = counts.get(key);
      if (cur) cur.n += 1;
      else counts.set(key, { name, n: 1 });
    }
  }
  return [...counts.values()]
    .sort((a, b) => b.n - a.n)
    .slice(0, 60)
    .map((x) => x.name);
}

function contextHints(): { healTitles: string[]; lifeAreaTitles: string[] } {
  const healTitles = activeHealItems(loadHealStore())
    .map((h) => h.title.trim())
    .filter(Boolean)
    .slice(0, 40);
  const lifeAreaTitles = loadIdeateStore()
    .dreams.filter((d) => !isDemoIdeateDream(d))
    .map((d) => d.title.trim())
    .filter(Boolean)
    .slice(0, 40);
  return { healTitles, lifeAreaTitles };
}

async function runAnalysis(
  entry: JournalEntry,
  opts?: { force?: boolean },
): Promise<boolean> {
  if (!entryEligible(entry)) return false;
  if (!opts?.force) {
    if (analysisFresh(entry)) return false;
    if (!changeIsMeaningful(entry)) return false;
  }
  if (inflight.has(entry.id)) return false;
  inflight.add(entry.id);
  try {
    const contentHash = contentHashForEntry(entry);
    const hints = contextHints();
    const result = await analyzeJournalEntryRemote({
      entryId: entry.id,
      contentHash,
      title: entry.title || "",
      contentHtml: entry.contentHtml || "",
      mood: entry.mood,
      entryDate: journalEntryDateIso(entry),
      knownThemes: knownThemeNames(),
      healTitles: hints.healTitles,
      lifeAreaTitles: hints.lifeAreaTitles,
      force: opts?.force === true,
    });
    const taggedPlain = stripHtmlToText(
      `${entry.title || ""}\n${entry.contentHtml || ""}`,
    );
    const themes = filterAndCanonicalizeThemes(result.themes, 5);
    upsertEntryAnalysis({
      ...result,
      entryId: entry.id,
      contentHash,
      themes,
      taggedPlain,
    });
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent(JOURNAL_ENTRY_ANALYSIS_CHANGED));
    }
    return true;
  } catch (e) {
    console.warn("[journal-insights] analyze failed", e);
    return false;
  } finally {
    inflight.delete(entry.id);
  }
}

/**
 * Schedule tagging after the entry settles (~10 min idle).
 * Safe to call on every local save; timer resets while typing.
 */
export function scheduleJournalEntryAnalysis(entry: JournalEntry): void {
  if (typeof window === "undefined") return;
  if (!entryEligible(entry)) return;
  if (!changeIsMeaningful(entry) && analysisFresh(entry)) return;
  const prev = pending.get(entry.id);
  if (prev) clearTimeout(prev.timer);
  const timer = setTimeout(() => {
    pending.delete(entry.id);
    void fire(entry);
  }, SETTLE_MS);
  pending.set(entry.id, { timer, entry });
}

async function fire(entry: JournalEntry): Promise<void> {
  if (analysisFresh(entry)) return;
  if (!(await isJournalInsightsOptedIn())) return;
  await runAnalysis(entry);
}

/** Dev / admin: tag now, ignoring the 10-minute settle. */
export async function rerunJournalEntryAnalysis(
  entry: JournalEntry,
): Promise<boolean> {
  if (!(await isJournalInsightsOptedIn())) return false;
  const prev = pending.get(entry.id);
  if (prev) {
    clearTimeout(prev.timer);
    pending.delete(entry.id);
  }
  return runAnalysis(entry, { force: true });
}

/** Run any pending settles now (e.g. rare flush paths). */
export async function flushPendingJournalEntryAnalyses(): Promise<void> {
  const items = [...pending.values()];
  pending.clear();
  for (const p of items) clearTimeout(p.timer);
  if (!items.length) return;
  if (!(await isJournalInsightsOptedIn())) return;
  for (const p of items) {
    await runAnalysis(p.entry);
  }
}

/**
 * Tag entries that have never been analysed (opt-in / Insights open).
 * Newest first, capped per run.
 */
export async function backfillJournalEntryAnalyses(opts?: {
  max?: number;
  onProgress?: (remaining: number) => void;
}): Promise<number> {
  if (!(await isJournalInsightsOptedIn())) return 0;
  const max = opts?.max ?? 40;
  const todo = loadJournalStore()
    .entries.filter(
      (e) => entryEligible(e) && !getEntryAnalysis(e.id) && !pending.has(e.id),
    )
    .sort(
      (a, b) =>
        Date.parse(journalEntryDateIso(b)) - Date.parse(journalEntryDateIso(a)),
    )
    .slice(0, max);
  let done = 0;
  for (const entry of todo) {
    opts?.onProgress?.(todo.length - done);
    if (await runAnalysis(entry, { force: true })) done += 1;
  }
  opts?.onProgress?.(0);
  return done;
}
