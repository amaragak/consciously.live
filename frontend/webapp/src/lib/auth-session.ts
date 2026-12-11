/**
 * Client session: access JWT + refresh token in localStorage (same browser profile).
 * HttpOnly cookies are still set when the browser allows them; body refresh is the
 * durable fallback so cross-origin / localhost cookie blocks cannot sign you out.
 *
 * Explicit Log out: clearMedimadeSession() (wipes identity + local stores).
 * Definitive refresh failure with no usable access JWT: demoteUnusableAccessSession()
 * drops access + ACTIVE (and refresh when expired/missing/invalid) so the shell
 * offers login instead of "Signed in as …" with empty cloud data. Parallel-tab
 * rotation is handled by retries + adopting a live JWT from storage first.
 */

import { HAS_SESSION_HINT_COOKIE } from "@/lib/auth-hint-cookie";
import {
  ALWAYS_NEW_EMAIL,
  isAlwaysNewAccountEmail,
  wipeAlwaysNewLocalDeviceData,
} from "@/lib/always-new-account";

export { ALWAYS_NEW_EMAIL, isAlwaysNewAccountEmail };

const EMAIL_KEY = "mm_session_email_v1";
const DISPLAY_NAME_KEY = "mm_session_display_name_v1";
const ACTIVE_KEY = "mm_session_active_v1";
/** Durable access JWT for same-profile reloads (XSS tradeoff accepted for session stickiness). */
const ACCESS_JWT_KEY = "mm_session_access_jwt_v1";
/** Durable refresh token when third-party cookies are blocked. */
const REFRESH_TOKEN_KEY = "mm_session_refresh_v1";
/** Legacy — migrated into ACCESS_JWT_KEY then removed. */
const LEGACY_JWT_KEY = "mm_session_jwt_v1";
/** Legacy client-only guest flag — cleared on real login / logout. */
const LEGACY_GUEST_KEY = "mm_session_guest_v1";
/**
 * API origin this browser session was minted against.
 * When CI switches stacks (Medimade → Consciously), JWTs signed with the old
 * secret must be dropped or handoff/API calls fail with opaque 401s.
 */
const SESSION_API_BASE_KEY = "mm_session_api_base_v1";

/**
 * Same-origin rendering hint for Next.js (not a credential).
 * Lets the server pick logged-in vs marketing chrome without seeing the JWT.
 */
export { HAS_SESSION_HINT_COOKIE };
const HAS_SESSION_HINT_MAX_AGE_SEC = 30 * 24 * 60 * 60; // 30d — align with refresh TTL

/** Survive HMR so parallel refresh rotations cannot race across module instances. */
const REFRESH_LOCK_KEY = "__mm_ensure_session_inflight__";

function setHasSessionHintCookie(): void {
  if (typeof document === "undefined") return;
  try {
    const secure =
      typeof window !== "undefined" && window.location.protocol === "https:"
        ? "; Secure"
        : "";
    document.cookie = `${HAS_SESSION_HINT_COOKIE}=1; Path=/; Max-Age=${HAS_SESSION_HINT_MAX_AGE_SEC}; SameSite=Lax${secure}`;
  } catch {
    /* */
  }
}

function clearHasSessionHintCookie(): void {
  if (typeof document === "undefined") return;
  try {
    const secure =
      typeof window !== "undefined" && window.location.protocol === "https:"
        ? "; Secure"
        : "";
    document.cookie = `${HAS_SESSION_HINT_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax${secure}`;
  } catch {
    /* */
  }
}

/** Refresh the same-origin SSR hint after client confirms a live session. */
export function ensureHasSessionHintCookie(): void {
  setHasSessionHintCookie();
}

let memoryAccessJwt: string | null = null;
let refreshInFlight: Promise<boolean> | null = null;
let accessRefreshTimer: ReturnType<typeof setTimeout> | null = null;
let visibilityBound = false;
let hydratedFromStorage = false;

