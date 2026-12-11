/**
 * After password-guest sign-in / reset, pull Heal + Focus from the server
 * device-seed blob (those stores are otherwise local-only).
 */

import { isDemoGuestAccount } from "@/lib/auth-session";
import { fetchGuestDeviceSeed } from "@/lib/medimade-api";
import {
  loadHealStore,
  saveHealStore,
  type HealStoreV1,
} from "@/lib/heal-store";
import {
  FOCUS_SESSION_HISTORY_KEY,
  type FocusSessionRecord,
} from "@/lib/focus-session-history";
import {
  accountScopedKey,
  readAccountLocalStorage,
  removeAccountLocalStorage,
  writeAccountLocalStorage,
} from "@/lib/account-scoped-storage";
import {
  contentHashForEntry,
  upsertEntryAnalysis,
} from "@/lib/journal-history-insights";
import { loadJournalStore } from "@/lib/journal-storage";
import {
  writeStoredSupportCountry,
  writeStoredSupportNation,
} from "@/lib/support-country";

/** Per-account — store last applied seed.seededAt (unique on every Reset). */
const APPLIED_KEY = "mm_guest_device_seed_applied_v1";
export const GUEST_EXPECTED_THEMES_KEY = "mm_guest_expected_themes_v1";

function mergeById<T extends { id: string }>(
  local: T[] | undefined,
  seed: T[] | undefined,
): T[] {
  const map = new Map<string, T>();
  for (const row of local ?? []) map.set(row.id, row);
  for (const row of seed ?? []) map.set(row.id, row);
  return [...map.values()];
}

/** Pack seed UPDATES on top — seed wins same ids; keep local-only rows. */
function mergeHealSeedOnTop(local: HealStoreV1, seed: HealStoreV1): HealStoreV1 {
  return {
    ...local,
    v: 1,
    items: mergeById(local.items, seed.items),
    entries: mergeById(local.entries, seed.entries),
    reframes: mergeById(local.reframes, seed.reframes),
    manifestLinks: mergeById(local.manifestLinks, seed.manifestLinks),
    updates: mergeById(local.updates, seed.updates),
    views: mergeById(local.views, seed.views),
    exercises: mergeById(local.exercises, seed.exercises),
    actions: mergeById(local.actions, seed.actions),
    checkins: mergeById(local.checkins, seed.checkins),
    moodConfirms: mergeById(local.moodConfirms, seed.moodConfirms),
    qualityCheckins: mergeById(local.qualityCheckins, seed.qualityCheckins),
    qualityStateHistory: mergeById(
      local.qualityStateHistory,
      seed.qualityStateHistory,
    ),
    practiceDrafts: mergeById(local.practiceDrafts, seed.practiceDrafts),
    practiceRuns: mergeById(local.practiceRuns, seed.practiceRuns),
    smallWins: mergeById(local.smallWins, seed.smallWins),
    findingEntries: mergeById(local.findingEntries, seed.findingEntries),
    helpThings: mergeById(local.helpThings, seed.helpThings),
    helpTries: mergeById(local.helpTries, seed.helpTries),
    photos: { ...(local.photos ?? {}), ...(seed.photos ?? {}) },
    shareWithChat: local.shareWithChat,
    shareWithInsights: local.shareWithInsights,
  };
}

/**
 * Forget the last applied seed so the next hydrate pulls Heal/Focus again.
 * Call after Admin › Reset and before Sign in as.
 */
export function clearGuestDeviceSeedApplied(email?: string): void {
  if (typeof window === "undefined") return;
  try {
    if (email?.trim()) {
      window.localStorage.removeItem(
        accountScopedKey(APPLIED_KEY, email.trim().toLowerCase()),
      );
      // Legacy unscoped key from before account-scoping.
      window.localStorage.removeItem(APPLIED_KEY);
      return;
    }
    removeAccountLocalStorage(APPLIED_KEY);
    window.localStorage.removeItem(APPLIED_KEY);
  } catch {
    /* */
  }
}

