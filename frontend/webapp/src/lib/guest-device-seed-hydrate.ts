/**
 * After password-guest sign-in / reset, pull Heal + Focus from the server
 * device-seed blob (those stores are otherwise local-only).
 */

import { isDemoGuestAccount } from "@/lib/auth-session";
import { fetchGuestDeviceSeed } from "@/lib/medimade-api";
import { saveHealStore, type HealStoreV1 } from "@/lib/heal-store";
import {
  FOCUS_SESSION_HISTORY_KEY,
  type FocusSessionRecord,
} from "@/lib/focus-session-history";
import {
  readAccountLocalStorage,
  writeAccountLocalStorage,
} from "@/lib/account-scoped-storage";
import {
  writeStoredSupportCountry,
  writeStoredSupportNation,
} from "@/lib/support-country";

const APPLIED_KEY = "mm_guest_device_seed_applied_v1";
export const GUEST_EXPECTED_THEMES_KEY = "mm_guest_expected_themes_v1";

export async function hydrateGuestDeviceSeedIfNeeded(): Promise<void> {
  if (typeof window === "undefined") return;
  if (!isDemoGuestAccount()) return;
  try {
    const seed = await fetchGuestDeviceSeed();
    if (!seed) return;
    const last = window.localStorage.getItem(APPLIED_KEY);
    if (last && last === seed.seededAt) return;

    const heal = seed.heal as HealStoreV1;
    if (heal && heal.v === 1 && Array.isArray(heal.items)) {
      saveHealStore(heal);
    }
    const sessions = seed.focusSessions as FocusSessionRecord[];
    if (Array.isArray(sessions)) {
      writeAccountLocalStorage(
        FOCUS_SESSION_HISTORY_KEY,
        JSON.stringify({ sessions, outsideTicks: [] }),
      );
    }
    const expected = (seed as { expectedThemes?: Record<string, string[]> })
      .expectedThemes;
    if (expected && typeof expected === "object") {
      writeAccountLocalStorage(
        GUEST_EXPECTED_THEMES_KEY,
        JSON.stringify(expected),
      );
    }
    // Guest Heal support country (heal-support-bottom-v2) — GB / England.
    if (typeof seed.supportCountry === "string" && seed.supportCountry.trim()) {
      writeStoredSupportCountry(seed.supportCountry);
    }
    if (typeof seed.supportNation === "string" && seed.supportNation.trim()) {
      writeStoredSupportNation(seed.supportNation);
    }
    window.localStorage.setItem(APPLIED_KEY, seed.seededAt);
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