/** Fallback if JWT exp cannot be parsed — refresh ~10 minutes before a 1h token. */
const ACCESS_REFRESH_FALLBACK_MS = 50 * 60 * 1000;
const ACCESS_REFRESH_MIN_MS = 60 * 1000;
const ACCESS_REFRESH_LEAD_MS = 5 * 60 * 1000;

type RefreshLockHolder = { promise: Promise<boolean> };

function getRefreshLock(): RefreshLockHolder | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as Record<string, RefreshLockHolder | undefined>;
  return w[REFRESH_LOCK_KEY] ?? null;
}

function setRefreshLock(holder: RefreshLockHolder | null): void {
  if (typeof window === "undefined") return;
  const w = window as unknown as Record<string, RefreshLockHolder | undefined>;
  if (holder) w[REFRESH_LOCK_KEY] = holder;
  else delete w[REFRESH_LOCK_KEY];
}

function clearAccessRefreshTimer(): void {
  if (accessRefreshTimer) {
    clearTimeout(accessRefreshTimer);
    accessRefreshTimer = null;
  }
}

function readJwtExpMs(jwt: string): number | null {
  try {
    const parts = jwt.split(".");
    if (parts.length < 2) return null;
    const pad = parts[1]!.length % 4 === 0 ? "" : "=".repeat(4 - (parts[1]!.length % 4));
    const b64 = parts[1]!.replace(/-/g, "+").replace(/_/g, "/") + pad;
    const payload = JSON.parse(atob(b64)) as { exp?: unknown };
    if (typeof payload.exp !== "number" || !Number.isFinite(payload.exp)) return null;
    return payload.exp * 1000;
  } catch {
    return null;
  }
}

/** Access JWT is present and not expired (with a small skew). */
export function isMedimadeAccessJwtUsable(jwt: string | null | undefined): boolean {
  if (!jwt?.trim()) return false;
  const expMs = readJwtExpMs(jwt);
  // Unparseable tokens are not "usable" — force a refresh rather than shipping 401s.
  if (!expMs) return false;
  return expMs - Date.now() > 30_000;
}

function accessJwtNeedsRefresh(jwt: string | null): boolean {
  if (!jwt) return true;
  const expMs = readJwtExpMs(jwt);
  if (!expMs) return true; // unparseable — refresh before trusting it
  return expMs - Date.now() <= ACCESS_REFRESH_LEAD_MS;
}

function scheduleAccessRefresh(): void {
  if (typeof window === "undefined") return;
  clearAccessRefreshTimer();
  const jwt = memoryAccessJwt;
  let delay = ACCESS_REFRESH_FALLBACK_MS;
  if (jwt) {
    const expMs = readJwtExpMs(jwt);
    if (expMs) {
      delay = Math.max(ACCESS_REFRESH_MIN_MS, expMs - Date.now() - ACCESS_REFRESH_LEAD_MS);
    }
  }
  accessRefreshTimer = setTimeout(() => {
    accessRefreshTimer = null;
    void ensureMedimadeSession({ force: true });
  }, delay);
  bindVisibilityRefresh();
}

function bindVisibilityRefresh(): void {
  if (typeof window === "undefined" || visibilityBound) return;
  visibilityBound = true;
  const kick = () => {
    if (!isMedimadeSessionActive()) return;
    if (document.visibilityState && document.visibilityState !== "visible") return;
    // Soft kick only — forced refresh on every focus races tabs and signs people out.
    void ensureMedimadeSession({ force: false });
  };
  document.addEventListener("visibilitychange", kick);
  window.addEventListener("focus", kick);
}

function normalizeStoredJwt(raw: string): string | null {
  let t = raw.trim();
  if (
    (t.startsWith('"') && t.endsWith('"')) ||
    (t.startsWith("'") && t.endsWith("'"))
  ) {
    t = t.slice(1, -1).trim();
  }
  t = t.replace(/^Bearer\s+/i, "").trim();
  return t || null;
}

function readStorage(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    const t = window.localStorage.getItem(key)?.trim();
    return t || null;
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string | null): void {
  if (typeof window === "undefined") return;
  try {
    if (value) window.localStorage.setItem(key, value);
    else window.localStorage.removeItem(key);
  } catch {
    /* */
  }
}

