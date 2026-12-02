/**
 * new@consciously.live — always-empty test account helpers (device wipe).
 * Key format matches account-scoped-storage (`base:email`) without importing it
 * (avoids a cycle with auth-session).
 */

export const ALWAYS_NEW_EMAIL = "new@consciously.live";

export function isAlwaysNewAccountEmail(
  email: string | null | undefined,
): boolean {
  return Boolean(email?.trim().toLowerCase() === ALWAYS_NEW_EMAIL);
}

const LOCAL_BASE_KEYS = [
  "mm_heal_v1",
  "mm_focus_session_history_v2",
  "mm_onboarding_v1",
  "mm_get_set_up_v1",
  "mm_guest_expected_themes_v1",
] as const;

function scopedKey(base: string, scope: string): string {
  return `${base}:${scope}`;
}

/** Clear account-scoped product caches for new@ on this device. */
export function wipeAlwaysNewLocalDeviceData(email = ALWAYS_NEW_EMAIL): void {
  if (typeof window === "undefined") return;
  const scope = email.trim().toLowerCase() || ALWAYS_NEW_EMAIL;
  try {
    for (const base of LOCAL_BASE_KEYS) {
      window.localStorage.removeItem(scopedKey(base, scope));
    }
    window.localStorage.removeItem("mm_guest_device_seed_applied_v1");
    window.sessionStorage.removeItem(
      scopedKey("mm_get_set_up_hidden_visit", scope),
    );
  } catch {
    /* */
  }
}