export async function hydrateGuestDeviceSeedIfNeeded(): Promise<void> {
  if (typeof window === "undefined") return;
  if (!isDemoGuestAccount()) return;
  try {
    const seed = await fetchGuestDeviceSeed();
    if (!seed) return;
    // seededAt changes on every Reset / auto-reseed — never key off fixture
    // content hash alone (same hash after Reset skipped apply and left stale Heal).
    // Was: const token = seed.seededAt;
    // The server shifts Heal/Focus dates per device (first-launch date); the
    // signature changes when that shift changes, so dates re-apply as an overlay
    // even when seededAt is unchanged (consciously-guest-recent-dates-v3).
    const shiftSig = seed.guestDateShift?.signature;
    const token = shiftSig ? `${seed.seededAt}#${shiftSig}` : seed.seededAt;
    const last = readAccountLocalStorage(APPLIED_KEY);
    if (last && last === token) return;

    // First apply / after Reset (no applied marker): replace from seed.
    // Later overlay (pack seed UPDATE): merge on top of local usage.
    const overlay = Boolean(last);
    const heal = seed.heal as HealStoreV1;
    if (heal && heal.v === 1 && Array.isArray(heal.items)) {
      saveHealStore(overlay ? mergeHealSeedOnTop(loadHealStore(), heal) : heal);
    }
    const sessions = seed.focusSessions as FocusSessionRecord[];
    if (Array.isArray(sessions)) {
      if (overlay) {
        try {
          const raw = readAccountLocalStorage(FOCUS_SESSION_HISTORY_KEY);
          const parsed = raw
            ? (JSON.parse(raw) as { sessions?: FocusSessionRecord[] })
            : null;
          const local = Array.isArray(parsed?.sessions) ? parsed!.sessions! : [];
          const merged = mergeById(local, sessions);
          writeAccountLocalStorage(
            FOCUS_SESSION_HISTORY_KEY,
            JSON.stringify({ sessions: merged, outsideTicks: [] }),
          );
        } catch {
          writeAccountLocalStorage(
            FOCUS_SESSION_HISTORY_KEY,
            JSON.stringify({ sessions, outsideTicks: [] }),
          );
        }
      } else {
        writeAccountLocalStorage(
          FOCUS_SESSION_HISTORY_KEY,
          JSON.stringify({ sessions, outsideTicks: [] }),
        );
      }
    }
    const expected = (seed as { expectedThemes?: Record<string, string[]> })
      .expectedThemes;
    if (expected && typeof expected === "object") {
      writeAccountLocalStorage(
        GUEST_EXPECTED_THEMES_KEY,
        JSON.stringify(expected),
      );
      // Seed analyses so theme-matched journal rows appear under Might be related
      // / Came up again (consciously-heal-small-wins-seed).
      const journal = loadJournalStore();
      for (const [entryId, themes] of Object.entries(expected)) {
        if (!Array.isArray(themes) || !themes.length) continue;
        const entry = journal.entries.find((e) => e.id === entryId);
        if (!entry) continue;
        upsertEntryAnalysis({
          entryId,
          contentHash: contentHashForEntry(entry),
          analyzedAt: new Date().toISOString(),
          tone: 0,
          themes: themes.map((theme) => ({
            theme,
            sentences: [],
            tone: 0,
          })),
          notableSentences: [],
        });
      }
    }
    // Guest Heal support country (heal-support-bottom-v2) — GB / England.
    if (typeof seed.supportCountry === "string" && seed.supportCountry.trim()) {
      writeStoredSupportCountry(seed.supportCountry);
    }
    if (typeof seed.supportNation === "string" && seed.supportNation.trim()) {
      writeStoredSupportNation(seed.supportNation);
    }
    writeAccountLocalStorage(APPLIED_KEY, token);
    // Drop legacy unscoped marker so it can't block a later apply.
    try {
      window.localStorage.removeItem(APPLIED_KEY);
    } catch {
      /* */
    }
  } catch (e) {
    console.warn("guest device seed hydrate failed", e);
  }
}

export function readGuestExpectedThemes(): Record<string, string[]> {
  if (typeof window === "undefined") return {};
  try {
    const raw = readAccountLocalStorage(GUEST_EXPECTED_THEMES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return {};
    const out: Record<string, string[]> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (Array.isArray(v)) {
        out[k] = v.filter((t): t is string => typeof t === "string");
      }
    }
    return out;
  } catch {
    return {};
  }
}