function hydrateAccessJwtFromStorage(): void {
  if (typeof window === "undefined") return;
  if (!hydratedFromStorage) {
    hydratedFromStorage = true;
    try {
      const modern = normalizeStoredJwt(readStorage(ACCESS_JWT_KEY) ?? "");
      const legacy = normalizeStoredJwt(readStorage(LEGACY_JWT_KEY) ?? "");
      const jwt = modern || legacy;
      if (jwt) {
        memoryAccessJwt = jwt;
        if (!modern) writeStorage(ACCESS_JWT_KEY, jwt);
      }
      writeStorage(LEGACY_JWT_KEY, null);
      window.addEventListener("storage", (ev) => {
        if (ev.key === ACCESS_JWT_KEY) {
          const next = normalizeStoredJwt(ev.newValue ?? "");
          memoryAccessJwt = next;
          if (next) scheduleAccessRefresh();
        }
        if (ev.key === REFRESH_TOKEN_KEY && ev.newValue) {
          // Another tab rotated — keep sticky session; next refresh uses new token.
        }
        if (ev.key === ACTIVE_KEY && ev.newValue !== "1") {
          // Only explicit logout in another tab clears activity. Do not wipe JWT
          // here on a transient null write race.
          if (ev.newValue === null || ev.newValue === "") {
            memoryAccessJwt = null;
          }
        }
      });
    } catch {
      /* */
    }
    return;
  }
  // Re-read after another tab may have rotated tokens.
  const modern = normalizeStoredJwt(readStorage(ACCESS_JWT_KEY) ?? "");
  if (modern) memoryAccessJwt = modern;
}

type RefreshTokenStore = {
  read: () => string | null;
  write: (token: string | null) => void;
};

/** Native app: Keychain / Keystore replaces localStorage for the refresh token. */
let refreshTokenStore: RefreshTokenStore | null = null;

export function setRefreshTokenStore(store: RefreshTokenStore | null): void {
  refreshTokenStore = store;
}

/** Opaque refresh token for POST /auth/refresh body when cookies are blocked. */
export function getMedimadeRefreshToken(): string | null {
  return refreshTokenStore ? refreshTokenStore.read() : readStorage(REFRESH_TOKEN_KEY);
}

export function setMedimadeRefreshToken(token: string | null): void {
  const t = token?.trim() || null;
  if (refreshTokenStore) refreshTokenStore.write(t);
  else writeStorage(REFRESH_TOKEN_KEY, t);
}

export function getMedimadeSessionJwt(): string | null {
  if (typeof window === "undefined") return null;
  hydrateAccessJwtFromStorage();
  return memoryAccessJwt;
}

export function getMedimadeSessionEmail(): string | null {
  return readStorage(EMAIL_KEY);
}

/** JWT `sub` (user id) for diagnostics / support. */
export function getMedimadeSessionUserId(): string | null {
  const jwt = getMedimadeSessionJwt();
  if (!jwt) return null;
  try {
    const parts = jwt.split(".");
    if (parts.length < 2 || !parts[1]) return null;
    const pad =
      parts[1].length % 4 === 0 ? "" : "=".repeat(4 - (parts[1].length % 4));
    const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/") + pad;
    const payload = JSON.parse(atob(b64)) as { sub?: unknown };
    return typeof payload.sub === "string" && payload.sub.trim()
      ? payload.sub.trim()
      : null;
  } catch {
    return null;
  }
}

/** Shared Continue-as-guest account (JWT session + cloud stores). */
/* Was: personal mailbox used as the shared guest before consciously-guest-account-v4.
export const MEDIMADE_GUEST_ACCOUNT_EMAIL = "alexmaragakis@hotmail.co.uk";
*/
export const MEDIMADE_GUEST_ACCOUNT_EMAIL = "guest@consciously.live";

/** Password demo guests: guest@ / guest02@consciously.live (Sam persona). */
export function isDemoGuestAccountEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return /^guest(?:0*[1-9]\d*)?@consciously\.live$/i.test(email.trim());
}

export function isDemoGuestAccount(): boolean {
  return isDemoGuestAccountEmail(getMedimadeSessionEmail());
}

export function isAlwaysNewAccount(): boolean {
  return isAlwaysNewAccountEmail(getMedimadeSessionEmail());
}

export function isMedimadeGuestAccount(): boolean {
  const email = getMedimadeSessionEmail()?.trim().toLowerCase();
  return (
    email === MEDIMADE_GUEST_ACCOUNT_EMAIL.toLowerCase() ||
    isDemoGuestAccountEmail(email) ||
    isAlwaysNewAccountEmail(email)
  );
}

export function getMedimadeSessionDisplayName(): string | null {
  return readStorage(DISPLAY_NAME_KEY);
}

/** True if we have an access JWT or a remembered signed-in flag. */
export function isMedimadeSessionActive(): boolean {
  if (typeof window === "undefined") return false;
  // Drop legacy client-only guest sessions (no JWT) — guest is a real account now.
  if (readStorage(LEGACY_GUEST_KEY) === "1" && !memoryAccessJwt) {
    try {
      window.localStorage.removeItem(LEGACY_GUEST_KEY);
      window.localStorage.removeItem(ACTIVE_KEY);
      window.localStorage.removeItem(DISPLAY_NAME_KEY);
    } catch {
      /* */
    }
  }
  hydrateAccessJwtFromStorage();
  if (memoryAccessJwt) return true;
  return readStorage(ACTIVE_KEY) === "1";
}

export function setMedimadeSession(
  token: string,
  email?: string | null,
  displayName?: string | null,
  refreshToken?: string | null,
): void {
  if (typeof window === "undefined") return;
  try {
    const jwt = normalizeStoredJwt(token);
    if (!jwt) return;
    // Always-new: clear leftover device state before the session sticks.
    if (isAlwaysNewAccountEmail(email)) {
      wipeAlwaysNewLocalDeviceData(email!);
    }
    memoryAccessJwt = jwt;
    writeStorage(LEGACY_GUEST_KEY, null);
    writeStorage(ACCESS_JWT_KEY, jwt);
    writeStorage(LEGACY_JWT_KEY, null);
    writeStorage(ACTIVE_KEY, "1");
    if (typeof email === "string" && email.trim()) {
      writeStorage(EMAIL_KEY, email.trim());
    } else if (email === null) {
      writeStorage(EMAIL_KEY, null);
    }
    if (typeof displayName === "string" && displayName.trim()) {
      writeStorage(DISPLAY_NAME_KEY, displayName.trim());
    } else if (displayName === null) {
      writeStorage(DISPLAY_NAME_KEY, null);
    }
    if (refreshToken !== undefined) {
      setMedimadeRefreshToken(refreshToken);
    }
    setHasSessionHintCookie();
    scheduleAccessRefresh();
    window.dispatchEvent(new Event("medimade-session-changed"));
  } catch {
    /* */
  }
}

/**
 * When the baked-in API base changes (e.g. MedimadeBackend → ConsciouslyBackend),
 * drop JWTs signed by the previous stack so handoff/API calls are not opaque 401s.
 */
export function reconcileMedimadeSessionWithApiBase(apiBase: string): void {
  if (typeof window === "undefined") return;
  const next = apiBase.trim().replace(/\/$/, "");
  if (!next) return;
  const prev = readStorage(SESSION_API_BASE_KEY);
  if (prev === next) return;

  // Bound to a different API, or legacy session from before this key existed.
  const hasCreds = Boolean(
    memoryAccessJwt ||
      readStorage(ACCESS_JWT_KEY) ||
      getMedimadeRefreshToken() ||
      readStorage(ACTIVE_KEY) === "1",
  );
  if (prev || hasCreds) {
    clearMedimadeSession();
  }
  writeStorage(SESSION_API_BASE_KEY, next);
}

/** Explicit Log out, or API-base cutover via `reconcileMedimadeSessionWithApiBase`. */
export function clearMedimadeSession(): void {
  if (typeof window === "undefined") return;
  const refreshForLogout = getMedimadeRefreshToken();
  const emailBefore = getMedimadeSessionEmail();
  if (isAlwaysNewAccountEmail(emailBefore)) {
    wipeAlwaysNewLocalDeviceData(emailBefore!);
  }
  memoryAccessJwt = null;
  clearAccessRefreshTimer();
  try {
    window.localStorage.removeItem(LEGACY_JWT_KEY);
    window.localStorage.removeItem(ACCESS_JWT_KEY);
    window.localStorage.removeItem(REFRESH_TOKEN_KEY);
    refreshTokenStore?.write(null);
    window.localStorage.removeItem(EMAIL_KEY);
    window.localStorage.removeItem(DISPLAY_NAME_KEY);
    window.localStorage.removeItem(ACTIVE_KEY);
    window.localStorage.removeItem(LEGACY_GUEST_KEY);
    window.localStorage.removeItem(SESSION_API_BASE_KEY);
  } catch {
    /* */
  }
  clearHasSessionHintCookie();
  // Wipe before notifying UI so a fast re-login cannot revive stale memory.
  void import("@/lib/ideate-cloud")
    .then((m) => {
      m.wipeIdeateDeviceData({ clearBackup: true });
    })
    .finally(() => {
      try {
        // Clear unsigned-device cache after account session ends.
        void import("@/lib/journal-storage").then((j) => {
          j.resetJournalLocalToGuestInitialImport();
        });
        // Native offline downloads are per-account — wipe on sign-out.
        void import("@/lib/native/offline-downloads").then((o) => {
          if (o.offlineDownloadsEnabled()) {
            void o.clearAllOfflineDownloads();
          }
        });
        window.dispatchEvent(new Event("medimade-session-changed"));
      } catch {
        /* */
      }
    });
  // Best-effort server logout (clears HttpOnly refresh cookie + Dynamo row).
  // For new@ this also triggers the server-side product wipe.
  void import("@/lib/medimade-api")
    .then((m) => m.logoutMedimadeSessionRemote(refreshForLogout))
    .catch(() => {
      /* */
    });
}

/**
 * Drop dead access credentials so the shell stops looking "signed in".
 * Keeps email/displayName for login copy. Does not wipe local product data
 * (unlike clearMedimadeSession / Log out).
 */
function demoteUnusableAccessSession(opts?: {
  /** Definitive refresh failure — also drop the refresh token. */
  clearRefresh?: boolean;
}): void {
  if (typeof window === "undefined") return;
  memoryAccessJwt = null;
  clearAccessRefreshTimer();
  writeStorage(ACCESS_JWT_KEY, null);
  writeStorage(LEGACY_JWT_KEY, null);
  writeStorage(ACTIVE_KEY, null);
  if (opts?.clearRefresh) setMedimadeRefreshToken(null);
  clearHasSessionHintCookie();
  try {
    window.dispatchEvent(new Event("medimade-session-changed"));
  } catch {
    /* */
  }
}

/**
 * First paint of the shell. A usable access token opens the app immediately.
 * No remembered session opens the signed-out screen. Anything else waits
 * for a refresh, and must not invent a page of placeholder cards.
 */
export function bootMedimadeAuthGate(): "in" | "out" | "pending" {
  if (typeof window === "undefined") return "pending";
  hydrateAccessJwtFromStorage();
  if (
    isMedimadeAccessJwtUsable(memoryAccessJwt) &&
    !accessJwtNeedsRefresh(memoryAccessJwt)
  ) {
    return "in";
  }
  if (!isMedimadeSessionActive() && !getMedimadeSessionEmail()) return "out";
  return "pending";
}

/**
 * Keep remembered session chrome for local offline use when the API is
 * unreachable. Cloud calls still fail until refresh succeeds; the shell must
 * not bounce a logged-in user to login on airplane mode / captive Wi‑Fi.
 */
function retainStickySessionForOffline(): boolean {
  if (typeof window === "undefined") return false;
  if (!isMedimadeSessionActive() && !getMedimadeRefreshToken()) return false;
  // Keep ACTIVE so the shell stays in-app offline. Do not emit
  // medimade-session-changed — that re-enters ensure and can loop.
  writeStorage(ACTIVE_KEY, "1");
  setHasSessionHintCookie();
  return true;
}

/**
 * Restore / rotate access JWT from refresh cookie or durable local refresh token.
 * Safe to call often — coalesces concurrent calls (including across HMR).
 *
 * Returns true when a usable access JWT is available, or when a remembered
 * session is retained for offline use (API unreachable / network error).
 * On definitive refresh failure with no live access token, demotes sticky
 * "signed in" chrome so the shell offers login — not an empty middle state.
 * Explicit Log out (clearMedimadeSession) still wipes identity + local stores.
 */
export async function ensureMedimadeSession(opts?: {
  force?: boolean;
}): Promise<boolean> {
  if (typeof window === "undefined") return false;
  hydrateAccessJwtFromStorage();
  if (
    !opts?.force &&
    isMedimadeAccessJwtUsable(memoryAccessJwt) &&
    !accessJwtNeedsRefresh(memoryAccessJwt)
  ) {
    scheduleAccessRefresh();
    return true;
  }
  if (!isMedimadeSessionActive() && !getMedimadeSessionEmail()) return false;

  const existingLock = getRefreshLock();
  if (existingLock) return existingLock.promise;
  if (refreshInFlight) return refreshInFlight;

  const previousJwt = memoryAccessJwt;
  const hadStickySession =
    isMedimadeSessionActive() || Boolean(getMedimadeRefreshToken());

  const run = (async () => {
    try {
      const { refreshMedimadeSessionRemote } = await import("@/lib/medimade-api");
      const result = await refreshMedimadeSessionRemote();
      if (result.status === "ok" && result.token) {
        setMedimadeSession(
          result.token,
          result.email,
          result.displayName,
          result.refreshToken ?? undefined,
        );
        return true;
      }

      // Another tab may have rotated — adopt newer access JWT / refresh from storage.
      hydrateAccessJwtFromStorage();
      if (isMedimadeAccessJwtUsable(memoryAccessJwt)) {
        scheduleAccessRefresh();
        return true;
      }

      if (previousJwt && isMedimadeAccessJwtUsable(previousJwt)) {
        memoryAccessJwt = previousJwt;
        writeStorage(ACCESS_JWT_KEY, previousJwt);
        scheduleAccessRefresh();
        return true;
      }

      const definitive =
        result.status === "expired" ||
        result.status === "missing" ||
        result.status === "invalid";

      // Unreachable API / gateway noise — keep local session for offline mode.
      if (!definitive && hadStickySession) {
        if (previousJwt) {
          memoryAccessJwt = previousJwt;
          writeStorage(ACCESS_JWT_KEY, previousJwt);
        }
        return retainStickySessionForOffline();
      }

      // Definitive refresh failure with a dead access JWT — demote to login.
      demoteUnusableAccessSession({ clearRefresh: definitive });
      return false;
    } catch {
      if (previousJwt && isMedimadeAccessJwtUsable(previousJwt)) {
        memoryAccessJwt = previousJwt;
        writeStorage(ACCESS_JWT_KEY, previousJwt);
        scheduleAccessRefresh();
        return true;
      }
      // Fetch threw (offline / DNS / timeout) — open the app offline.
      if (hadStickySession) {
        if (previousJwt) {
          memoryAccessJwt = previousJwt;
          writeStorage(ACCESS_JWT_KEY, previousJwt);
        }
        return retainStickySessionForOffline();
      }
      demoteUnusableAccessSession({ clearRefresh: false });
      return false;
    } finally {
      refreshInFlight = null;
      setRefreshLock(null);
    }
  })();

  refreshInFlight = run;
  setRefreshLock({ promise: run });
  return run;
}
