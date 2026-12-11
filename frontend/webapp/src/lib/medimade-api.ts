import {
  getGuestFirstLaunchDate,
  guestBlocks,
  isSharedGuestSession,
} from "@/lib/shared-guest";
import type { AssistantChatStoreV1 } from "./assistant-chat-storage";
import type { JournalStoreV2 } from "./journal-storage";
import {
  ensureMedimadeSession,
  getMedimadeSessionJwt,
  reconcileMedimadeSessionWithApiBase,
  setMedimadeSession,
} from "./auth-session";
import type { GenerationTimings } from "./meditation-analytics";
import type { MeditationCreationProvenance } from "./meditation-creation-provenance";
import type { MixerFactoryPreset } from "./mixer-factory-presets";
import { normalizeFactoryPreset } from "./mixer-factory-presets";
import {
  normalizeBlogCategory,
  type BlogCategory,
} from "@/lib/blog-categories";
import {
  FIXED_SPEECH_PREVIEW_SPEED,
  speakerPreviewLoudDrySampleKey,
  speakerPreviewLoudFxSampleKey,
  withSpeakerSampleCacheBust,
} from "@/lib/speaker-sample-speed";
import {
  defaultDeliveryProfiles,
  defaultWpmFor,
  speechShareFromPauseRules as creditSpeechShare,
  type DeliveryProfiles,
} from "@/lib/delivery-profiles";

export {
  clearMedimadeSession,
  ensureMedimadeSession,
  getMedimadeSessionDisplayName,
  getMedimadeSessionEmail,
  getMedimadeSessionJwt,
  isMedimadeSessionActive,
  reconcileMedimadeSessionWithApiBase,
  setMedimadeSession,
} from "./auth-session";

/** `Authorization: Bearer …` when a session JWT is in memory. */
export function medimadeApiAuthHeaders(): Record<string, string> {
  const t = getMedimadeSessionJwt();
  return t ? { Authorization: `Bearer ${t}` } : {};
}

function sessionTokenForBody(): string | undefined {
  return getMedimadeSessionJwt() ?? undefined;
}

function meditationAudioJobStatusUrl(base: string, jobId: string): string {
  const token = sessionTokenForBody();
  const qs = token ? `?sessionToken=${encodeURIComponent(token)}` : "";
  return `${base}/meditation/audio/jobs/${encodeURIComponent(jobId)}${qs}`;
}

function meditationAudioAuthFailureMessage(
  status: number,
  apiError?: string | null,
): string | null {
  if (status !== 401) return null;
  return apiError?.trim() || "Could not authorize this request. Try Generate again.";
}

function medimadeJsonHeaders(): Record<string, string> {
  return { "Content-Type": "application/json", ...medimadeApiAuthHeaders() };
}

function isAuthSessionPath(url: string): boolean {
  try {
    const path = new URL(url).pathname;
    return (
      path.endsWith("/auth/refresh") ||
      path.endsWith("/auth/logout") ||
      path.endsWith("/auth/magic-link") ||
      path.endsWith("/auth/magic-link/verify") ||
      path.endsWith("/auth/guest") ||
      path.endsWith("/auth/cognito/config") ||
      path.endsWith("/auth/cognito/exchange") ||
      path.endsWith("/auth/social")
    );
  } catch {
    return false;
  }
}

/**
 * Guest sessions send the device's first-launch date so the server can show
 * every date as recent (consciously-guest-recent-dates-v3). Never sent for real
 * accounts or guest-source@.
 */
function withGuestFirstLaunchHeader(init?: RequestInit): RequestInit | undefined {
  if (!isSharedGuestSession()) return init;
  const headers = new Headers(init?.headers);
  headers.set("X-Guest-First-Launch", getGuestFirstLaunchDate());
  return { ...init, headers };
}

/**
 * Credentialed fetch so HttpOnly refresh/access cookies are sent to the API.
 * On 401 (except auth endpoints), rotates the refresh cookie once and retries.
 */
export async function medimadeFetch(
  input: string,
  init?: RequestInit,
): Promise<Response> {
  // Was: const res = await fetch(input, { ...init, credentials: "include" });
  const res = await fetch(input, {
    ...withGuestFirstLaunchHeader(init),
    credentials: "include",
  });
  if (res.status !== 401 || isAuthSessionPath(input)) return res;

  const refreshed = await ensureMedimadeSession({ force: true });
  if (!refreshed) return res;

  const headers = new Headers(init?.headers);
  const jwt = getMedimadeSessionJwt();
  if (jwt) headers.set("Authorization", `Bearer ${jwt}`);
  // Was: return fetch(input, { ...init, headers, credentials: "include" });
  return fetch(input, {
    ...withGuestFirstLaunchHeader({ ...init, headers }),
    credentials: "include",
  });
}

const MIX_LISTENER_STORAGE_KEY = "medimade.mix-listener-id";
const MIX_LISTENER_ID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Stable anonymous id so guest mix overrides persist in the listener mix table. */
export function getOrCreateMixListenerId(): string {
  if (typeof window === "undefined") return "";
  try {
    const existing = window.localStorage.getItem(MIX_LISTENER_STORAGE_KEY)?.trim() ?? "";
    if (MIX_LISTENER_ID_RE.test(existing)) return existing.toLowerCase();
    const id = crypto.randomUUID();
    window.localStorage.setItem(MIX_LISTENER_STORAGE_KEY, id);
    return id;
  } catch {
    return "";
  }
}

export type MedimadeChatTurn = { role: "user" | "assistant"; content: string };

export function getMedimadeApiBase(): string | null {
  const u = import.meta.env.VITE_MEDIMADE_API_URL;
  if (!u || typeof u !== "string") return null;
  const t = u.trim();
  if (!t) return null;
  const base = t.endsWith("/") ? t.slice(0, -1) : t;
  reconcileMedimadeSessionWithApiBase(base);
  return base;
}

/** Lambda Function URL for Script Lab generate-script (avoids API Gateway 30s timeout). */
export function getMedimadeScriptLabUrl(): string | null {
  const u = import.meta.env.VITE_MEDIMADE_SCRIPT_LAB_URL;
  if (!u || typeof u !== "string") return null;
  const t = u.trim();
  if (!t) return null;
  return t.endsWith("/") ? t.slice(0, -1) : t;
}

/** Sends a one-time sign-in link to the given email (no auth required). */
export async function requestMedimadeMagicLink(email: string): Promise<void> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const trimmed = email.trim().toLowerCase();
  if (!trimmed) throw new Error("Email is required");
  const origin =
    typeof window !== "undefined" ? window.location.origin : undefined;
  const res = await medimadeFetch(`${base}/auth/magic-link`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: trimmed,
      ...(origin ? { origin } : {}),
    }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    detail?: string;
  };
  if (!res.ok) {
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
}

/** Mint a one-time code so another origin can establish its own localStorage session. */
export async function createAuthHandoff(): Promise<string> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/auth/handoff/create`, {
    method: "POST",
    credentials: "include",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({
      ...(sessionTokenForBody() ? { sessionToken: sessionTokenForBody() } : {}),
    }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    handoffToken?: string;
    error?: string;
    detail?: string;
  };
  if (!res.ok || typeof data.handoffToken !== "string" || !data.handoffToken.trim()) {
    throw new Error(data.detail ?? data.error ?? "Could not create handoff");
  }
  return data.handoffToken.trim();
}

/** Exchange handoff code for access + refresh tokens (SPA boot). */
export async function redeemAuthHandoff(handoffToken: string): Promise<{
  token: string;
  refreshToken?: string;
  email: string;
  displayName: string | null;
}> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await fetch(`${base}/auth/handoff/redeem`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ handoffToken: handoffToken.trim() }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    token?: string;
    refreshToken?: string;
    email?: string;
    displayName?: string | null;
    error?: string;
    detail?: string;
  };
  if (!res.ok || typeof data.token !== "string" || !data.token.trim()) {
    throw new Error(data.detail ?? data.error ?? "Invalid or expired handoff");
  }
  return {
    token: data.token.trim(),
    refreshToken:
      typeof data.refreshToken === "string" && data.refreshToken.trim()
        ? data.refreshToken.trim()
        : undefined,
    email: typeof data.email === "string" ? data.email : "",
    displayName:
      typeof data.displayName === "string" && data.displayName.trim()
        ? data.displayName.trim()
        : null,
  };
}

/**
 * Log in as the shared guest account (JWT session + that account's cloud data).
 * Writes the session immediately — same path as magic-link verify.
 */
export async function loginAsMedimadeGuest(): Promise<MedimadeMagicLinkVerifyResult> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/auth/guest`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  const data = (await res.json().catch(() => ({}))) as {
    token?: string;
    refreshToken?: string;
    userId?: string;
    email?: string;
    needsProfileName?: unknown;
    displayName?: unknown;
    error?: string;
    detail?: string;
  };
  if (!res.ok || typeof data.token !== "string" || !data.token.trim()) {
    throw new Error(data.detail ?? data.error ?? res.statusText ?? "Guest login failed");
  }
  const displayName =
    typeof data.displayName === "string" && data.displayName.trim()
      ? data.displayName.trim()
      : "Guest";
  const result: MedimadeMagicLinkVerifyResult = {
    token: data.token.trim(),
    refreshToken:
      typeof data.refreshToken === "string" && data.refreshToken.trim()
        ? data.refreshToken.trim()
        : undefined,
    userId: typeof data.userId === "string" ? data.userId : "",
    email: typeof data.email === "string" ? data.email : "",
    needsProfileName: false,
    displayName,
    ...parseSessionPrivileges(data),
  };
  setMedimadeSession(
    result.token,
    result.email || null,
    result.displayName,
    result.refreshToken ?? null,
  );
  return result;
}

export type ConsciouslyRole = "user" | "admin";
export type ConsciouslyPlan = "free" | "paid" | "create" | "pro";

export type MedimadeMagicLinkVerifyResult = {
  token: string;
  refreshToken?: string;
  userId: string;
  email: string;
  needsProfileName: boolean;
  displayName: string | null;
  role: ConsciouslyRole;
  plan: ConsciouslyPlan;
};

function parseSessionPrivileges(data: {
  role?: unknown;
  plan?: unknown;
}): { role: ConsciouslyRole; plan: ConsciouslyPlan } {
  const plan =
    data.plan === "pro"
      ? "pro"
      : data.plan === "create"
        ? "create"
        : data.plan === "paid"
          ? "paid"
          : "free";
  return {
    role: data.role === "admin" ? "admin" : "user",
    plan,
  };
}

/** One in-flight (or settled) verify per magic token so React Strict Mode does not burn the token twice. */
const magicVerifyByToken = new Map<string, Promise<MedimadeMagicLinkVerifyResult>>();

/**
 * Exchanges a magic-link token for a session JWT. Does not write localStorage;
 * callers should call `setMedimadeSession` after any required name step.
 */
export async function verifyMedimadeMagicLink(
  token: string,
): Promise<MedimadeMagicLinkVerifyResult> {
  const t = token.trim();
  if (!t) throw new Error("Token is required");
  const existing = magicVerifyByToken.get(t);
  if (existing) return existing;

  const p = verifyMedimadeMagicLinkUncached(t);
  magicVerifyByToken.set(t, p);
  void p.catch(() => {
    magicVerifyByToken.delete(t);
  });
  return p;
}

async function verifyMedimadeMagicLinkUncached(
  t: string,
): Promise<MedimadeMagicLinkVerifyResult> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/auth/magic-link/verify`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token: t }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    token?: string;
    refreshToken?: string;
    userId?: string;
    email?: string;
    needsProfileName?: unknown;
    displayName?: unknown;
    error?: string;
    detail?: string;
  };
  if (!res.ok || typeof data.token !== "string" || !data.token.trim()) {
    throw new Error(data.detail ?? data.error ?? res.statusText ?? "Verification failed");
  }
  const displayName =
    typeof data.displayName === "string" && data.displayName.trim()
      ? data.displayName.trim()
      : null;
  const needsProfileName =
    typeof data.needsProfileName === "boolean"
      ? data.needsProfileName
      : !displayName;
  return {
    token: data.token.trim(),
    refreshToken:
      typeof data.refreshToken === "string" && data.refreshToken.trim()
        ? data.refreshToken.trim()
        : undefined,
    userId: typeof data.userId === "string" ? data.userId : "",
    email: typeof data.email === "string" ? data.email : "",
    needsProfileName,
    displayName,
    ...parseSessionPrivileges(data),
  };
}

/** POST a sign-in body; parse the shared session response shape. */
async function postSessionRequest(
  path: string,
  body: Record<string, unknown>,
  fallbackError: string,
): Promise<MedimadeMagicLinkVerifyResult> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}${path}`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as {
    token?: string;
    refreshToken?: string;
    userId?: string;
    email?: string;
    needsProfileName?: unknown;
    displayName?: unknown;
    role?: unknown;
    plan?: unknown;
    error?: string;
    detail?: string;
  };
  if (!res.ok || typeof data.token !== "string" || !data.token.trim()) {
    throw new Error(data.detail ?? data.error ?? fallbackError);
  }
  const displayName =
    typeof data.displayName === "string" && data.displayName.trim()
      ? data.displayName.trim()
      : null;
  return {
    token: data.token.trim(),
    refreshToken:
      typeof data.refreshToken === "string" && data.refreshToken.trim()
        ? data.refreshToken.trim()
        : undefined,
    userId: typeof data.userId === "string" ? data.userId : "",
    email: typeof data.email === "string" ? data.email : "",
    needsProfileName:
      typeof data.needsProfileName === "boolean" ? data.needsProfileName : !displayName,
    displayName,
    ...parseSessionPrivileges(data),
  };
}

/** 6-digit code from the sign-in email (same email as the magic link). */
export function verifyMedimadeMagicCode(
  email: string,
  code: string,
): Promise<MedimadeMagicLinkVerifyResult> {
  return postSessionRequest(
    "/auth/magic-link/verify",
    { email: email.trim(), code: code.replace(/\s+/g, "") },
    "That code didn’t work",
  );
}

/** Apple / Google ID token from the native plugin or Apple JS → session. */
export function signInWithSocialIdToken(opts: {
  provider: "apple" | "google";
  idToken: string;
  nonce?: string;
  name?: string | null;
}): Promise<MedimadeMagicLinkVerifyResult> {
  return postSessionRequest(
    "/auth/social",
    {
      provider: opts.provider,
      idToken: opts.idToken,
      ...(opts.nonce ? { nonce: opts.nonce } : {}),
      ...(opts.name?.trim() ? { name: opts.name.trim() } : {}),
    },
    "Sign-in failed",
  );
}

export type AuthEmailCheck = {
  next: "signin" | "signup";
  hasPassword: boolean;
  providers: ("apple" | "google")[];
  hasPasskey: boolean;
};

const DEVICE_ID_KEY = "mm_device_id";

/** Stable per-install id; lets /auth/email-check rate-limit per device. */
function authDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_ID_KEY);
    if (existing && /^[A-Za-z0-9-]{8,64}$/.test(existing)) return existing;
    const id = crypto.randomUUID();
    localStorage.setItem(DEVICE_ID_KEY, id);
    return id;
  } catch {
    return "";
  }
}

/** Email-first sign-in: does an account exist, and how can it sign in? */
export async function checkAuthEmail(email: string): Promise<AuthEmailCheck> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/auth/email-check`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ email: email.trim().toLowerCase(), deviceId: authDeviceId() }),
  });
  const data = (await res.json().catch(() => ({}))) as Partial<AuthEmailCheck> & { error?: string };
  if (!res.ok) throw new Error(data.error ?? "Couldn’t check that email. Try again.");
  const providers = Array.isArray(data.providers)
    ? data.providers.filter((p): p is "apple" | "google" => p === "apple" || p === "google")
    : [];
  return {
    next: data.next === "signin" ? "signin" : "signup",
    hasPassword: data.hasPassword === true,
    providers,
    hasPasskey: data.hasPasskey === true,
  };
}

/** Permanently delete the signed-in account and its data. */
export async function deleteMedimadeAccount(): Promise<void> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/auth/account/delete`, {
    method: "POST",
    credentials: "include",
    headers: medimadeJsonHeaders(),
    body: "{}",
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error ?? "Could not delete the account");
  }
}

export type CognitoAuthConfig = {
  enabled: boolean;
  userPoolId: string | null;
  clientId: string | null;
  region: string | null;
  domain: string | null;
  issuer: string | null;
  methods: {
    password: boolean;
    passkey: boolean;
    social: boolean;
    google?: boolean;
    apple?: boolean;
    appleNative?: boolean;
    /** Sign-in email carries a 6-digit code as well as the link. */
    magicCode?: boolean;
  };
  socialClients?: {
    appleServicesId: string | null;
    googleWebClientId: string | null;
    googleIosClientId: string | null;
  };
};

/** Optimistic default — Cognito is on in prod; form paints before config returns. */
export const ASSUMED_COGNITO_AUTH_CONFIG: CognitoAuthConfig = {
  enabled: true,
  userPoolId: null,
  clientId: null,
  region: null,
  domain: null,
  issuer: null,
  methods: { password: true, passkey: true, social: true },
};

let cognitoAuthConfigCache: CognitoAuthConfig | null = null;
let cognitoAuthConfigInflight: Promise<CognitoAuthConfig> | null = null;

export function getCachedCognitoAuthConfig(): CognitoAuthConfig | null {
  return cognitoAuthConfigCache;
}

/** Public Cognito client config (pool / Hosted UI). Magic-link remains available. */
export async function fetchCognitoAuthConfig(): Promise<CognitoAuthConfig> {
  if (
    cognitoAuthConfigCache?.enabled &&
    cognitoAuthConfigCache.clientId &&
    cognitoAuthConfigCache.region
  ) {
    return cognitoAuthConfigCache;
  }
  if (cognitoAuthConfigInflight) return cognitoAuthConfigInflight;

  cognitoAuthConfigInflight = (async () => {
    const base = getMedimadeApiBase();
    if (!base) {
      const empty: CognitoAuthConfig = {
        enabled: false,
        userPoolId: null,
        clientId: null,
        region: null,
        domain: null,
        issuer: null,
        methods: { password: false, passkey: false, social: false },
      };
      cognitoAuthConfigCache = empty;
      return empty;
    }
    const res = await medimadeFetch(`${base}/auth/cognito/config`, {
      cache: "no-store",
    });
    const data = (await res.json().catch(() => ({}))) as Partial<CognitoAuthConfig> & {
      error?: string;
    };
    if (!res.ok) {
      throw new Error(data.error ?? res.statusText);
    }
    const cfg: CognitoAuthConfig = {
      enabled: data.enabled === true,
      userPoolId: typeof data.userPoolId === "string" ? data.userPoolId : null,
      clientId: typeof data.clientId === "string" ? data.clientId : null,
      region: typeof data.region === "string" ? data.region : null,
      domain: typeof data.domain === "string" ? data.domain : null,
      issuer: typeof data.issuer === "string" ? data.issuer : null,
      methods: {
        password: data.methods?.password !== false,
        passkey: data.methods?.passkey === true,
        social: data.methods?.social === true,
        google: data.methods?.google === true,
        apple: data.methods?.apple === true,
        appleNative: data.methods?.appleNative === true,
        magicCode: data.methods?.magicCode === true,
      },
      socialClients: {
        appleServicesId: data.socialClients?.appleServicesId ?? null,
        googleWebClientId: data.socialClients?.googleWebClientId ?? null,
        googleIosClientId: data.socialClients?.googleIosClientId ?? null,
      },
    };
    cognitoAuthConfigCache = cfg;
    return cfg;
  })();

  try {
    return await cognitoAuthConfigInflight;
  } finally {
    cognitoAuthConfigInflight = null;
  }
}

/**
 * After Cognito sign-in (password / passkey / Hosted UI), exchange the ID token
 * for a Medimade session JWT (same shape as magic-link verify).
 */
export async function exchangeCognitoIdToken(
  idToken: string,
): Promise<MedimadeMagicLinkVerifyResult> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const t = idToken.trim();
  if (!t) throw new Error("idToken is required");
  const res = await medimadeFetch(`${base}/auth/cognito/exchange`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idToken: t }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    token?: string;
    refreshToken?: string;
    userId?: string;
    email?: string;
    needsProfileName?: unknown;
    displayName?: unknown;
    error?: string;
    detail?: string;
  };
  if (!res.ok || typeof data.token !== "string" || !data.token.trim()) {
    throw new Error(data.detail ?? data.error ?? res.statusText ?? "Exchange failed");
  }
  const displayName =
    typeof data.displayName === "string" && data.displayName.trim()
      ? data.displayName.trim()
      : null;
  const needsProfileName =
    typeof data.needsProfileName === "boolean"
      ? data.needsProfileName
      : !displayName;
  return {
    token: data.token.trim(),
    refreshToken:
      typeof data.refreshToken === "string" && data.refreshToken.trim()
        ? data.refreshToken.trim()
        : undefined,
    userId: typeof data.userId === "string" ? data.userId : "",
    email: typeof data.email === "string" ? data.email : "",
    needsProfileName,
    displayName,
    ...parseSessionPrivileges(data),
  };
}

export type UsernameProfile = {
  username: string | null;
  isDefault: boolean;
  chosen: boolean;
  changedAt: string | null;
  canChange: boolean;
  nextAllowedAt: string | null;
  prefill: string;
  helper: string;
};

export async function fetchUsernameProfile(): Promise<UsernameProfile> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/me/username`, {
    method: "GET",
    headers: medimadeJsonHeaders(),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new Error(
      (typeof data.detail === "string" && data.detail) ||
        (typeof data.error === "string" && data.error) ||
        res.statusText,
    );
  }
  return {
    username:
      typeof data.username === "string" && data.username.trim()
        ? data.username.trim()
        : null,
    isDefault: data.isDefault === true,
    chosen: data.chosen === true,
    changedAt:
      typeof data.changedAt === "string" && data.changedAt.trim()
        ? data.changedAt.trim()
        : null,
    canChange: data.canChange !== false,
    nextAllowedAt:
      typeof data.nextAllowedAt === "string" && data.nextAllowedAt.trim()
        ? data.nextAllowedAt.trim()
        : null,
    prefill: typeof data.prefill === "string" ? data.prefill : "",
    helper:
      typeof data.helper === "string" && data.helper.trim()
        ? data.helper.trim()
        : "Your public links use this: consciously.live/listen/<username>. You can change it in Settings.",
  };
}

export async function checkUsernameAvailable(
  username: string,
): Promise<{ available: boolean; error?: string; username?: string }> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(
    `${base}/me/username/check?u=${encodeURIComponent(username)}`,
    { method: "GET", headers: medimadeJsonHeaders() },
  );
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return {
    available: data.available === true,
    error: typeof data.error === "string" ? data.error : undefined,
    username: typeof data.username === "string" ? data.username : undefined,
  };
}

export async function saveUsername(
  username: string,
): Promise<UsernameProfile> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/me/username`, {
    method: "PATCH",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({ username }),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new Error(
      (typeof data.detail === "string" && data.detail) ||
        (typeof data.error === "string" && data.error) ||
        res.statusText,
    );
  }
  return {
    username:
      typeof data.username === "string" && data.username.trim()
        ? data.username.trim()
        : username,
    isDefault: false,
    chosen: true,
    changedAt: new Date().toISOString(),
    canChange: false,
    nextAllowedAt:
      typeof data.nextAllowedAt === "string" && data.nextAllowedAt.trim()
        ? data.nextAllowedAt.trim()
        : null,
    prefill: "",
    helper:
      typeof data.helper === "string" && data.helper.trim()
        ? data.helper.trim()
        : "Your public links use this: consciously.live/listen/<username>. You can change it in Settings.",
  };
}

/** Saves display name for the signed-in user and returns a fresh session JWT. */
export async function saveMedimadeProfileDisplayName(
  displayName: string,
): Promise<{ token: string; displayName: string }> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/auth/profile/display-name`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({ displayName: displayName.trim() }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    token?: string;
    displayName?: string;
    error?: string;
    detail?: string;
  };
  if (
    !res.ok ||
    typeof data.token !== "string" ||
    !data.token.trim() ||
    typeof data.displayName !== "string" ||
    !data.displayName.trim()
  ) {
    throw new Error(data.detail ?? data.error ?? res.statusText ?? "Could not save name");
  }
  return { token: data.token.trim(), displayName: data.displayName.trim() };
}

export type MedimadeRefreshResult = {
  status: "ok" | "missing" | "invalid" | "expired" | "error";
  token?: string;
  refreshToken?: string;
  email?: string;
  displayName?: string | null;
  userId?: string;
};

/** Exchange refresh cookie or durable local refresh token for a new access JWT. */
export async function refreshMedimadeSessionRemote(): Promise<MedimadeRefreshResult> {
  const base = getMedimadeApiBase();
  if (!base) return { status: "error" };

  const { getMedimadeRefreshToken, setMedimadeRefreshToken } = await import(
    "@/lib/auth-session"
  );

  const attempt = async (refreshToken: string | null): Promise<Response> =>
    fetch(`${base}/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(refreshToken ? { refreshToken } : {}),
      credentials: "include",
    });

  let storedRefresh = getMedimadeRefreshToken();
  // Prefer body refresh when we have one — stale HttpOnly cookies must not win.
  // Fall back to cookie-only when localStorage has nothing.
  let res = storedRefresh ? await attempt(storedRefresh) : await attempt(null);
  if (res.status === 401 && storedRefresh) {
    // Cookie-only retry in case body token was the stale one and cookie is live.
    res = await attempt(null);
  }
  // Parallel refresh can 401 on a just-rotated token; retry so the newer
  // localStorage refresh (updated by another tab) can win.
  if (res.status === 401) {
    for (const waitMs of [250, 600]) {
      await new Promise((r) => setTimeout(r, waitMs));
      storedRefresh = getMedimadeRefreshToken();
      res = storedRefresh ? await attempt(storedRefresh) : await attempt(null);
      if (res.status === 401 && storedRefresh) {
        res = await attempt(null);
      }
      if (res.ok) break;
    }
  }

  let data: {
    token?: string;
    refreshToken?: string;
    email?: string;
    displayName?: unknown;
    userId?: string;
    code?: string;
    error?: string;
  } = {};
  try {
    data = (await res.json()) as typeof data;
  } catch {
    /* */
  }

  if (res.ok && typeof data.token === "string" && data.token.trim()) {
    const nextRefresh =
      typeof data.refreshToken === "string" && data.refreshToken.trim()
        ? data.refreshToken.trim()
        : undefined;
    if (nextRefresh) setMedimadeRefreshToken(nextRefresh);
    return {
      status: "ok",
      token: data.token.trim(),
      refreshToken: nextRefresh,
      email: typeof data.email === "string" ? data.email : "",
      displayName:
        typeof data.displayName === "string" && data.displayName.trim()
          ? data.displayName.trim()
          : null,
      userId: typeof data.userId === "string" ? data.userId : undefined,
    };
  }

  const code =
    typeof data.code === "string"
      ? data.code
      : res.status === 401
        ? "invalid"
        : "error";
  if (code === "expired") return { status: "expired" };
  if (code === "missing") return { status: "missing" };
  if (code === "invalid") return { status: "invalid" };
  return { status: "error" };
}

/** Clears server refresh session + cookies. Does not touch local UI state. */
export async function logoutMedimadeSessionRemote(
  refreshToken?: string | null,
): Promise<void> {
  const base = getMedimadeApiBase();
  if (!base) return;
  try {
    const token = refreshToken?.trim() || null;
    await medimadeFetch(`${base}/auth/logout`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(token ? { refreshToken: token } : {}),
    });
  } catch {
    /* ignore */
  }
}

export type BillingPriceKey = "create" | "pro";

export type BillingPriceInfo = {
  key: BillingPriceKey;
  plan: ConsciouslyPlan;
  configured: boolean;
  label: string;
  blurb: string;
};

export async function fetchBillingPrices(): Promise<{
  prices: BillingPriceInfo[];
  checkoutReady: boolean;
}> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/billing/prices`);
  const data = (await res.json().catch(() => ({}))) as {
    prices?: BillingPriceInfo[];
    checkoutReady?: boolean;
    error?: string;
    detail?: string;
  };
  if (!res.ok) {
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
  return {
    prices: Array.isArray(data.prices) ? data.prices : [],
    checkoutReady: data.checkoutReady === true,
  };
}

/** Start Stripe Checkout for Create or Pro. Returns the hosted Checkout URL. */
export async function createBillingCheckoutSession(opts: {
  priceKey: BillingPriceKey;
  successUrl?: string;
  cancelUrl?: string;
}): Promise<{ url: string; sessionId: string; plan: ConsciouslyPlan }> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/billing/checkout-session`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({
      priceKey: opts.priceKey,
      ...(opts.successUrl ? { successUrl: opts.successUrl } : {}),
      ...(opts.cancelUrl ? { cancelUrl: opts.cancelUrl } : {}),
    }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    url?: string;
    sessionId?: string;
    plan?: ConsciouslyPlan;
    error?: string;
    detail?: string;
  };
  if (!res.ok || typeof data.url !== "string" || !data.url.trim()) {
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
  return {
    url: data.url.trim(),
    sessionId: typeof data.sessionId === "string" ? data.sessionId : "",
    plan: data.plan === "create" || data.plan === "pro" ? data.plan : "pro",
  };
}

/** Full URL of the streaming chat endpoint (Lambda function URL). */
export function getMedimadeChatUrl(): string | null {
  const u = import.meta.env.VITE_MEDIMADE_CHAT_URL;
  if (!u || typeof u !== "string") return null;
  const t = u.trim();
  return t || null;
}

/** Vision board generate (Function URL — photoreal + retouch; bypasses API GW 29s). */
export function getVisionGenerateUrl(): string | null {
  const u = import.meta.env.VITE_VISION_GENERATE_URL;
  if (!u || typeof u !== "string") return null;
  const t = u.trim().replace(/\/$/, "");
  return t || null;
}

/**
 * Public base URL for files in the media bucket (same host as library MP3s), no trailing slash.
 * Set from CDK output `MediaCloudFrontDomain` as `https://<domain>`.
 * Used for background preview when the list API does not include `baseUrl`.
 */
export function getMedimadeMediaBaseUrl(): string | null {
  const u = import.meta.env.VITE_MEDIMADE_MEDIA_BASE_URL;
  if (!u || typeof u !== "string") return null;
  const t = u.trim().replace(/\/$/, "");
  return t || null;
}

export type JournalVoiceUsage = {
  usedMinutes: number;
  allowanceMinutes: number;
  remainingMinutes: number;
  resetsAt: string;
  month: string;
};

export type JournalTranscribeResult = {
  text: string;
  deferred?: boolean;
  resetsAt?: string;
  usage?: JournalVoiceUsage;
  storage?: { audioKey: string; metaKey: string };
};

export type JournalVoiceUploadResult = {
  key: string;
  url: string;
};

export type JournalInsightsTopicId =
  | "overview"
  | "emotions"
  | "stress"
  | "health"
  | "relationships"
  | "identity"
  | "worldview"
  | "work"
  | "projects"
  | "ideas"
  | "values"
  | "habits"
  | "decisions"
  | "growth";

export type JournalInsights = {
  ownerId: string;
  topics: Array<{
    topicId: JournalInsightsTopicId;
    summaryMarkdown: string;
    updatedAt: string;
  }>;
  meta: {
    lastRunAt: string;
    lastProcessedMaxUpdatedAt: string | null;
    model: string;
    usage?: { input_tokens: number; output_tokens: number } | null;
  };
};

/**
 * Sends recorded audio (base64) to `POST /journal/transcribe` (gpt-transcribe).
 * Server-fallback only — prefer on-device recognition in the client first.
 */
export async function transcribeJournalAudio(params: {
  audioBase64: string;
  mimeType?: string;
  durationSec?: number;
  feature?: string;
}): Promise<JournalTranscribeResult> {
  const base = getMedimadeApiBase();
  if (!base) {
    throw new Error("VITE_MEDIMADE_API_URL is not set");
  }
  const token = sessionTokenForBody();
  const qs = token ? `?sessionToken=${encodeURIComponent(token)}` : "";
  const res = await medimadeFetch(`${base}/journal/transcribe${qs}`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({
      audioBase64: params.audioBase64,
      mimeType: params.mimeType,
      durationSec: params.durationSec,
      feature: params.feature,
      ...(token ? { sessionToken: token } : {}),
    }),
  });
  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    /* ignore */
  }
  if (!res.ok) {
    let msg =
      (typeof data.detail === "string" && data.detail) ||
      (typeof data.error === "string" && data.error) ||
      res.statusText;
    // Older API responses nested OpenAI's JSON in `detail`.
    if (typeof msg === "string" && msg.trim().startsWith("{")) {
      try {
        const nested = JSON.parse(msg) as { error?: { message?: string } };
        if (typeof nested.error?.message === "string" && nested.error.message.trim()) {
          msg = nested.error.message.trim();
        }
      } catch {
        /* keep msg */
      }
    }
    throw new Error(msg);
  }
  const text = typeof data.text === "string" ? data.text : "";
  const storage = data.storage as JournalTranscribeResult["storage"] | undefined;
  const usage = data.usage as JournalVoiceUsage | undefined;
  return {
    text,
    storage,
    usage,
    deferred: data.deferred === true,
    resetsAt: typeof data.resetsAt === "string" ? data.resetsAt : undefined,
  };
}

/** Monthly server-transcription allowance (hide when on-device is used). */
export async function fetchJournalVoiceUsage(): Promise<JournalVoiceUsage | null> {
  const base = getMedimadeApiBase();
  if (!base) return null;
  const res = await medimadeFetch(`${base}/journal/transcribe`, {
    method: "GET",
    headers: medimadeJsonHeaders(),
  });
  if (!res.ok) return null;
  try {
    const data = (await res.json()) as Partial<JournalVoiceUsage>;
    if (
      typeof data.allowanceMinutes !== "number" ||
      typeof data.remainingMinutes !== "number"
    ) {
      return null;
    }
    return {
      usedMinutes: Number(data.usedMinutes) || 0,
      allowanceMinutes: data.allowanceMinutes,
      remainingMinutes: data.remainingMinutes,
      resetsAt: typeof data.resetsAt === "string" ? data.resetsAt : "",
      month: typeof data.month === "string" ? data.month : "",
    };
  } catch {
    return null;
  }
}

export type VisionPictureAllowance = {
  plan: "free" | "paid";
  phase: "free" | "starter" | "monthly";
  remaining: number;
  canCreate: boolean;
  used: number;
  monthUsed: number;
  monthKey: string;
  moreOn: string;
  label: string;
};

export type VisionGenerateResult = {
  imageBase64: string;
  mimeType: string;
  /** Final prompt used (after optional Haiku refine). */
  prompt?: string;
  /** 2–5 word tile caption, when the generator returned one. */
  caption?: string;
  url?: string;
  key?: string;
  /** Unretouched photoreal (kept, not shown). */
  rawImageBase64?: string;
  rawMimeType?: string;
  rawUrl?: string;
  rawKey?: string;
  model?: string;
  /** True when an illustration was drawn from a photoreal scene or likeness photo. */
  referenced?: boolean;
  allowance?: VisionPictureAllowance;
};

/**
 * Generates a vision-board scene with Gemini Nano Banana Pro, using a self-reference photo.
 * Optional `changeRequest` is merged with `prompt` via Haiku before generation.
 * Prefers `VITE_VISION_GENERATE_URL` (Function URL); falls back to API Gateway.
 */

export async function fetchVisionPictureAllowance(): Promise<VisionPictureAllowance> {
  const fnUrl = getVisionGenerateUrl();
  const base = getMedimadeApiBase();
  if (!fnUrl && !base) {
    throw new Error("VITE_VISION_GENERATE_URL or VITE_MEDIMADE_API_URL is not set");
  }
  const token = sessionTokenForBody();
  const qs = token ? `?sessionToken=${encodeURIComponent(token)}` : "";
  const endpoint = fnUrl
    ? `${fnUrl}${qs}`
    : `${base}/ideate/vision/generate${qs}`;
  const res = fnUrl
    ? await fetch(endpoint, {
        method: "GET",
        headers: medimadeApiAuthHeaders(),
        credentials: "omit",
      })
    : await medimadeFetch(endpoint, {
        method: "GET",
        headers: medimadeApiAuthHeaders(),
      });
  const data = (await res.json()) as {
    allowance?: VisionPictureAllowance;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error?.trim() || res.statusText || "Allowance failed");
  }
  if (!data.allowance) throw new Error("Allowance missing from response");
  return data.allowance;
}

export async function generateVisionBoardScene(params: {
  prompt: string;
  changeRequest?: string;
  /** Default true. Set false to regenerate from an already-polished stored prompt. */
  polishPrompt?: boolean;
  referenceBase64?: string;
  referenceKey?: string;
  mimeType?: string;
  /**
   * Extra Photos of you (angles 2–3) as identity references.
   * Primary stays on referenceKey / referenceBase64.
   */
  selfReferences?: Array<{
    referenceKey?: string;
    referenceBase64?: string;
    mimeType?: string;
  }>;
  /** Optional supporting refs (people/pets/places) with descriptions. */
  extraReferences?: Array<{
    description: string;
    referenceKey?: string;
    referenceBase64?: string;
    mimeType?: string;
  }>;
  style?: "realistic" | "illustrated";
  /** No Photos of you — invent people (create-from-life-area / scene upload). */
  skipLikeness?: boolean;
  /** Photoreal vision image to redraw as an illustration. */
  sceneKey?: string;
  sceneBase64?: string;
  sceneMimeType?: string;
  /** Default mountain hero — does not count against allowance. */
  skipAllowance?: boolean;
  /** Optional likeness notes when the user is in the picture (how-you-look). */
  howYouLook?: string;
}): Promise<VisionGenerateResult> {
  const fnUrl = getVisionGenerateUrl();
  const base = getMedimadeApiBase();
  if (!fnUrl && !base) {
    throw new Error("VITE_VISION_GENERATE_URL or VITE_MEDIMADE_API_URL is not set");
  }
  const hasScene = Boolean(params.sceneKey?.trim() || params.sceneBase64?.trim());
  // Was: illustrated skipLikeness only with a scene upload —
  // (!illustrated && params.skipLikeness) || (illustrated && hasScene && …)
  // Now: Create image may skip Photos of you when the description does not
  // put the user in the picture (consciously-vision-board-create-from-life-area).
  const skipLikeness = params.skipLikeness === true;
  if (!skipLikeness && !hasScene && !params.referenceBase64 && !params.referenceKey) {
    throw new Error("Reference photo is required");
  }
  const token = sessionTokenForBody();
  const qs = token ? `?sessionToken=${encodeURIComponent(token)}` : "";
  const extras = (params.extraReferences ?? [])
    .filter((e) => e.description.trim() && (e.referenceKey || e.referenceBase64))
    .slice(0, 3)
    .map((e) => ({
      description: e.description.trim().slice(0, 280),
      ...(e.referenceKey ? { referenceKey: e.referenceKey } : {}),
      ...(e.referenceBase64 ? { referenceBase64: e.referenceBase64 } : {}),
      ...(e.mimeType ? { mimeType: e.mimeType } : {}),
    }));
  const moreSelves = (params.selfReferences ?? [])
    .filter((e) => e.referenceKey || e.referenceBase64)
    .slice(0, 2)
    .map((e) => ({
      ...(e.referenceKey ? { referenceKey: e.referenceKey } : {}),
      ...(e.referenceBase64 ? { referenceBase64: e.referenceBase64 } : {}),
      ...(e.mimeType ? { mimeType: e.mimeType } : {}),
    }));
  const endpoint = fnUrl
    ? `${fnUrl}${qs}`
    : `${base}/ideate/vision/generate${qs}`;
  const body = JSON.stringify({
    prompt: params.prompt,
    ...(params.changeRequest?.trim()
      ? { changeRequest: params.changeRequest.trim() }
      : {}),
    ...(params.polishPrompt === false ? { polishPrompt: false } : {}),
    ...(skipLikeness || !params.referenceBase64
      ? {}
      : { referenceBase64: params.referenceBase64 }),
    ...(skipLikeness || !params.referenceKey
      ? {}
      : { referenceKey: params.referenceKey }),
    ...(params.sceneKey?.trim() ? { sceneKey: params.sceneKey.trim() } : {}),
    ...(params.sceneBase64?.trim()
      ? {
          sceneBase64: params.sceneBase64.trim(),
          ...(params.sceneMimeType ? { sceneMimeType: params.sceneMimeType } : {}),
        }
      : {}),
    ...(params.style ? { style: params.style } : {}),
    ...(skipLikeness ? { skipLikeness: true } : {}),
    mimeType: params.mimeType,
    ...(!moreSelves.length || skipLikeness
      ? {}
      : { selfReferences: moreSelves }),
    ...(!extras.length ? {} : { extraReferences: extras }),
    ...(params.skipAllowance === true ? { skipAllowance: true } : {}),
    ...(!skipLikeness && params.howYouLook?.trim()
      ? { howYouLook: params.howYouLook.trim().slice(0, 300) }
      : {}),
    ...(token ? { sessionToken: token } : {}),
  });
  // Function URLs use CORS *; credentialed fetch fails in WKWebView ("Load failed").
  // Same pattern as chat Function URLs — Authorization header only, credentials omit.
  let res: Response;
  try {
    res = fnUrl
      ? await fetch(endpoint, {
          method: "POST",
          headers: medimadeJsonHeaders(),
          credentials: "omit",
          body,
        })
      : await medimadeFetch(endpoint, {
          method: "POST",
          headers: medimadeJsonHeaders(),
          body,
        });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    throw new Error(
      /load failed|failed to fetch|networkerror/i.test(msg)
        ? "Couldn’t reach the image service. Check your connection and try again."
        : msg || "Vision generate failed",
    );
  }
  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    /* ignore */
  }
  if (!res.ok) {
    const rawErr =
      typeof data.error === "string" && data.error.trim()
        ? data.error.trim()
        : "";
    const providerBusy =
      res.status === 503 ||
      /high demand|UNAVAILABLE|try again later/i.test(rawErr);
    const errMsg = providerBusy
      ? "The image model is busy right now. Try again in a minute."
      : rawErr && !/^\{/.test(rawErr)
        ? rawErr
        : "";
    throw new Error(
      errMsg ||
        (res.statusText && !/^load failed$/i.test(res.statusText)
          ? res.statusText
          : "") ||
        `Vision generate failed (${res.status})`,
    );
  }
  const imageBase64 =
    typeof data.imageBase64 === "string" ? data.imageBase64 : "";
  if (!imageBase64) {
    throw new Error("No image returned");
  }
  return {
    imageBase64,
    mimeType:
      typeof data.mimeType === "string" ? data.mimeType : "image/png",
    ...(typeof data.prompt === "string" ? { prompt: data.prompt } : {}),
    ...(typeof data.caption === "string" && data.caption.trim()
      ? { caption: data.caption.trim() }
      : {}),
    ...(typeof data.url === "string" ? { url: data.url } : {}),
    ...(typeof data.key === "string" ? { key: data.key } : {}),
    ...(typeof data.rawImageBase64 === "string"
      ? { rawImageBase64: data.rawImageBase64 }
      : {}),
    ...(typeof data.rawMimeType === "string"
      ? { rawMimeType: data.rawMimeType }
      : {}),
    ...(typeof data.rawUrl === "string" ? { rawUrl: data.rawUrl } : {}),
    ...(typeof data.rawKey === "string" ? { rawKey: data.rawKey } : {}),
    ...(typeof data.model === "string" ? { model: data.model } : {}),
    ...(data.referenced === true ? { referenced: true } : {}),
    ...(data.allowance && typeof data.allowance === "object"
      ? { allowance: data.allowance as VisionPictureAllowance }
      : {}),
  };
}

export type IdeateVisionMediaUploadResult = {
  key: string;
  url: string;
  mimeType?: string;
  byteLength?: number;
};

/**
 * Uploads a vision-board image to `POST /ideate/vision/media` (S3 + CloudFront).
 * Requires a signed-in session.
 */
export async function uploadIdeateVisionMedia(params: {
  imageBase64: string;
  mimeType?: string;
  kind?: "self" | "tile" | "extra";
}): Promise<IdeateVisionMediaUploadResult> {
  const base = getMedimadeApiBase();
  if (!base) {
    throw new Error("VITE_MEDIMADE_API_URL is not set");
  }
  const res = await medimadeFetch(`${base}/ideate/vision/media`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({
      imageBase64: params.imageBase64,
      mimeType: params.mimeType,
      kind: params.kind ?? "self",
    }),
  });
  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    /* ignore */
  }
  if (!res.ok) {
    const msg =
      (typeof data.detail === "string" && data.detail) ||
      (typeof data.error === "string" && data.error) ||
      res.statusText;
    throw new Error(msg);
  }
  const key = typeof data.key === "string" ? data.key : "";
  const url = typeof data.url === "string" ? data.url : "";
  if (!key || !url) {
    throw new Error("Upload response missing key or url");
  }
  return {
    key,
    url,
    mimeType: typeof data.mimeType === "string" ? data.mimeType : undefined,
    byteLength:
      typeof data.byteLength === "number" ? data.byteLength : undefined,
  };
}

export type IdeateCloudBundle = {
  version: 1;
  updatedAt: string;
  ideate: unknown;
  visionBoard: unknown;
  reflectionQuestions: unknown;
  /** Optional for older cloud rows; client treats missing as empty. */
  values?: unknown;
  /** Optional — regret minimisation entries. */
  regrets?: unknown;
  /** Optional — meaningful quotes. */
  quotes?: unknown;
  /** Optional — persisted manifesto sentence. */
  manifesto?: unknown;
  /** Optional — Manifesto Story draft + versions. */
  story?: unknown;
  /** Optional — Home pinned shortcuts (consciously-home-pinned). */
  homePins?: unknown;
  /** Optional — Manifest hero foundation pins (consciously-manifest-hero-pins-v2). */
  manifestPins?: unknown;
};

export type FamousQuotesKind = "author" | "work";

export type FamousQuotesResult = {
  kind: FamousQuotesKind;
  /** Ready-to-store attribution line. */
  attribution: string;
  quotes: string[];
  cached: boolean;
  author?: string;
  authorSlug?: string;
  workTitle?: string;
  workAuthor?: string | null;
  workSlug?: string;
};

/** @deprecated Prefer `fetchFamousQuotes({ kind: "author", query })`. */
export type FamousAuthorQuotesResult = FamousQuotesResult;

/**
 * Resolve a famous thinker or work (Haiku + Dynamo cache) and return up to 10 quotes.
 * Hits API Gateway directly (CORS allowlist includes SPA origins).
 * Read/cache path for the shared library only — do not send user-authored text here.
 */
export async function fetchFamousQuotes(params: {
  kind: FamousQuotesKind;
  query: string;
}): Promise<FamousQuotesResult> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  let res: Response;
  try {
    res = await fetch(`${base}/ideate/famous-quotes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        source: params.kind,
        query: params.query,
      }),
    });
  } catch (e) {
    const detail = e instanceof Error ? e.message : "network error";
    throw new Error(
      detail === "Failed to fetch"
        ? "Could not reach the quotes service. Check your connection and try again."
        : detail,
    );
  }
  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    /* ignore */
  }
  if (!res.ok) {
    const msg =
      (typeof data.error === "string" && data.error) ||
      (typeof data.detail === "string" && data.detail) ||
      res.statusText;
    throw new Error(msg);
  }
  const kind: FamousQuotesKind =
    data.kind === "work" ? "work" : "author";
  const attribution =
    typeof data.attribution === "string" ? data.attribution.trim() : "";
  const author = typeof data.author === "string" ? data.author.trim() : "";
  const authorSlug =
    typeof data.authorSlug === "string" ? data.authorSlug.trim() : "";
  const workTitle =
    typeof data.workTitle === "string" ? data.workTitle.trim() : "";
  const workSlug =
    typeof data.workSlug === "string" ? data.workSlug.trim() : "";
  const workAuthor =
    typeof data.workAuthor === "string"
      ? data.workAuthor.trim()
      : data.workAuthor === null
        ? null
        : undefined;
  const quotes = Array.isArray(data.quotes)
    ? data.quotes
        .filter((q): q is string => typeof q === "string")
        .map((q) => q.trim())
        .filter(Boolean)
    : [];
  const resolvedAttribution =
    attribution ||
    (kind === "work"
      ? workAuthor
        ? `${workTitle} — ${workAuthor}`
        : workTitle
      : author);
  if (!resolvedAttribution || quotes.length === 0) {
    throw new Error(
      kind === "work"
        ? "No quotes returned for that work"
        : "No quotes returned for that author",
    );
  }
  return {
    kind,
    attribution: resolvedAttribution,
    quotes,
    cached: data.cached === true,
    ...(author ? { author } : {}),
    ...(authorSlug ? { authorSlug } : {}),
    ...(workTitle ? { workTitle } : {}),
    ...(workSlug ? { workSlug } : {}),
    ...(workAuthor !== undefined ? { workAuthor } : {}),
  };
}

/** Resolve a famous person and return up to 10 quotes. */
export async function fetchFamousAuthorQuotes(
  authorQuery: string,
): Promise<FamousQuotesResult> {
  return fetchFamousQuotes({ kind: "author", query: authorQuery });
}

/**
 * Loads Ideate from `GET /ideate/store`.
 * Returns `authenticated: false` when the session JWT was missing/invalid so
 * callers do not treat that as a truly empty account and wipe memory.
 */
export async function fetchIdeateStoreRemote(): Promise<{
  store: IdeateCloudBundle | null;
  authenticated: boolean;
}> {
  const base = getMedimadeApiBase();
  if (!base) {
    throw new Error("VITE_MEDIMADE_API_URL is not set");
  }
  const res = await medimadeFetch(`${base}/ideate/store`, {
    headers: medimadeApiAuthHeaders(),
  });
  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    /* ignore */
  }
  if (!res.ok) {
    const msg =
      (typeof data.detail === "string" && data.detail) ||
      (typeof data.error === "string" && data.error) ||
      res.statusText;
    throw new Error(msg);
  }
  const authenticated =
    typeof data.authenticated === "boolean"
      ? data.authenticated
      : // Legacy APIs omit the flag — assume auth succeeded if we sent a JWT.
        Boolean(getMedimadeSessionJwt());
  const store = data.store;
  if (store == null || typeof store !== "object") {
    return { store: null, authenticated };
  }
  return { store: store as IdeateCloudBundle, authenticated };
}

/**
 * Saves Ideate bundle to `PUT /ideate/store` (requires session JWT).
 * Refuses empty bundles so a client bug cannot wipe Dynamo.
 */
export async function putIdeateStoreRemote(
  store: IdeateCloudBundle,
): Promise<IdeateCloudBundle | null> {
  const ideate = store?.ideate as { dreams?: unknown[] } | null | undefined;
  const vision = store?.visionBoard as
    | { items?: unknown[]; selfReference?: { url?: string; key?: string } | null }
    | null
    | undefined;
  const qs = store?.reflectionQuestions as { questions?: unknown[] } | null;
  const values = store?.values as { values?: unknown[] } | null;
  const regrets = store?.regrets as { regrets?: unknown[] } | null;
  const quotes = store?.quotes as { quotes?: unknown[] } | null;
  const manifesto = store?.manifesto as { text?: string } | null;
  const hasContent =
    (ideate?.dreams?.length ?? 0) > 0 ||
    (vision?.items?.length ?? 0) > 0 ||
    Boolean(vision?.selfReference?.url || vision?.selfReference?.key) ||
    (qs?.questions?.length ?? 0) > 0 ||
    (values?.values?.length ?? 0) > 0 ||
    (regrets?.regrets?.length ?? 0) > 0 ||
    (quotes?.quotes?.length ?? 0) > 0 ||
    (manifesto?.text?.trim().length ?? 0) > 0;
  if (!hasContent) {
    throw new Error("Refusing to upload empty Ideate store");
  }
  const base = getMedimadeApiBase();
  if (!base) {
    throw new Error("VITE_MEDIMADE_API_URL is not set");
  }
  const res = await medimadeFetch(`${base}/ideate/store`, {
    method: "PUT",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({ store }),
  });
  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    /* ignore */
  }
  if (!res.ok) {
    const msg =
      (typeof data.detail === "string" && data.detail) ||
      (typeof data.error === "string" && data.error) ||
      res.statusText;
    throw new Error(msg);
  }
  const saved = data.store;
  return saved && typeof saved === "object" ? (saved as IdeateCloudBundle) : null;
}

export type UserContentSearchHit = {
  objectID: string;
  type: string;
  title: string;
  body: string;
  href: string;
  updatedAt?: number;
  /** Cover / vision still for search flyout thumbnails. */
  imageUrl?: string | null;
};

/**
 * Algolia-backed search across journal, gratitudes, Manifest, meditations.
 * Filtered server-side by JWT email (guest → alexmaragakis@hotmail.co.uk).
 */
export async function searchUserContentRemote(
  query: string,
  opts?: { type?: string },
): Promise<UserContentSearchHit[]> {
  const base = getMedimadeApiBase();
  if (!base) {
    throw new Error("VITE_MEDIMADE_API_URL is not set");
  }
  const q = query.trim();
  if (!q) return [];
  const params = new URLSearchParams({ q: q.slice(0, 200) });
  if (opts?.type?.trim()) params.set("type", opts.type.trim());
  const res = await medimadeFetch(`${base}/search?${params}`, {
    headers: medimadeApiAuthHeaders(),
  });
  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    /* ignore */
  }
  if (!res.ok) {
    const msg =
      (typeof data.detail === "string" && data.detail) ||
      (typeof data.error === "string" && data.error) ||
      res.statusText;
    throw new Error(msg);
  }
  const hits = Array.isArray(data.hits) ? data.hits : [];
  const out: UserContentSearchHit[] = [];
  for (const h of hits) {
    if (!h || typeof h !== "object") continue;
    const o = h as Record<string, unknown>;
    if (typeof o.objectID !== "string" || !o.objectID) continue;
    out.push({
      objectID: o.objectID,
      type: typeof o.type === "string" ? o.type : "",
      title: typeof o.title === "string" ? o.title : "",
      body: typeof o.body === "string" ? o.body : "",
      href: typeof o.href === "string" ? o.href : "/",
      ...(typeof o.updatedAt === "number" ? { updatedAt: o.updatedAt } : {}),
      ...(typeof o.imageUrl === "string" && o.imageUrl.trim()
        ? { imageUrl: o.imageUrl.trim() }
        : {}),
    });
  }
  return out;
}

/**
 * Loads journal from `GET /journal/store`.
 * Requires a session JWT (including Continue as guest — same cloud path as any account).
 * Unsigned browsers have no remote store.
 */
export async function fetchJournalStoreRemote(): Promise<JournalStoreV2 | null> {
  const base = getMedimadeApiBase();
  if (!base) {
    throw new Error("VITE_MEDIMADE_API_URL is not set");
  }
  const res = await medimadeFetch(`${base}/journal/store`, { headers: medimadeApiAuthHeaders() });
  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    /* ignore */
  }
  if (!res.ok) {
    const msg =
      (typeof data.detail === "string" && data.detail) ||
      (typeof data.error === "string" && data.error) ||
      res.statusText;
    throw new Error(msg);
  }
  const store = data.store;
  if (store == null) return null;
  if (typeof store !== "object") return null;
  return store as JournalStoreV2;
}

export type JournalStoreDelta = {
  serverTime: string;
  changes: JournalStoreV2["entries"];
  deletedIds: string[];
  activeEntryId?: string | null;
  folders?: JournalStoreV2["folders"];
};

/**
 * Delta pull: `GET /journal/store?since=<iso>`.
 * Without `since` (or on older APIs), falls back to a full store as a synthetic delta.
 */
export async function fetchJournalStoreDelta(opts?: {
  since?: string | null;
}): Promise<
  | { kind: "delta"; delta: JournalStoreDelta }
  | { kind: "full"; store: JournalStoreV2 | null; serverTime: string }
> {
  const base = getMedimadeApiBase();
  if (!base) {
    throw new Error("VITE_MEDIMADE_API_URL is not set");
  }
  const since = opts?.since?.trim() || "";
  const qs = since ? `?since=${encodeURIComponent(since)}` : "";
  let res: Response;
  try {
    res = await medimadeFetch(`${base}/journal/store${qs}`, {
      headers: medimadeApiAuthHeaders(),
    });
  } catch (err) {
    const tip =
      err instanceof Error && err.message.trim()
        ? err.message.trim()
        : "Network error";
    throw new Error(`Journal pull failed (network): ${tip}`);
  }
  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    /* ignore */
  }
  if (!res.ok) {
    const msg =
      (typeof data.detail === "string" && data.detail) ||
      (typeof data.error === "string" && data.error) ||
      res.statusText ||
      "Pull failed";
    throw new Error(`Journal pull failed (${res.status}): ${msg}`);
  }
  const serverTime =
    typeof data.serverTime === "string" && data.serverTime.trim()
      ? data.serverTime.trim()
      : new Date().toISOString();
  if (data.delta === true) {
    const changes = Array.isArray(data.changes)
      ? (data.changes as JournalStoreV2["entries"])
      : [];
    const deletedIds = Array.isArray(data.deletedIds)
      ? data.deletedIds.filter((x): x is string => typeof x === "string")
      : [];
    return {
      kind: "delta",
      delta: {
        serverTime,
        changes,
        deletedIds,
        activeEntryId:
          data.activeEntryId === null || typeof data.activeEntryId === "string"
            ? (data.activeEntryId as string | null)
            : undefined,
        folders: Array.isArray(data.folders)
          ? (data.folders as JournalStoreV2["folders"])
          : undefined,
      },
    };
  }
  const store = data.store;
  if (store == null) return { kind: "full", store: null, serverTime };
  if (typeof store !== "object") return { kind: "full", store: null, serverTime };
  return { kind: "full", store: store as JournalStoreV2, serverTime };
}

export type DashboardDailyStatus = {
  gratitude: boolean;
  meditation: boolean;
  lifeArea: boolean;
  streak: number;
  fullStreak: number;
  partialStreak: number;
  fullStreakRecord: number;
  partialStreakRecord: number;
};

function nonNegInt(raw: unknown): number {
  return typeof raw === "number" && Number.isFinite(raw)
    ? Math.max(0, Math.floor(raw))
    : 0;
}

/** Loads today’s habit tracker flags + streak from `GET /api/dashboard/daily-status`. */
export async function fetchDashboardDailyStatus(opts?: {
  dateKey?: string;
}): Promise<DashboardDailyStatus> {
  const base = getMedimadeApiBase();
  if (!base) {
    throw new Error("VITE_MEDIMADE_API_URL is not set");
  }
  const dateKey = opts?.dateKey;
  const tzOffsetMinutes = new Date().getTimezoneOffset();
  const qs = new URLSearchParams({
    tzOffsetMinutes: String(tzOffsetMinutes),
    ...(dateKey ? { dateKey } : {}),
  });
  const res = await medimadeFetch(
    `${base}/api/dashboard/daily-status?${qs.toString()}`,
    { headers: medimadeApiAuthHeaders() },
  );
  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    /* ignore */
  }
  if (!res.ok) {
    const msg =
      (typeof data.detail === "string" && data.detail) ||
      (typeof data.error === "string" && data.error) ||
      res.statusText;
    throw new Error(msg);
  }
  const fullStreak = nonNegInt(data.fullStreak ?? data.streak);
  return {
    gratitude: data.gratitude === true,
    meditation: data.meditation === true,
    lifeArea: data.lifeArea === true,
    streak: fullStreak,
    fullStreak,
    partialStreak: nonNegInt(data.partialStreak),
    fullStreakRecord: nonNegInt(data.fullStreakRecord),
    partialStreakRecord: nonNegInt(data.partialStreakRecord),
  };
}

/** Persists a manual day check for one habit pillar. */
export async function putDashboardDailyManualCheck(params: {
  dateKey: string;
  pillar: "gratitude" | "meditation" | "lifeArea";
  checked: boolean;
}): Promise<void> {
  const base = getMedimadeApiBase();
  if (!base) {
    throw new Error("VITE_MEDIMADE_API_URL is not set");
  }
  const res = await medimadeFetch(`${base}/api/dashboard/daily-status`, {
    method: "PUT",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    let data: Record<string, unknown> = {};
    try {
      data = (await res.json()) as Record<string, unknown>;
    } catch {
      /* ignore */
    }
    const msg =
      (typeof data.detail === "string" && data.detail) ||
      (typeof data.error === "string" && data.error) ||
      res.statusText;
    throw new Error(msg);
  }
}

/** Logs meditation play_started / play_progress (≥60s) for daily habits. */
export async function postDashboardPlayEvent(params: {
  type: "play_started" | "play_progress";
  meditationId?: string;
  at?: string;
  seconds?: number;
  dateKey?: string;
}): Promise<void> {
  const base = getMedimadeApiBase();
  if (!base) return;
  const jwt = getMedimadeSessionJwt();
  if (!jwt) return;
  try {
    await medimadeFetch(`${base}/dashboard/play-events`, {
      method: "POST",
      headers: medimadeJsonHeaders(),
      body: JSON.stringify({
        ...params,
        tzOffsetMinutes: new Date().getTimezoneOffset(),
      }),
    });
  } catch {
    /* best-effort — local storage still tracks */
  }
}

/**
 * Saves full journal store to `PUT /journal/store` (DynamoDB per entry; use `uploadJournalVoice` for large audio).
 */
export async function putJournalStoreRemote(store: JournalStoreV2): Promise<void> {
  const entries = Array.isArray(store?.entries) ? store.entries : [];
  // Server deletes any ENTRY# not in the payload — never allow an empty PUT
  // to wipe a non-empty account (client bug / race).
  if (entries.length === 0) {
    throw new Error("Refusing to upload empty journal store");
  }
  const base = getMedimadeApiBase();
  if (!base) {
    throw new Error("VITE_MEDIMADE_API_URL is not set");
  }
  let res: Response;
  try {
    res = await medimadeFetch(`${base}/journal/store`, {
      method: "PUT",
      headers: medimadeJsonHeaders(),
      body: JSON.stringify({ store }),
    });
  } catch (err) {
    const tip =
      err instanceof Error && err.message.trim()
        ? err.message.trim()
        : "Network error";
    throw new Error(`Journal save failed (network): ${tip}`);
  }
  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    /* ignore */
  }
  if (!res.ok) {
    const msg =
      (typeof data.detail === "string" && data.detail) ||
      (typeof data.error === "string" && data.error) ||
      res.statusText ||
      "Save failed";
    throw new Error(`Journal save failed (${res.status}): ${msg}`);
  }
}

/** Loads Consciously Chat store from `GET /assistant-chat/store`. */
export async function fetchAssistantChatStoreRemote(): Promise<AssistantChatStoreV1 | null> {
  const base = getMedimadeApiBase();
  if (!base) {
    throw new Error("VITE_MEDIMADE_API_URL is not set");
  }
  const res = await medimadeFetch(`${base}/assistant-chat/store`, {
    headers: medimadeApiAuthHeaders(),
  });
  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    /* ignore */
  }
  if (!res.ok) {
    const msg =
      (typeof data.detail === "string" && data.detail) ||
      (typeof data.error === "string" && data.error) ||
      res.statusText;
    throw new Error(msg);
  }
  const store = data.store;
  if (store == null) return null;
  if (typeof store !== "object") return null;
  return store as AssistantChatStoreV1;
}

/** Saves Consciously Chat store to `PUT /assistant-chat/store`. */
export async function putAssistantChatStoreRemote(
  store: AssistantChatStoreV1,
): Promise<void> {
  const base = getMedimadeApiBase();
  if (!base) {
    throw new Error("VITE_MEDIMADE_API_URL is not set");
  }
  const res = await medimadeFetch(`${base}/assistant-chat/store`, {
    method: "PUT",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({ store }),
  });
  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    /* ignore */
  }
  if (!res.ok) {
    const msg =
      (typeof data.detail === "string" && data.detail) ||
      (typeof data.error === "string" && data.error) ||
      res.statusText;
    throw new Error(msg);
  }
}

/**
 * Uploads recorded audio to `POST /journal/voice` and returns a CloudFront URL for embedding in HTML.
 * API requires `ownerId` (journal device id); without it the upload 400s and clients that then
 * embed data:audio in contentHtml blow past DynamoDB limits → "Couldn't save · retrying".
 */
export async function uploadJournalVoice(params: {
  audioBase64: string;
  mimeType?: string;
  ownerId?: string;
}): Promise<JournalVoiceUploadResult> {
  const base = getMedimadeApiBase();
  if (!base) {
    throw new Error("VITE_MEDIMADE_API_URL is not set");
  }
  const { getOrCreateJournalOwnerId } = await import("@/lib/journal-storage");
  const ownerId = (params.ownerId || getOrCreateJournalOwnerId()).trim();
  if (!ownerId) {
    throw new Error("Journal owner id missing for voice upload");
  }
  const res = await medimadeFetch(`${base}/journal/voice`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({
      ownerId,
      audioBase64: params.audioBase64,
      mimeType: params.mimeType,
    }),
  });
  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    /* ignore */
  }
  if (!res.ok) {
    const msg =
      (typeof data.detail === "string" && data.detail) ||
      (typeof data.error === "string" && data.error) ||
      res.statusText;
    console.error("[journal-voice] upload failed", res.status, data);
    throw new Error(msg || `Voice upload failed (${res.status})`);
  }
  const key = typeof data.key === "string" ? data.key : "";
  const url = typeof data.url === "string" ? data.url : "";
  if (!key || !url) {
    throw new Error("Upload response missing key or url");
  }
  return { key, url };
}

/**
 * Loads saved rolling journal insights from `GET /journal/insights` (DynamoDB).
 */
export async function fetchJournalInsightsRemote(): Promise<JournalInsights | null> {
  const base = getMedimadeApiBase();
  if (!base) {
    throw new Error("VITE_MEDIMADE_API_URL is not set");
  }
  const res = await medimadeFetch(`${base}/journal/insights`, {
    headers: medimadeApiAuthHeaders(),
  });
  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    /* ignore */
  }
  if (!res.ok) {
    const msg =
      (typeof data.detail === "string" && data.detail) ||
      (typeof data.error === "string" && data.error) ||
      res.statusText;
    throw new Error(msg);
  }
  const insights = data.insights;
  if (!insights || typeof insights !== "object") return null;
  return insights as JournalInsights;
}

/**
 * Runs Claude to refresh rolling journal insights from entry deltas (`POST /journal/insights`).
 */
export async function runJournalInsightsRemote(opts?: {
  mode?: "update" | "regenerate";
}): Promise<JournalInsights> {
  const base = getMedimadeApiBase();
  if (!base) {
    throw new Error("VITE_MEDIMADE_API_URL is not set");
  }
  const res = await medimadeFetch(`${base}/journal/insights`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({
      ...(opts?.mode ? { mode: opts.mode } : {}),
    }),
  });
  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    /* ignore */
  }
  if (!res.ok) {
    const msg =
      (typeof data.detail === "string" && data.detail) ||
      (typeof data.error === "string" && data.error) ||
      res.statusText;
    throw new Error(msg);
  }
  const insights = data.insights;
  if (!insights || typeof insights !== "object") {
    throw new Error("Insights response missing insights object");
  }
  return insights as JournalInsights;
}

/** Per-entry analysis for history Insights (`POST /journal/insights` · `analyzeEntry`). */
export type JournalEntryAnalysisRemote = {
  entryId: string;
  contentHash: string;
  analyzedAt: string;
  /** -1 (negative) … 1 (positive). */
  tone: number;
  themes: Array<{ theme: string; sentences: string[]; tone: number }>;
  notableSentences: string[];
  lifeAreaHint?: string | null;
  taggedPlain?: string;
  debug?: {
    rawThemes: string[];
    mappings: Array<{
      raw: string;
      canonical: string;
      reason: "alias" | "normalize" | "stoplist";
      similarity?: number;
    }>;
    model?: string;
    inputTokens?: number;
    outputTokens?: number;
  };
};

async function postJournalInsightsAction(
  body: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const base = getMedimadeApiBase();
  if (!base) {
    throw new Error("VITE_MEDIMADE_API_URL is not set");
  }
  const res = await medimadeFetch(`${base}/journal/insights`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify(body),
  });
  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    /* ignore */
  }
  if (!res.ok) {
    const msg =
      (typeof data.detail === "string" && data.detail) ||
      (typeof data.error === "string" && data.error) ||
      res.statusText;
    throw new Error(msg);
  }
  return data;
}

/** Analyse one journal entry (small model). Called once after settle / on force. */
export async function analyzeJournalEntryRemote(opts: {
  entryId: string;
  contentHash: string;
  title: string;
  contentHtml: string;
  mood?: string;
  entryDate?: string;
  knownThemes?: string[];
  healTitles?: string[];
  lifeAreaTitles?: string[];
  force?: boolean;
}): Promise<JournalEntryAnalysisRemote> {
  const data = await postJournalInsightsAction({
    action: "analyzeEntry",
    entryId: opts.entryId,
    contentHash: opts.contentHash,
    title: opts.title,
    contentHtml: opts.contentHtml,
    ...(opts.mood ? { mood: opts.mood } : {}),
    ...(opts.entryDate ? { entryDate: opts.entryDate } : {}),
    ...(opts.knownThemes?.length ? { knownThemes: opts.knownThemes } : {}),
    ...(opts.healTitles?.length ? { healTitles: opts.healTitles } : {}),
    ...(opts.lifeAreaTitles?.length
      ? { lifeAreaTitles: opts.lifeAreaTitles }
      : {}),
    ...(opts.force ? { force: true } : {}),
  });
  const a = data.analysis;
  if (!a || typeof a !== "object") {
    throw new Error("Analysis response missing analysis object");
  }
  const raw = a as Partial<JournalEntryAnalysisRemote>;
  const tone =
    typeof raw.tone === "number" && Number.isFinite(raw.tone)
      ? Math.max(-1, Math.min(1, raw.tone))
      : 0;
  const themes = Array.isArray(raw.themes)
    ? raw.themes
        .filter((t) => t && typeof t.theme === "string" && t.theme.trim())
        .map((t) => ({
          theme: t.theme.trim(),
          sentences: Array.isArray(t.sentences)
            ? t.sentences.filter((s): s is string => typeof s === "string" && !!s.trim())
            : [],
          tone:
            typeof t.tone === "number" && Number.isFinite(t.tone)
              ? Math.max(-1, Math.min(1, t.tone))
              : tone,
        }))
    : [];
  const debugRaw = raw.debug;
  const debug =
    debugRaw && typeof debugRaw === "object"
      ? {
          rawThemes: Array.isArray(debugRaw.rawThemes)
            ? debugRaw.rawThemes.filter(
                (s): s is string => typeof s === "string",
              )
            : [],
          mappings: Array.isArray(debugRaw.mappings)
            ? debugRaw.mappings
                .filter(
                  (m): m is NonNullable<typeof m> =>
                    !!m &&
                    typeof m === "object" &&
                    typeof (m as { raw?: unknown }).raw === "string" &&
                    typeof (m as { canonical?: unknown }).canonical ===
                      "string",
                )
                .map((m) => ({
                  raw: String((m as { raw: string }).raw),
                  canonical: String((m as { canonical: string }).canonical),
                  reason: ((m as { reason?: string }).reason === "alias" ||
                  (m as { reason?: string }).reason === "stoplist"
                    ? (m as { reason: "alias" | "stoplist" }).reason
                    : "normalize") as "alias" | "normalize" | "stoplist",
                  ...(typeof (m as { similarity?: unknown }).similarity ===
                  "number"
                    ? {
                        similarity: (m as { similarity: number }).similarity,
                      }
                    : {}),
                }))
            : [],
          ...(typeof debugRaw.model === "string"
            ? { model: debugRaw.model }
            : {}),
          ...(typeof debugRaw.inputTokens === "number"
            ? { inputTokens: debugRaw.inputTokens }
            : {}),
          ...(typeof debugRaw.outputTokens === "number"
            ? { outputTokens: debugRaw.outputTokens }
            : {}),
        }
      : undefined;
  return {
    entryId: typeof raw.entryId === "string" && raw.entryId ? raw.entryId : opts.entryId,
    contentHash:
      typeof raw.contentHash === "string" && raw.contentHash
        ? raw.contentHash
        : opts.contentHash,
    analyzedAt:
      typeof raw.analyzedAt === "string" && raw.analyzedAt
        ? raw.analyzedAt
        : new Date().toISOString(),
    tone,
    themes,
    notableSentences: Array.isArray(raw.notableSentences)
      ? raw.notableSentences.filter(
          (s): s is string => typeof s === "string" && !!s.trim(),
        )
      : [],
    lifeAreaHint:
      typeof raw.lifeAreaHint === "string" ? raw.lifeAreaHint : null,
    ...(debug ? { debug } : {}),
  };
}

/** Two-line plain summary for one theme, from its real mentions. */
export async function summarizeJournalThemeRemote(opts: {
  theme: string;
  mentions: Array<{
    date: string;
    sentence: string;
    mood?: string;
    tone?: number;
  }>;
}): Promise<{ summary: string; lifeAreaHint?: string | null }> {
  const data = await postJournalInsightsAction({
    action: "summarizeTheme",
    theme: opts.theme,
    mentions: opts.mentions,
  });
  return {
    summary: typeof data.summary === "string" ? data.summary.trim() : "",
    lifeAreaHint:
      typeof data.lifeAreaHint === "string" ? data.lifeAreaHint : null,
  };
}

export type PdfImportDatedEntry = {
  title: string;
  body: string;
  date: string | null;
};

export async function datePdfJournalImport(units: unknown[]): Promise<{
  dates_found: boolean;
  entries: PdfImportDatedEntry[];
  error?: string;
}> {
  const base = getMedimadeApiBase();
  if (!base) {
    throw new Error("VITE_MEDIMADE_API_URL is not set");
  }
  const res = await medimadeFetch(`${base}/journal/import/pdf`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({
      units,
      ...(sessionTokenForBody() ? { sessionToken: sessionTokenForBody() } : {}),
    }),
  });
  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    /* ignore */
  }
  if (!res.ok) {
    const msg =
      (typeof data.detail === "string" && data.detail) ||
      (typeof data.error === "string" && data.error) ||
      res.statusText;
    throw new Error(msg);
  }
  const raw = Array.isArray(data.entries) ? data.entries : [];
  const entries: PdfImportDatedEntry[] = [];
  for (const row of raw) {
    if (!row || typeof row !== "object") continue;
    const o = row as Record<string, unknown>;
    if (typeof o.body !== "string" || !o.body.trim()) continue;
    entries.push({
      title: typeof o.title === "string" ? o.title : "",
      body: o.body,
      date: typeof o.date === "string" ? o.date : null,
    });
  }
  return {
    dates_found: data.dates_found === true,
    entries,
    error: typeof data.error === "string" ? data.error : undefined,
  };
}

export type JournalOcrWord = {
  text: string;
  confidence: number | null;
};

function parseImportHaikuDateTitle(data: Record<string, unknown>): {
  date: string | null;
  title: string | null;
} {
  const dateRaw = typeof data.date === "string" ? data.date.trim() : "";
  const titleRaw = typeof data.title === "string" ? data.title.trim() : "";
  return {
    date: /^\d{4}-\d{2}-\d{2}$/.test(dateRaw) ? dateRaw : null,
    title: titleRaw ? titleRaw.slice(0, 80) : null,
  };
}

export async function ocrJournalPhoto(imageBase64: string): Promise<{
  text: string;
  words: JournalOcrWord[];
  engine: "haiku";
  /** YYYY-MM-DD when the model found a written date on the page. */
  date: string | null;
  /** Short suggested title from the page. */
  title: string | null;
}> {
  const base = getMedimadeApiBase();
  if (!base) {
    throw new Error("VITE_MEDIMADE_API_URL is not set");
  }
  const res = await medimadeFetch(`${base}/journal/import/ocr`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({
      imageBase64,
      ...(sessionTokenForBody() ? { sessionToken: sessionTokenForBody() } : {}),
    }),
  });
  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    /* ignore */
  }
  if (!res.ok) {
    const msg =
      (typeof data.detail === "string" && data.detail) ||
      (typeof data.error === "string" && data.error) ||
      res.statusText;
    throw new Error(msg);
  }
  const raw = Array.isArray(data.words) ? data.words : [];
  const words: JournalOcrWord[] = [];
  for (const row of raw) {
    if (!row || typeof row !== "object") continue;
    const o = row as Record<string, unknown>;
    if (typeof o.text !== "string" || !o.text.trim()) continue;
    words.push({
      text: o.text.trim(),
      confidence: typeof o.confidence === "number" ? o.confidence : null,
    });
  }
  const { date, title } = parseImportHaikuDateTitle(data);
  return {
    engine: "haiku",
    text: typeof data.text === "string" ? data.text : "",
    words,
    date,
    title,
  };
}

/** Haiku date + title from already-extracted entry text (typed PDF, markdown, txt). */
export async function enrichJournalImportText(text: string): Promise<{
  date: string | null;
  title: string | null;
  engine: "haiku";
}> {
  const base = getMedimadeApiBase();
  if (!base) {
    throw new Error("VITE_MEDIMADE_API_URL is not set");
  }
  const res = await medimadeFetch(`${base}/journal/import/ocr`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({
      text,
      ...(sessionTokenForBody() ? { sessionToken: sessionTokenForBody() } : {}),
    }),
  });
  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    /* ignore */
  }
  if (!res.ok) {
    const msg =
      (typeof data.detail === "string" && data.detail) ||
      (typeof data.error === "string" && data.error) ||
      res.statusText;
    throw new Error(msg);
  }
  const { date, title } = parseImportHaikuDateTitle(data);
  return { engine: "haiku", date, title };
}

export type InsightSourceRef = {
  entryId: string;
  quote?: string;
};

export type JournalWeeklyEmotionScore = {
  name: string;
  score: number;
  /** @deprecated Prefer sources. */
  examples?: string[];
  /** @deprecated Prefer sources. */
  entryIds?: string[];
  sources?: InsightSourceRef[];
};

export type JournalWeeklyArcDay = {
  date: string;
  value: number;
};

export type JournalWeeklyArc = {
  start: string;
  end: string;
  summary: string;
  days: JournalWeeklyArcDay[];
};

export type JournalWeeklyCitedItem = {
  text: string;
  /** @deprecated Prefer sources. */
  entryIds?: string[];
  sources?: InsightSourceRef[];
};

export type JournalWeeklyRecurringThought = {
  text: string;
  count: number;
  alsoOn?: string[];
  /** @deprecated Prefer sources. */
  entryIds?: string[];
  sources?: InsightSourceRef[];
};

export type JournalWeeklyActivityByEntry = {
  entryId: string;
  items: string[];
};

/** LLM-inferred mood for an entry with no user mood — Insights only. */
export type JournalWeeklyEntryMood = {
  entryId: string;
  mood: string;
};

export type JournalWellbeingLevel = "none" | "struggling" | "at_risk";

export type JournalLetterFeedback = {
  rating: "up" | "down";
  note?: string;
  at: string;
};

export type JournalWeeklyGeneratedParts = {
  letter: boolean;
  felt: boolean;
  moved: boolean;
  wins: boolean;
  thought: boolean;
};

export type JournalWeeklyPatternsSelection = {
  felt: boolean;
  moved: boolean;
  wins: boolean;
  thought: boolean;
};

export type JournalInsightPeriodType =
  | "last7"
  | "last30"
  | "custom"
  | "week"
  | "sinceLast";

export type JournalWeeklyReflection = {
  ownerId: string;
  weekKey: string;
  weekStart: string;
  weekEnd: string;
  periodType?: JournalInsightPeriodType;
  startDate?: string;
  endDate?: string;
  rangeKey?: string;
  letterMarkdown: string;
  /** LLM-written Insights page headline (not a letter excerpt). */
  title?: string;
  preview?: string;
  emotions?: JournalWeeklyEmotionScore[];
  moodSummary?: string;
  arc?: JournalWeeklyArc;
  /** Cited wins; legacy string[] is normalised on parse. */
  wins?: JournalWeeklyCitedItem[];
  promises?: JournalWeeklyCitedItem[];
  recurringThought?: JournalWeeklyRecurringThought;
  activities?: JournalWeeklyActivityByEntry[];
  /** Inferred moods for untagged entries (never written to the journal). */
  entryMoods?: JournalWeeklyEntryMood[];
  /** Which AI parts were requested/generated for this week (opt-in generation). */
  generatedParts?: JournalWeeklyGeneratedParts;
  wellbeing?: { level: JournalWellbeingLevel };
  letterFeedback?: JournalLetterFeedback;
  /** Speechify letter narration (Beatrice). */
  letterAudioUrl?: string;
  letterAudioStatus?: "none" | "generating" | "ready" | "failed";
  letterAudioError?: string;
  letterAudioProgress?: string;
  letterAudioGeneratedAt?: string;
  letterAudioVoiceId?: string;
  meta: {
    generatedAt: string;
    model: string;
    journalEntryCount: number;
    meditationChatCount: number;
    usage?: { input_tokens: number; output_tokens: number } | null;
  };
};

export type JournalWeeklyLetterSummary = {
  weekKey: string;
  weekStart: string;
  weekEnd: string;
  periodType?: JournalInsightPeriodType;
  startDate?: string;
  endDate?: string;
  rangeKey?: string;
  generatedAt: string;
  preview?: string;
  emotions?: JournalWeeklyEmotionScore[];
  activities?: JournalWeeklyActivityByEntry[];
  promises?: JournalWeeklyCitedItem[];
  recurringThought?: JournalWeeklyRecurringThought;
  generatedParts?: JournalWeeklyGeneratedParts;
};

function parseEmotionExamples(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const t = item.trim().replace(/\s+/g, " ");
    if (t.length < 8 || t.length > 220) continue;
    out.push(t);
    if (out.length >= 3) break;
  }
  return out.length > 0 ? out : undefined;
}

function parseWeeklyEmotions(
  raw: unknown,
): JournalWeeklyEmotionScore[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: JournalWeeklyEmotionScore[] = [];
  for (const row of raw) {
    if (!row || typeof row !== "object") continue;
    const name =
      typeof (row as { name?: unknown }).name === "string"
        ? (row as { name: string }).name.trim()
        : "";
    const scoreRaw = (row as { score?: unknown }).score;
    const score =
      typeof scoreRaw === "number"
        ? scoreRaw
        : typeof scoreRaw === "string"
          ? Number(scoreRaw)
          : NaN;
    if (!name || !Number.isFinite(score)) continue;
    const examples = parseEmotionExamples(
      (row as { examples?: unknown }).examples,
    );
    const cited = sourcesOrLegacy(
      (row as { sources?: unknown }).sources,
      (row as { entryIds?: unknown }).entryIds ??
        (row as { entry_ids?: unknown }).entry_ids,
      3,
    );
    out.push({
      name,
      score: Math.max(0, Math.min(10, Math.round(score))),
      ...(examples ? { examples } : {}),
      ...cited,
    });
  }
  if (out.length < 1) return undefined;
  out.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  return out.slice(0, 5);
}

function parseEntryIdList(raw: unknown, max = 6): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: string[] = [];
  const seen = new Set<string>();
  for (const id of raw) {
    if (typeof id !== "string") continue;
    const t = id.trim();
    if (!t || seen.has(t)) continue;
    seen.add(t);
    out.push(t);
    if (out.length >= max) break;
  }
  return out.length > 0 ? out : undefined;
}

function parseInsightSourceRefs(
  raw: unknown,
  max = 6,
): InsightSourceRef[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: InsightSourceRef[] = [];
  for (const row of raw) {
    if (!row || typeof row !== "object") continue;
    const entryId =
      typeof (row as { entryId?: unknown }).entryId === "string"
        ? (row as { entryId: string }).entryId.trim()
        : typeof (row as { entry_id?: unknown }).entry_id === "string"
          ? (row as { entry_id: string }).entry_id.trim()
          : "";
    if (!entryId) continue;
    const quote =
      typeof (row as { quote?: unknown }).quote === "string"
        ? (row as { quote: string }).quote.trim()
        : "";
    out.push(quote ? { entryId, quote } : { entryId });
    if (out.length >= max) break;
  }
  return out.length > 0 ? out : undefined;
}

function sourcesOrLegacy(
  sourcesRaw: unknown,
  entryIdsRaw: unknown,
  max = 6,
): { sources?: InsightSourceRef[]; entryIds?: string[] } {
  const sources = parseInsightSourceRefs(sourcesRaw, max);
  if (sources) {
    return {
      sources,
      entryIds: sources.map((s) => s.entryId),
    };
  }
  const entryIds = parseEntryIdList(entryIdsRaw, max);
  return entryIds ? { entryIds } : {};
}

function parseWeeklyCitedItems(
  raw: unknown,
  maxItems: number,
): JournalWeeklyCitedItem[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: JournalWeeklyCitedItem[] = [];
  for (const item of raw) {
    if (typeof item === "string") {
      const t = item.trim().replace(/\s+/g, " ");
      if (t.length < 4 || t.length > 160) continue;
      out.push({ text: t });
    } else if (item && typeof item === "object") {
      const textRaw = (item as { text?: unknown }).text;
      const t =
        typeof textRaw === "string" ? textRaw.trim().replace(/\s+/g, " ") : "";
      if (t.length < 4 || t.length > 160) continue;
      const entryIds = parseEntryIdList(
        (item as { entryIds?: unknown }).entryIds ??
          (item as { entry_ids?: unknown }).entry_ids,
      );
      const cited = sourcesOrLegacy(
        (item as { sources?: unknown }).sources,
        entryIds,
        3,
      );
      out.push({ text: t, ...cited });
    }
    if (out.length >= maxItems) break;
  }
  return out.length > 0 ? out : undefined;
}

function parseWeeklyStringList(
  raw: unknown,
  maxItems: number,
): string[] | undefined {
  return parseWeeklyCitedItems(raw, maxItems)?.map((c) => c.text);
}

function parseWeeklyArc(raw: unknown): JournalWeeklyArc | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const o = raw as Record<string, unknown>;
  const start = typeof o.start === "string" ? o.start.trim() : "";
  const end = typeof o.end === "string" ? o.end.trim() : "";
  const summary = typeof o.summary === "string" ? o.summary.trim() : "";
  if (!start || !end || !summary || !Array.isArray(o.days)) return undefined;
  const days: JournalWeeklyArcDay[] = [];
  for (const row of o.days) {
    if (!row || typeof row !== "object") continue;
    const date =
      typeof (row as { date?: unknown }).date === "string"
        ? (row as { date: string }).date.trim()
        : "";
    const valueRaw = (row as { value?: unknown }).value;
    const value =
      typeof valueRaw === "number"
        ? valueRaw
        : typeof valueRaw === "string"
          ? Number(valueRaw)
          : NaN;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(value)) continue;
    days.push({
      date,
      value: Math.max(-5, Math.min(5, Math.round(value))),
    });
  }
  if (days.length < 3) return undefined;
  return { start, end, summary, days };
}

function parseWeeklyRecurringThought(
  raw: unknown,
): JournalWeeklyRecurringThought | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const o = raw as Record<string, unknown>;
  const text = typeof o.text === "string" ? o.text.trim() : "";
  const countRaw = o.count;
  const count =
    typeof countRaw === "number"
      ? countRaw
      : typeof countRaw === "string"
        ? Number(countRaw)
        : NaN;
  if (!text || !Number.isFinite(count) || count < 2) return undefined;
  const alsoOn = Array.isArray(o.alsoOn)
    ? o.alsoOn
        .filter(
          (d): d is string =>
            typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d.trim()),
        )
        .map((d) => d.trim())
        .slice(0, 8)
    : undefined;
  return {
    text,
    count: Math.round(count),
    ...(alsoOn && alsoOn.length ? { alsoOn } : {}),
    ...sourcesOrLegacy(o.sources, o.entryIds ?? o.entry_ids, 6),
  };
}

function parseWeeklyEntryMoods(
  raw: unknown,
): JournalWeeklyEntryMood[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: JournalWeeklyEntryMood[] = [];
  const seen = new Set<string>();
  for (const row of raw) {
    if (!row || typeof row !== "object") continue;
    const entryIdRaw =
      (row as { entryId?: unknown }).entryId ??
      (row as { entry_id?: unknown }).entry_id;
    const entryId = typeof entryIdRaw === "string" ? entryIdRaw.trim() : "";
    const moodRaw = (row as { mood?: unknown }).mood;
    if (!entryId || seen.has(entryId)) continue;
    if (typeof moodRaw !== "string" || !moodRaw.trim()) continue;
    const mood = moodRaw.trim().toLowerCase();
    if (!["calm", "good", "mixed", "low", "heavy"].includes(mood)) continue;
    seen.add(entryId);
    out.push({ entryId, mood });
  }
  return out.length > 0 ? out : undefined;
}

function parseWeeklyActivities(
  raw: unknown,
): JournalWeeklyActivityByEntry[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: JournalWeeklyActivityByEntry[] = [];
  for (const row of raw) {
    if (!row || typeof row !== "object") continue;
    const entryIdRaw =
      (row as { entryId?: unknown }).entryId ??
      (row as { entry_id?: unknown }).entry_id;
    const entryId = typeof entryIdRaw === "string" ? entryIdRaw.trim() : "";
    if (!entryId || !Array.isArray((row as { items?: unknown }).items)) continue;
    const items: string[] = [];
    for (const it of (row as { items: unknown[] }).items) {
      if (typeof it !== "string") continue;
      const t = it.trim().toLowerCase().replace(/\s+/g, " ");
      if (t.length < 2 || t.length > 40) continue;
      items.push(t);
      if (items.length >= 4) break;
    }
    if (!items.length) continue;
    out.push({ entryId, items });
  }
  return out.length > 0 ? out : undefined;
}

function parseGeneratedParts(
  raw: unknown,
): JournalWeeklyGeneratedParts | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const o = raw as Record<string, unknown>;
  return {
    letter: o.letter === true,
    felt: o.felt === true,
    moved: o.moved === true,
    wins: o.wins === true,
    thought: o.thought === true,
  };
}

function parseJournalWeeklyReflection(
  raw: unknown,
): JournalWeeklyReflection | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const letterMarkdown =
    typeof o.letterMarkdown === "string" ? o.letterMarkdown : "";
  const generatedParts = parseGeneratedParts(
    o.generatedParts ?? o.generated_parts,
  );
  const metaRaw =
    o.meta && typeof o.meta === "object"
      ? (o.meta as Record<string, unknown>)
      : {};
  const emotions = parseWeeklyEmotions(o.emotions);
  const moodSummary =
    typeof o.moodSummary === "string" && o.moodSummary.trim()
      ? o.moodSummary.trim()
      : undefined;
  const preview =
    typeof o.preview === "string" && o.preview.trim()
      ? o.preview.trim()
      : undefined;
  const title =
    typeof o.title === "string" && o.title.trim() ? o.title.trim() : undefined;
  const arc = parseWeeklyArc(o.arc);
  const wins = parseWeeklyCitedItems(o.wins, 5);
  const promises = parseWeeklyCitedItems(o.promises, 3);
  const recurringThought = parseWeeklyRecurringThought(
    o.recurringThought ?? o.recurring_thought,
  );
  const activities = parseWeeklyActivities(o.activities);
  const entryMoods = parseWeeklyEntryMoods(
    o.entryMoods ?? o.entry_moods,
  );
  const wellbeingLevel =
    o.wellbeing === "none" ||
    o.wellbeing === "struggling" ||
    o.wellbeing === "at_risk"
      ? o.wellbeing
      : o.wellbeing && typeof o.wellbeing === "object"
        ? (o.wellbeing as { level?: unknown }).level === "struggling" ||
          (o.wellbeing as { level?: unknown }).level === "at_risk" ||
          (o.wellbeing as { level?: unknown }).level === "none"
          ? ((o.wellbeing as { level: JournalWellbeingLevel }).level)
          : undefined
        : undefined;
  const hasLetter = Boolean(letterMarkdown.trim());
  const hasGeneratedPart = Boolean(
    generatedParts &&
      (generatedParts.letter ||
        generatedParts.felt ||
        generatedParts.moved ||
        generatedParts.wins ||
        generatedParts.thought),
  );
  const hasPatternPayload = Boolean(
    emotions ||
      arc ||
      wins ||
      promises ||
      recurringThought ||
      activities ||
      entryMoods,
  );
  // Patterns-only weeks may have an empty letter; legacy weeks always had a letter.
  if (!hasLetter && !hasGeneratedPart && !hasPatternPayload) return null;
  const periodTypeRaw = o.periodType;
  const periodType =
    periodTypeRaw === "last7" ||
    periodTypeRaw === "last30" ||
    periodTypeRaw === "custom" ||
    periodTypeRaw === "week"
      ? periodTypeRaw
      : undefined;
  return {
    ownerId: typeof o.ownerId === "string" ? o.ownerId : "",
    weekKey: typeof o.weekKey === "string" ? o.weekKey : "",
    weekStart: typeof o.weekStart === "string" ? o.weekStart : "",
    weekEnd: typeof o.weekEnd === "string" ? o.weekEnd : "",
    ...(periodType ? { periodType } : {}),
    ...(typeof o.startDate === "string" ? { startDate: o.startDate } : {}),
    ...(typeof o.endDate === "string" ? { endDate: o.endDate } : {}),
    ...(typeof o.rangeKey === "string" ? { rangeKey: o.rangeKey } : {}),
    letterMarkdown,
    ...(title ? { title } : {}),
    ...(preview ? { preview } : {}),
    ...(emotions ? { emotions } : {}),
    ...(moodSummary ? { moodSummary } : {}),
    ...(arc ? { arc } : {}),
    ...(wins ? { wins } : {}),
    ...(promises ? { promises } : {}),
    ...(recurringThought ? { recurringThought } : {}),
    ...(activities ? { activities } : {}),
    ...(entryMoods ? { entryMoods } : {}),
    ...(generatedParts ? { generatedParts } : {}),
    ...(wellbeingLevel ? { wellbeing: { level: wellbeingLevel } } : {}),
    ...(typeof o.letterAudioUrl === "string" && o.letterAudioUrl.trim()
      ? { letterAudioUrl: o.letterAudioUrl.trim() }
      : {}),
    ...(o.letterAudioStatus === "none" ||
    o.letterAudioStatus === "generating" ||
    o.letterAudioStatus === "ready" ||
    o.letterAudioStatus === "failed"
      ? { letterAudioStatus: o.letterAudioStatus }
      : {}),
    ...(typeof o.letterAudioError === "string" && o.letterAudioError.trim()
      ? { letterAudioError: o.letterAudioError.trim() }
      : {}),
    ...(typeof o.letterAudioProgress === "string" &&
    o.letterAudioProgress.trim()
      ? { letterAudioProgress: o.letterAudioProgress.trim() }
      : {}),
    ...(typeof o.letterAudioGeneratedAt === "string" &&
    o.letterAudioGeneratedAt.trim()
      ? { letterAudioGeneratedAt: o.letterAudioGeneratedAt.trim() }
      : {}),
    ...(typeof o.letterAudioVoiceId === "string" && o.letterAudioVoiceId.trim()
      ? { letterAudioVoiceId: o.letterAudioVoiceId.trim() }
      : {}),
    meta: {
      generatedAt:
        typeof metaRaw.generatedAt === "string" ? metaRaw.generatedAt : "",
      model: typeof metaRaw.model === "string" ? metaRaw.model : "",
      journalEntryCount:
        typeof metaRaw.journalEntryCount === "number"
          ? metaRaw.journalEntryCount
          : 0,
      meditationChatCount:
        typeof metaRaw.meditationChatCount === "number"
          ? metaRaw.meditationChatCount
          : 0,
      usage:
        metaRaw.usage && typeof metaRaw.usage === "object"
          ? (metaRaw.usage as {
              input_tokens: number;
              output_tokens: number;
            })
          : null,
    },
  };
}

export async function fetchJournalWeeklyReflectionRemote(opts?: {
  week?: string;
  startDate?: string;
  endDate?: string;
  periodType?: JournalInsightPeriodType;
  timeZone?: string;
}): Promise<{
  reflection: JournalWeeklyReflection | null;
  weekKey: string;
  weekStart: string;
  weekEnd: string;
  startDate?: string;
  endDate?: string;
  periodType?: JournalInsightPeriodType;
  rangeKey?: string;
  empty?: boolean;
}> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const params = new URLSearchParams();
  if (opts?.week?.trim()) params.set("week", opts.week.trim());
  if (opts?.startDate?.trim()) params.set("start", opts.startDate.trim());
  if (opts?.endDate?.trim()) params.set("end", opts.endDate.trim());
  if (opts?.periodType) params.set("periodType", opts.periodType);
  if (opts?.timeZone?.trim()) params.set("timeZone", opts.timeZone.trim());
  const qs = params.toString() ? `?${params.toString()}` : "";
  const res = await medimadeFetch(`${base}/journal/weekly-reflection${qs}`, {
    headers: medimadeApiAuthHeaders(),
  });
  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    /* ignore */
  }
  if (!res.ok) {
    const msg =
      (typeof data.detail === "string" && data.detail) ||
      (typeof data.error === "string" && data.error) ||
      res.statusText;
    throw new Error(msg);
  }
  const reflection = parseJournalWeeklyReflection(data.reflection);
  const periodType =
    data.periodType === "last7" ||
    data.periodType === "last30" ||
    data.periodType === "custom" ||
    data.periodType === "week"
      ? data.periodType
      : undefined;
  return {
    reflection,
    weekKey: typeof data.weekKey === "string" ? data.weekKey : "",
    weekStart: typeof data.weekStart === "string" ? data.weekStart : "",
    weekEnd: typeof data.weekEnd === "string" ? data.weekEnd : "",
    ...(typeof data.startDate === "string" ? { startDate: data.startDate } : {}),
    ...(typeof data.endDate === "string" ? { endDate: data.endDate } : {}),
    ...(periodType ? { periodType } : {}),
    ...(typeof data.rangeKey === "string" ? { rangeKey: data.rangeKey } : {}),
    empty: data.empty === true,
  };
}

export async function fetchJournalInsightsPreviewRemote(opts: {
  startDate?: string;
  endDate?: string;
  periodType?: JournalInsightPeriodType;
  timeZone?: string;
}): Promise<{ entryCount: number; meditationCount: number }> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const params = new URLSearchParams({
    preview: "1",
  });
  if (opts.startDate?.trim()) params.set("start", opts.startDate.trim());
  if (opts.endDate?.trim()) params.set("end", opts.endDate.trim());
  if (opts.periodType) params.set("periodType", opts.periodType);
  if (opts.timeZone?.trim()) params.set("timeZone", opts.timeZone.trim());
  const res = await medimadeFetch(
    `${base}/journal/weekly-reflection?${params.toString()}`,
    { headers: medimadeApiAuthHeaders() },
  );
  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    /* ignore */
  }
  if (!res.ok) {
    const msg =
      (typeof data.detail === "string" && data.detail) ||
      (typeof data.error === "string" && data.error) ||
      res.statusText;
    throw new Error(msg);
  }
  return {
    entryCount:
      typeof data.entryCount === "number" ? data.entryCount : 0,
    meditationCount:
      typeof data.meditationCount === "number" ? data.meditationCount : 0,
  };
}

export async function listJournalWeeklyLettersRemote(): Promise<{
  letters: JournalWeeklyLetterSummary[];
  currentWeekKey: string;
}> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/journal/weekly-reflection?list=1`, {
    headers: medimadeApiAuthHeaders(),
  });
  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    /* ignore */
  }
  if (!res.ok) {
    const msg =
      (typeof data.detail === "string" && data.detail) ||
      (typeof data.error === "string" && data.error) ||
      res.statusText;
    throw new Error(msg);
  }
  const raw = Array.isArray(data.letters) ? data.letters : [];
  const letters: JournalWeeklyLetterSummary[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const weekKey = typeof row.weekKey === "string" ? row.weekKey : "";
    const weekStart = typeof row.weekStart === "string" ? row.weekStart : "";
    const weekEnd = typeof row.weekEnd === "string" ? row.weekEnd : "";
    const generatedAt =
      typeof row.generatedAt === "string" ? row.generatedAt : "";
    if (!weekKey || !weekStart || !weekEnd || !generatedAt) continue;
    const preview =
      typeof row.preview === "string" && row.preview.trim()
        ? row.preview.trim()
        : undefined;
    const emotions = parseWeeklyEmotions(row.emotions);
    const activities = parseWeeklyActivities(row.activities);
    const promises = parseWeeklyCitedItems(row.promises, 3);
    const recurringThought = parseWeeklyRecurringThought(
      row.recurringThought ?? row.recurring_thought,
    );
    letters.push({
      weekKey,
      weekStart,
      weekEnd,
      generatedAt,
      ...(typeof row.periodType === "string" &&
      (row.periodType === "last7" ||
        row.periodType === "last30" ||
        row.periodType === "custom" ||
        row.periodType === "week")
        ? { periodType: row.periodType }
        : {}),
      ...(typeof row.startDate === "string" ? { startDate: row.startDate } : {}),
      ...(typeof row.endDate === "string" ? { endDate: row.endDate } : {}),
      ...(typeof row.rangeKey === "string" ? { rangeKey: row.rangeKey } : {}),
      ...(preview ? { preview } : {}),
      ...(emotions ? { emotions } : {}),
      ...(activities ? { activities } : {}),
      ...(promises ? { promises } : {}),
      ...(recurringThought ? { recurringThought } : {}),
    });
  }
  return {
    letters,
    currentWeekKey:
      typeof data.currentWeekKey === "string"
        ? data.currentWeekKey
        : typeof data.currentRangeKey === "string"
          ? data.currentRangeKey
          : "",
  };
}

export async function runJournalWeeklyReflectionRemote(opts?: {
  week?: string;
  startDate?: string;
  endDate?: string;
  periodType?: JournalInsightPeriodType;
  timeZone?: string;
  letter?: boolean;
  patterns?: JournalWeeklyPatternsSelection;
  /** Short correction guidance strings for the model (max 10). */
  corrections?: string[];
  /**
   * When rewriting after thumbs-down: user note + the previous letter
   * (passed as reference so the model can avoid the same mistakes).
   */
  letterRevision?: {
    feedback: string;
    priorLetterMarkdown: string;
  };
  /** @deprecated Prefer letter/patterns selection; kept for older callers. */
  regenerate?: boolean;
}): Promise<{
  reflection: JournalWeeklyReflection | null;
  weekKey: string;
  weekStart: string;
  weekEnd: string;
  startDate?: string;
  endDate?: string;
  periodType?: JournalInsightPeriodType;
  rangeKey?: string;
  empty?: boolean;
  generationsRemaining?: number;
  error?: string;
  code?: string;
}> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const patterns =
    opts?.patterns ??
    ({
      felt: true,
      moved: true,
      wins: true,
      thought: true,
    } satisfies JournalWeeklyPatternsSelection);
  const letter = opts?.letter ?? true;
  const revisionFeedback = opts?.letterRevision?.feedback?.trim() ?? "";
  const revisionPrior = opts?.letterRevision?.priorLetterMarkdown?.trim() ?? "";
  const res = await medimadeFetch(`${base}/journal/weekly-reflection`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({
      ...(opts?.week?.trim() ? { week: opts.week.trim() } : {}),
      ...(opts?.startDate?.trim() ? { startDate: opts.startDate.trim() } : {}),
      ...(opts?.endDate?.trim() ? { endDate: opts.endDate.trim() } : {}),
      ...(opts?.periodType ? { periodType: opts.periodType } : {}),
      ...(opts?.timeZone?.trim() ? { timeZone: opts.timeZone.trim() } : {}),
      letter,
      patterns,
      ...(opts?.corrections?.length
        ? { corrections: opts.corrections.slice(0, 10) }
        : {}),
      ...(revisionFeedback && revisionPrior
        ? {
            letterRevision: {
              feedback: revisionFeedback.slice(0, 800),
              priorLetterMarkdown: revisionPrior.slice(0, 6000),
            },
          }
        : {}),
      ...(opts?.regenerate ? { regenerate: true } : {}),
    }),
  });
  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    /* ignore */
  }
  if (!res.ok) {
    const msg =
      (typeof data.detail === "string" && data.detail.trim()) ||
      (typeof data.error === "string" && data.error.trim()) ||
      (typeof res.statusText === "string" && res.statusText.trim()) ||
      `Request failed (${res.status})`;
    const err = new Error(msg) as Error & {
      code?: string;
      status?: number;
      resetsAt?: string;
    };
    if (typeof data.code === "string") err.code = data.code;
    if (typeof data.resetsAt === "string" && data.resetsAt.trim()) {
      err.resetsAt = data.resetsAt.trim();
    }
    // Gateway/API timeouts often omit a body — treat as daily_limit only when coded.
    err.status = res.status;
    throw err;
  }
  const reflection = parseJournalWeeklyReflection(data.reflection);
  const periodType =
    data.periodType === "last7" ||
    data.periodType === "last30" ||
    data.periodType === "custom" ||
    data.periodType === "week"
      ? data.periodType
      : undefined;
  return {
    reflection,
    weekKey: typeof data.weekKey === "string" ? data.weekKey : "",
    weekStart: typeof data.weekStart === "string" ? data.weekStart : "",
    weekEnd: typeof data.weekEnd === "string" ? data.weekEnd : "",
    ...(typeof data.startDate === "string" ? { startDate: data.startDate } : {}),
    ...(typeof data.endDate === "string" ? { endDate: data.endDate } : {}),
    ...(periodType ? { periodType } : {}),
    ...(typeof data.rangeKey === "string" ? { rangeKey: data.rangeKey } : {}),
    empty: data.empty === true,
  };
}

/** Queue Speechify narration for an Insights letter (async worker). */
export async function generateJournalLetterAudioRemote(opts: {
  startDate: string;
  endDate: string;
  periodType?: JournalInsightPeriodType;
  timeZone?: string;
  /** Speechify voice model id (defaults to Beatrice on the worker). */
  voiceId?: string;
}): Promise<{
  reflection: JournalWeeklyReflection | null;
  weekKey: string;
  weekStart: string;
  weekEnd: string;
  startDate?: string;
  endDate?: string;
  periodType?: JournalInsightPeriodType;
  rangeKey?: string;
}> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const startDate = opts.startDate.trim();
  const endDate = opts.endDate.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
    throw new Error("startDate and endDate are required");
  }
  const voiceId = opts.voiceId?.trim() || "";
  const res = await medimadeFetch(`${base}/journal/weekly-reflection`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({
      action: "generateLetterAudio",
      startDate,
      endDate,
      ...(opts.periodType ? { periodType: opts.periodType } : {}),
      ...(opts.timeZone?.trim() ? { timeZone: opts.timeZone.trim() } : {}),
      ...(voiceId ? { voiceId } : {}),
    }),
  });
  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    /* ignore */
  }
  if (!res.ok) {
    const msg =
      (typeof data.detail === "string" && data.detail.trim()) ||
      (typeof data.error === "string" && data.error.trim()) ||
      (typeof res.statusText === "string" && res.statusText.trim()) ||
      `Request failed (${res.status})`;
    throw new Error(msg);
  }
  const reflection = parseJournalWeeklyReflection(data.reflection);
  const periodType =
    data.periodType === "last7" ||
    data.periodType === "last30" ||
    data.periodType === "custom" ||
    data.periodType === "week"
      ? data.periodType
      : undefined;
  return {
    reflection,
    weekKey: typeof data.weekKey === "string" ? data.weekKey : "",
    weekStart: typeof data.weekStart === "string" ? data.weekStart : "",
    weekEnd: typeof data.weekEnd === "string" ? data.weekEnd : "",
    ...(typeof data.startDate === "string" ? { startDate: data.startDate } : {}),
    ...(typeof data.endDate === "string" ? { endDate: data.endDate } : {}),
    ...(periodType ? { periodType } : {}),
    ...(typeof data.rangeKey === "string" ? { rangeKey: data.rangeKey } : {}),
  };
}

/**
 * Poll until letter audio leaves "generating" (or timeout).
 * Worker can take several minutes for long letters.
 */
export async function pollJournalLetterAudioUntilSettled(opts: {
  startDate: string;
  endDate: string;
  periodType?: JournalInsightPeriodType;
  timeZone?: string;
  /** Max wait; default ~12 minutes. */
  maxMs?: number;
  intervalMs?: number;
  onUpdate?: (reflection: JournalWeeklyReflection) => void;
}): Promise<JournalWeeklyReflection | null> {
  const maxMs = opts.maxMs ?? 12 * 60_000;
  const intervalMs = opts.intervalMs ?? 2500;
  const deadline = Date.now() + maxMs;
  let last: JournalWeeklyReflection | null = null;
  while (Date.now() < deadline) {
    const got = await fetchJournalWeeklyReflectionRemote({
      startDate: opts.startDate,
      endDate: opts.endDate,
      periodType: opts.periodType,
      timeZone: opts.timeZone,
    });
    last = got.reflection;
    if (last) opts.onUpdate?.(last);
    const st = last?.letterAudioStatus;
    if (st === "ready" || st === "failed" || st === "none" || !st) {
      return last;
    }
    await sleepMs(intervalMs);
  }
  return last;
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** API Gateway HTTP APIs hard-cap at 30s; Lambda may still finish and save. */
export function isLikelyInsightsGatewayTimeout(e: unknown): boolean {
  const err = e as Error & { status?: number };
  if (!(e instanceof Error)) return false;
  if (err.status === 504 || err.status === 503) return true;
  return /timeout|timed out|gateway|request failed \(50[34]\)|failed to fetch|networkerror/i.test(
    err.message,
  );
}

/**
 * After a gateway timeout, poll GET until a freshly saved reflection appears
 * (Lambda timeout is 60s and often completes after API Gateway gives up).
 */
export async function pollJournalWeeklyReflectionAfterGenerate(opts: {
  startDate?: string;
  endDate?: string;
  periodType?: JournalInsightPeriodType;
  timeZone?: string;
  /** Ignore reflections older than this (ms since epoch). */
  notBeforeMs: number;
  attempts?: number;
  delayMs?: number;
}): Promise<{
  reflection: JournalWeeklyReflection | null;
  weekKey: string;
  weekStart: string;
  weekEnd: string;
  startDate?: string;
  endDate?: string;
  periodType?: JournalInsightPeriodType;
  rangeKey?: string;
  empty?: boolean;
} | null> {
  const attempts = opts.attempts ?? 16;
  const delayMs = opts.delayMs ?? 2000;
  const floor = opts.notBeforeMs - 15_000;
  for (let i = 0; i < attempts; i++) {
    await sleepMs(delayMs);
    try {
      const got = await fetchJournalWeeklyReflectionRemote({
        ...(opts.startDate ? { startDate: opts.startDate } : {}),
        ...(opts.endDate ? { endDate: opts.endDate } : {}),
        ...(opts.periodType ? { periodType: opts.periodType } : {}),
        ...(opts.timeZone ? { timeZone: opts.timeZone } : {}),
      });
      const genAt = got.reflection?.meta?.generatedAt;
      if (!genAt) continue;
      const t = new Date(genAt).getTime();
      if (Number.isFinite(t) && t >= floor) return got;
    } catch {
      /* keep polling */
    }
  }
  return null;
}

async function streamChatRequest(
  body: Record<string, unknown>,
  onDelta: (chunk: string) => void,
  emptyMessage: string,
): Promise<string> {
  // Shared guest: no model is ever called (the chat URL is unauthenticated, so
  // the server cannot refuse by account — the client never sends).
  if (isSharedGuestSession()) {
    throw new Error("Sign up to use the guide.");
  }
  const url = getMedimadeChatUrl();
  if (!url) {
    throw new Error("VITE_MEDIMADE_CHAT_URL is not set");
  }
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  const ct = res.headers.get("content-type") ?? "";

  if (!res.ok) {
    let msg = res.statusText;
    try {
      if (ct.includes("application/json")) {
        const j = (await res.json()) as { error?: string; detail?: string };
        msg = j.detail ?? j.error ?? msg;
      } else {
        msg = (await res.text()).slice(0, 500) || msg;
      }
    } catch {
      /* keep msg */
    }
    throw new Error(msg);
  }

  if (!ct.includes("text/event-stream")) {
    const t = await res.text();
    throw new Error(
      t.slice(0, 200) || "Expected text/event-stream from chat endpoint",
    );
  }

  const reader = res.body?.getReader();
  if (!reader) {
    throw new Error("No response body");
  }

  const dec = new TextDecoder();
  let carry = "";
  let full = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    carry += dec.decode(value, { stream: true });
    let sep: number;
    while ((sep = carry.indexOf("\n\n")) !== -1) {
      const block = carry.slice(0, sep);
      carry = carry.slice(sep + 2);
      for (const line of block.split("\n")) {
        if (!line.startsWith("data:")) continue;
        const raw = line.replace(/^data:\s*/, "").trim();
        if (!raw) continue;
        let data: { d?: string; done?: boolean; error?: string };
        try {
          data = JSON.parse(raw) as { d?: string; done?: boolean; error?: string };
        } catch {
          continue;
        }
        if (data.error) {
          throw new Error(data.error);
        }
        if (typeof data.d === "string" && data.d.length > 0) {
          full += data.d;
          onDelta(data.d);
        }
      }
    }
  }

  if (!full.trim()) {
    throw new Error(emptyMessage);
  }

  return full;
}

/**
 * Streams Claude tokens from Anthropic via our Lambda (SSE). Calls onDelta for each chunk.
 */
export async function streamMedimadeChat(
  params: {
    meditationStyle: string;
    messages: MedimadeChatTurn[];
    /** When true, style is a journal placeholder — do not lock coach/script to a preset technique. */
    journalMode?: boolean;
    /** Create › By Program — coach gathers per-session customization intake in order. */
    fromProgram?: boolean;
    meditationTargetMinutes?: MeditationTargetMinutes;
    /** How to interpret a reflected journal entry; omit when empty. */
    journalGuidance?: string;
    /**
     * Stable Create Start → Shape context (prompt-cached). Must stay identical
     * across turns for cache hits.
     */
    systemCachedExtra?: string;
    /** Uncached Start overrides / mid-session addenda (does not bust the cache). */
    systemSupplement?: string;
    /** Dev-only Claude A/B; server falls back to Haiku for unknown ids. */
    claudeModel?: string;
  },
  onDelta: (chunk: string) => void,
): Promise<string> {
  const guidance = params.journalGuidance?.trim();
  const cachedExtra = params.systemCachedExtra?.trim();
  const supplement = params.systemSupplement?.trim();
  return streamChatRequest(
    {
      mode: "chat",
      meditationStyle: params.meditationStyle,
      messages: params.messages,
      ...(params.journalMode === true ? { journalMode: true } : {}),
      ...(params.fromProgram === true ? { fromProgram: true } : {}),
      ...(guidance ? { journalGuidance: guidance } : {}),
      ...(cachedExtra ? { systemCachedExtra: cachedExtra } : {}),
      ...(supplement ? { systemSupplement: supplement } : {}),
      ...(params.claudeModel ? { claudeModel: params.claudeModel } : {}),
      ...(isMeditationTargetMinutes(params.meditationTargetMinutes)
        ? { meditationTargetMinutes: params.meditationTargetMinutes }
        : {}),
    },
    onDelta,
    "Empty reply from guide",
  );
}

/**
 * Streams a ~5-minute guided meditation script from Claude using full chat transcript + style hint.
 */
export async function streamMeditationScript(
  params: {
    meditationStyle: string | null;
    transcript: string;
    journalMode?: boolean;
    meditationTargetMinutes?: MeditationTargetMinutes;
    /** Fish playback speed (1 = default); should match create job `speed` for consistent word targets. */
    speechSpeed?: number;
    /** Dev-only Claude A/B; server falls back to Haiku for unknown ids. */
    claudeModel?: string;
  },
  onDelta: (chunk: string) => void,
): Promise<string> {
  return streamChatRequest(
    {
      mode: "generate_script",
      meditationStyle: params.meditationStyle ?? "",
      transcript: params.transcript,
      ...(params.journalMode === true ? { journalMode: true } : {}),
      ...(params.claudeModel ? { claudeModel: params.claudeModel } : {}),
      ...(isMeditationTargetMinutes(params.meditationTargetMinutes)
        ? { meditationTargetMinutes: params.meditationTargetMinutes }
        : {}),
      ...(typeof params.speechSpeed === "number" &&
      Number.isFinite(params.speechSpeed)
        ? { speechSpeed: params.speechSpeed }
        : {}),
    },
    onDelta,
    "Empty script from model",
  );
}

export type GenerateMeditationAudioResponse = {
  audioUrl: string;
  scriptTextUsed: string;
  audioKey: string;
};

export type MeditationAudioJobStatus = {
  jobId: string;
  status: "pending" | "running" | "completed" | "failed" | string;
  audioUrl?: string;
  scriptTextUsed?: string;
  audioKey?: string;
  title?: string;
  description?: string;
  error?: string;
  /** Measured MP3 length when the job completed. */
  durationSeconds?: number | null;
  /** Library row keys when the job wrote a meditation (for Listen curator pin). */
  meditationPk?: string;
  meditationSk?: string;
};

export type BackgroundAudioItem = {
  key: string;
  name: string;
  size: number | null;
  /** Normalized WAV sibling for pro-tier / high-quality download when present. */
  wavKey?: string;
  subcategory?: string;
  /** Catalog tags (lowercase), mainly for compositions / soundscapes. */
  tags?: string[];
  /** Beat frequency in Hz when the bed has a binaural component. */
  binauralHz?: number | null;
  /** Admin-curated pick — “Our Picks” in the soundscape picker. */
  adminFavourite?: boolean;
  /** Consumer-facing pack label (not the S3 folder). */
  customPackName?: string | null;
  /** Composition credit (zenmix / Consciously Originals). */
  composer?: string | null;
  /** Public CDN URL for composition / soundscape cover art when present. */
  coverImageUrl?: string | null;
  /** Smaller JPEG thumb for list / picker cards. */
  coverImageThumbUrl?: string | null;
  /**
   * Vertical focus for Create · Sound 4:1 cover band (CSS object-position Y %).
   * Default centre (50) when unset.
   */
  coverWideCropY?: number | null;
  /** Catalog row time — use as `?v=` on AAC playback after in-place replaces. */
  updatedAt?: string | null;
};

/** Prefer CDN MP3 for previews and mixer jobs (`background-audio/…` beds). */
export {
  backgroundAudioPlaybackKey,
  backgroundAudioStreamingKey,
} from "@consciously/common";

export type BackgroundAudioByCategory = {
  baseUrl?: string;
  nature: BackgroundAudioItem[];
  music: BackgroundAudioItem[];
  /** Full-length pieces picked whole, rather than looped beds. */
  compositions: BackgroundAudioItem[];
  drums: BackgroundAudioItem[];
  noise: BackgroundAudioItem[];
  factoryMixes?: MixerFactoryPreset[];
  /** Tag type vocabularies for composition / soundscape filters. */
  compositionTagTypes?: AdminCompositionTagType[];
};

export type VoiceGender = "male" | "female";
export const VOICE_ENERGY_VALUES = [
  "dreamy",
  "calm",
  "warm",
  "steady",
  "bright",
  "strong",
] as const;
export type VoiceEnergy = (typeof VOICE_ENERGY_VALUES)[number];
export type VoicePitch = "low" | "mid" | "high";
export type VoiceAccent = "UK" | "US" | "African";

export const PREFERRED_SPEAKER_SLOT_COUNT = 3;

export type VoicePreferredTraits = {
  energy: VoiceEnergy[];
  pitch: VoicePitch | null;
  gender: VoiceGender | null;
  accent: VoiceAccent | null;
  /** Ordered speaker model IDs (up to 3). Empty slots omitted. */
  speakers: string[];
  /** When true, write script sections one after another instead of in parallel. */
  writeSectionsInOrder?: boolean;
};

export function emptyVoicePrefs(): VoicePreferredTraits {
  return {
    energy: [],
    pitch: null,
    gender: null,
    accent: null,
    speakers: [],
    writeSectionsInOrder: false,
  };
}

export function hasVoicePrefs(
  prefs: VoicePreferredTraits | null | undefined,
): boolean {
  if (!prefs) return false;
  return Boolean(
    (prefs.energy && prefs.energy.length > 0) ||
      prefs.pitch ||
      prefs.gender ||
      prefs.accent ||
      (prefs.speakers && prefs.speakers.length > 0),
  );
}

export function coerceEnergy(raw: unknown): VoiceEnergy | null {
  if (typeof raw !== "string") return null;
  return (VOICE_ENERGY_VALUES as readonly string[]).includes(raw)
    ? (raw as VoiceEnergy)
    : null;
}

export function coerceEnergies(raw: unknown): VoiceEnergy[] {
  const found = new Set<VoiceEnergy>();
  const add = (v: unknown) => {
    const e = coerceEnergy(v);
    if (e) found.add(e);
  };
  if (Array.isArray(raw)) {
    for (const v of raw) add(v);
  } else {
    add(raw);
  }
  return VOICE_ENERGY_VALUES.filter((e) => found.has(e));
}

export function coercePreferredSpeakers(raw: unknown): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  if (!Array.isArray(raw)) return ids;
  for (const v of raw) {
    if (typeof v !== "string") continue;
    const id = v.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
    if (ids.length >= PREFERRED_SPEAKER_SLOT_COUNT) break;
  }
  return ids;
}

export function coerceVoicePrefs(raw: unknown): VoicePreferredTraits {
  if (!raw || typeof raw !== "object") return emptyVoicePrefs();
  const o = raw as Record<string, unknown>;
  const pitch =
    o.pitch === "low" || o.pitch === "mid" || o.pitch === "high" ? o.pitch : null;
  const gender = o.gender === "male" || o.gender === "female" ? o.gender : null;
  let accent: VoiceAccent | null = null;
  if (typeof o.accent === "string") {
    const n = o.accent.trim().toLowerCase();
    if (n === "uk") accent = "UK";
    else if (n === "us") accent = "US";
    else if (n === "african") accent = "African";
  }
  return {
    energy: coerceEnergies(o.energy),
    pitch,
    gender,
    accent,
    speakers: coercePreferredSpeakers(o.speakers),
    writeSectionsInOrder: o.writeSectionsInOrder === true,
  };
}

export function coerceStyleVoicePrefsMap(
  raw: unknown,
): Record<string, VoicePreferredTraits> {
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, VoicePreferredTraits> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    out[k] = coerceVoicePrefs(v);
  }
  return out;
}

export type FishSpeaker = {
  name: string;
  modelId: string;
  description?: string;
  /** Meditation types this voice suits, for tag pills. Free text. */
  goodFor?: string[];
  /** Omitted when not specified. */
  gender?: VoiceGender;
  energy?: VoiceEnergy[];
  pitch?: VoicePitch;
  accent?: VoiceAccent;
  /** TTS vendor. Live `/fish/speakers` includes this; hardcoded fallbacks are Fish. */
  brand?: "fish" | "speechify";
  /** Speechify SSML prosody rate percent from admin. Null/omit = Speechify default. */
  speechifyRate?: number | null;
  /** Photoreal portrait appearance brief (admin). */
  appearanceDescription?: string;
  /** Portrait backdrop color / gradient brief (admin). */
  portraitBgColor?: string;
  portraitImageKey?: string | null;
  portraitImageUrl?: string | null;
  /** Admin row timestamp — Create/mixer append this to bust cached samples. */
  updatedAt?: string;
  /** Live measured WPM by delivery, from an approved calibration. */
  liveWpm?: Partial<Record<"casual" | "guided" | "open_sits", number>>;
};

export type OrpheusSpeaker = {
  id: string;
  name: string;
  description?: string;
};

export type TtsProvider = "fish" | "orpheus" | "speechify";

export function ttsProviderForSpeaker(
  speaker: Pick<FishSpeaker, "brand"> | null | undefined,
): Exclude<TtsProvider, "orpheus"> {
  return speaker?.brand === "speechify" ? "speechify" : "fish";
}

/** Fish pause render path. Default `segmented` (ffmpeg silence). */
export type FishPauseMode = "native" | "segmented";

/** Pedalboard preset for light delay + reverb (sound mixer / speaker previews). */
export const VOICE_FX_PRESET_MEDITATION_MIXER = "mixer";

export type VoiceFxApiResponse = {
  format: string;
  sampleRate: number;
  channels: number;
  audioBase64: string;
  preset?: string;
  inputFormat?: string;
};

/**
 * POST /audio/voice-fx — MP3/WAV in (base64), WAV out. Used for custom flows; speaker previews use pre-built `-fx.wav` on the CDN when available.
 */
export async function applyVoiceFx(params: {
  audioBase64: string;
  preset?: string;
  inputFormat?: "mp3" | "wav" | "auto";
}): Promise<VoiceFxApiResponse> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/audio/voice-fx`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      audioBase64: params.audioBase64,
      preset: params.preset ?? VOICE_FX_PRESET_MEDITATION_MIXER,
      inputFormat: params.inputFormat ?? "auto",
    }),
  });
  const data = (await res.json()) as VoiceFxApiResponse & { error?: string };
  if (!res.ok) {
    throw new Error(data.error ?? res.statusText);
  }
  return data;
}

const FISH_SPEAKERS_CACHE_KEY = "mm_fish_speakers_v2";
const HIDDEN_FISH_SPEAKER_MODEL_ID = "8d797adca9af48ca9e8a1c7284db1d6c";

type FishSpeakersClientCache = {
  version: string;
  speakers: FishSpeaker[];
};

let fishSpeakersMemory: FishSpeakersClientCache | null = null;
let styleVoicePrefsMemory: Record<string, VoicePreferredTraits> | null = null;

export type DeliveryPacingClient = {
  shares: Record<"casual" | "guided" | "open_sits", number>;
  wpm: Record<"casual" | "guided" | "open_sits", number>;
  charsPerWord: number;
};

function seededDeliveryPacing(): DeliveryPacingClient {
  const profiles = defaultDeliveryProfiles();
  return {
    shares: {
      casual: creditSpeechShare(profiles, "casual"),
      guided: creditSpeechShare(profiles, "guided"),
      open_sits: creditSpeechShare(profiles, "open_sits"),
    },
    wpm: {
      casual: defaultWpmFor(profiles, "casual"),
      guided: defaultWpmFor(profiles, "guided"),
      open_sits: defaultWpmFor(profiles, "open_sits"),
    },
    charsPerWord: profiles.shared.charsPerWord,
  };
}

let deliveryPacingMemory: DeliveryPacingClient | null = null;

export function getDeliveryPacing(): DeliveryPacingClient {
  return deliveryPacingMemory ?? seededDeliveryPacing();
}

function rememberDeliveryPacing(raw: {
  deliveryShares?: Partial<DeliveryPacingClient["shares"]>;
  defaultWpm?: Partial<DeliveryPacingClient["wpm"]>;
  charsPerWord?: number;
}): void {
  const seed = seededDeliveryPacing();
  const share = raw.deliveryShares ?? {};
  const wpm = raw.defaultWpm ?? {};
  deliveryPacingMemory = {
    shares: {
      casual: typeof share.casual === "number" ? share.casual : seed.shares.casual,
      guided: typeof share.guided === "number" ? share.guided : seed.shares.guided,
      open_sits:
        typeof share.open_sits === "number" ? share.open_sits : seed.shares.open_sits,
    },
    wpm: {
      casual: typeof wpm.casual === "number" ? wpm.casual : seed.wpm.casual,
      guided: typeof wpm.guided === "number" ? wpm.guided : seed.wpm.guided,
      open_sits: typeof wpm.open_sits === "number" ? wpm.open_sits : seed.wpm.open_sits,
    },
    charsPerWord:
      typeof raw.charsPerWord === "number" && raw.charsPerWord > 0
        ? raw.charsPerWord
        : seed.charsPerWord,
  };
}
let fishSpeakersInflight: Promise<FishSpeaker[]> | null = null;
const preloadedSpeakerSampleUrls = new Set<string>();

function fishSpeakersCacheVersion(speakers: FishSpeaker[]): string {
  return speakers
    .map((s) =>
      [
        s.modelId,
        s.updatedAt ?? "",
        s.name,
        s.brand ?? "",
        s.gender ?? "",
        coerceEnergies(s.energy).join(","),
        s.pitch ?? "",
        s.accent ?? "",
        s.description ?? "",
        (s.goodFor ?? []).join(","),
        s.speechifyRate == null ? "" : String(s.speechifyRate),
        s.liveWpm ? JSON.stringify(s.liveWpm) : "",
      ].join("\0"),
    )
    .sort()
    .join("\n");
}

function normalizeFishSpeakersList(speakers: FishSpeaker[]): FishSpeaker[] {
  return speakers
    .filter((s) => s.modelId !== HIDDEN_FISH_SPEAKER_MODEL_ID)
    .map((s) => {
      const energy = coerceEnergies(s.energy);
      return energy.length ? { ...s, energy } : { ...s, energy: undefined };
    });
}

function readFishSpeakersLocalCache(): FishSpeakersClientCache | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(FISH_SPEAKERS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<FishSpeakersClientCache>;
    if (
      typeof parsed.version !== "string" ||
      !parsed.version.trim() ||
      !Array.isArray(parsed.speakers)
    ) {
      return null;
    }
    const speakers = normalizeFishSpeakersList(
      parsed.speakers.filter(
        (s): s is FishSpeaker =>
          Boolean(s) &&
          typeof s === "object" &&
          typeof (s as FishSpeaker).modelId === "string" &&
          typeof (s as FishSpeaker).name === "string",
      ),
    );
    if (speakers.length === 0) return null;
    return { version: parsed.version.trim(), speakers };
  } catch {
    return null;
  }
}

function writeFishSpeakersLocalCache(entry: FishSpeakersClientCache): void {
  fishSpeakersMemory = entry;
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(FISH_SPEAKERS_CACHE_KEY, JSON.stringify(entry));
  } catch {
    /* quota / private mode */
  }
}

/** Sync peek of memory/localStorage voice list — for first-paint hydration. */
export function peekFishSpeakersCache(): FishSpeaker[] | null {
  if (fishSpeakersMemory) return fishSpeakersMemory.speakers;
  const local = readFishSpeakersLocalCache();
  if (local) {
    fishSpeakersMemory = local;
    return local.speakers;
  }
  return null;
}

/** Drop client-side voice picker cache (call after admin voice edits). */
export function invalidateFishSpeakersClientCache(): void {
  fishSpeakersMemory = null;
  fishSpeakersInflight = null;
  styleVoicePrefsMemory = null;
  preloadedSpeakerSampleUrls.clear();
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(FISH_SPEAKERS_CACHE_KEY);
  } catch {
    /* ignore */
  }
}

function speakerSampleMediaUrl(base: string, key: string): string {
  const b = base.replace(/\/+$/, "");
  const k = key.replace(/^\/+/, "");
  return `${b}/${k}`;
}

/** Warm browser HTTP cache for Create › Audio voice preview stems. */
export function preloadFishSpeakerSamples(
  speakers: FishSpeaker[],
  mediaBaseUrl?: string | null,
  limit = 32,
): void {
  if (typeof window === "undefined") return;
  const base = (mediaBaseUrl?.trim() || getMedimadeMediaBaseUrl() || "").trim();
  if (!base || speakers.length === 0) return;
  let n = 0;
  for (const speaker of speakers) {
    if (n >= limit) break;
    const dry = withSpeakerSampleCacheBust(
      speakerSampleMediaUrl(
        base,
        speakerPreviewLoudDrySampleKey(
          speaker.modelId,
          FIXED_SPEECH_PREVIEW_SPEED,
          speaker.brand,
        ),
      ),
      speaker.updatedAt,
    );
    const wet = withSpeakerSampleCacheBust(
      speakerSampleMediaUrl(
        base,
        speakerPreviewLoudFxSampleKey(
          speaker.modelId,
          FIXED_SPEECH_PREVIEW_SPEED,
          speaker.brand,
        ),
      ),
      speaker.updatedAt,
    );
    for (const url of [dry, wet]) {
      if (!url || preloadedSpeakerSampleUrls.has(url)) continue;
      preloadedSpeakerSampleUrls.add(url);
      // Warm CDN cache without attaching to the document.
      void fetch(url, {
        mode: "cors",
        credentials: "omit",
        cache: "force-cache",
      }).catch(() => undefined);
    }
    n += 1;
  }
}

async function fetchFishSpeakersNetwork(): Promise<FishSpeaker[]> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/fish/speakers`, {
    cache: "no-store",
  });
  const data = (await res.json()) as {
    speakers?: FishSpeaker[];
    styleVoicePrefs?: unknown;
    deliveryShares?: Partial<DeliveryPacingClient["shares"]>;
    defaultWpm?: Partial<DeliveryPacingClient["wpm"]>;
    charsPerWord?: number;
    error?: string;
    detail?: string;
  };
  if (!res.ok) {
    const msg = data.detail ?? data.error ?? res.statusText;
    throw new Error(msg);
  }
  const speakers = normalizeFishSpeakersList(data.speakers ?? []);
  styleVoicePrefsMemory = coerceStyleVoicePrefsMap(data.styleVoicePrefs);
  rememberDeliveryPacing(data);
  writeFishSpeakersLocalCache({
    version: fishSpeakersCacheVersion(speakers),
    speakers,
  });
  preloadFishSpeakerSamples(speakers);
  return speakers;
}

export async function listStyleVoicePrefs(): Promise<
  Record<string, VoicePreferredTraits>
> {
  if (styleVoicePrefsMemory) return styleVoicePrefsMemory;
  await fetchFishSpeakersNetwork();
  return styleVoicePrefsMemory ?? {};
}

/** Every visible voice, including Fish when customers have Fish hidden. Admin screens only. */
export async function listAllFishSpeakersForAdmin(): Promise<FishSpeaker[]> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/fish/speakers?all=1`, {
    cache: "no-store",
  });
  const data = (await res.json()) as {
    speakers?: FishSpeaker[];
    error?: string;
    detail?: string;
  };
  if (!res.ok) throw new Error(data.detail ?? data.error ?? res.statusText);
  return normalizeFishSpeakersList(data.speakers ?? []);
}

export async function listFishSpeakers(opts?: {
  /** Bypass client cache. */
  refresh?: boolean;
}): Promise<FishSpeaker[]> {
  const refresh = opts?.refresh === true;

  if (!refresh) {
    if (fishSpeakersMemory) {
      preloadFishSpeakerSamples(fishSpeakersMemory.speakers);
      return fishSpeakersMemory.speakers;
    }
    const local = readFishSpeakersLocalCache();
    if (local) {
      fishSpeakersMemory = local;
      preloadFishSpeakerSamples(local.speakers);
      // Revalidate in background; return cached immediately.
      void fetchFishSpeakersNetwork().catch(() => undefined);
      return local.speakers;
    }
    if (fishSpeakersInflight) return fishSpeakersInflight;
  }

  const run = fetchFishSpeakersNetwork();
  if (!refresh) fishSpeakersInflight = run;
  try {
    return await run;
  } finally {
    if (fishSpeakersInflight === run) fishSpeakersInflight = null;
  }
}

export async function listOrpheusSpeakers(): Promise<OrpheusSpeaker[]> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/orpheus/speakers`);
  const data = (await res.json()) as {
    voices?: OrpheusSpeaker[];
    error?: string;
    detail?: string;
  };
  if (!res.ok) {
    const msg = data.detail ?? data.error ?? res.statusText;
    throw new Error(msg);
  }
  return data.voices ?? [];
}

const ORPHEUS_PREVIEW_LINE =
  "Take a slow breath in, and let it go.";

/** Live Orpheus preview via `POST /orpheus/tts` (WAV blob). */
export async function fetchOrpheusSpeechPreview(params: {
  voice: string;
  speed?: number;
  input?: string;
}): Promise<Blob> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/orpheus/tts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      input: params.input ?? ORPHEUS_PREVIEW_LINE,
      voice: params.voice,
      response_format: "wav",
      ...(typeof params.speed === "number" && Number.isFinite(params.speed)
        ? { speed: params.speed }
        : {}),
    }),
  });
  if (!res.ok) {
    let msg = res.statusText;
    try {
      const data = (await res.json()) as { error?: string; detail?: string };
      msg = data.detail ?? data.error ?? msg;
    } catch {
      /* binary or empty */
    }
    throw new Error(msg);
  }
  return res.blob();
}

/** Calls backend Lambda to generate script (if needed), synthesize with Fish, store in S3, and return CloudFront URL. */
export async function generateMeditationAudio(params: {
  meditationStyle: string | null;
  transcript: string;
  scriptText?: string | null;
  reference_id: string;
  ttsProvider?: TtsProvider;
  speed?: number;
  /** If set, applies voice FX (Pedalboard) after loudness normalization. */
  voiceFxPreset?: string | null;
  voiceFxDial?: number;
  /** @deprecated use layered background keys + gains */
  backgroundSoundKey?: string | null;
  backgroundNatureKey?: string | null;
  backgroundMusicKey?: string | null;
  backgroundDrumsKey?: string | null;
  backgroundNoiseKey?: string | null;
  backgroundNatureGain?: number;
  backgroundMusicGain?: number;
  backgroundDrumsGain?: number;
  backgroundNoiseGain?: number;
}): Promise<GenerateMeditationAudioResponse> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");

  const speed =
    typeof params.speed === "number" && Number.isFinite(params.speed)
      ? params.speed
      : undefined;
  const backgroundSoundKey =
    typeof params.backgroundSoundKey === "string" &&
    params.backgroundSoundKey.trim().length > 0
      ? params.backgroundSoundKey.trim()
      : undefined;

  const trimBg = (v: string | null | undefined) =>
    typeof v === "string" && v.trim().length > 0 ? v.trim() : undefined;

  const backgroundNatureKey = trimBg(params.backgroundNatureKey ?? null);
  const backgroundMusicKey = trimBg(params.backgroundMusicKey ?? null);
  const backgroundDrumsKey = trimBg(params.backgroundDrumsKey ?? null);
  const backgroundNoiseKey = trimBg(params.backgroundNoiseKey ?? null);

  const jobBody: Record<string, unknown> = {
    meditationStyle: params.meditationStyle ?? "",
    transcript: params.transcript,
    scriptText: params.scriptText ?? "",
    reference_id: params.reference_id,
    ...(params.ttsProvider ? { ttsProvider: params.ttsProvider } : {}),
    ...(params.voiceFxPreset ? { voiceFxPreset: params.voiceFxPreset } : {}),
    ...(typeof params.voiceFxDial === "number" ? { voiceFxDial: params.voiceFxDial } : {}),
    ...(speed === undefined ? {} : { speed }),
    ...(backgroundSoundKey === undefined ? {} : { backgroundSoundKey }),
    ...(backgroundNatureKey ? { backgroundNatureKey } : {}),
    ...(backgroundMusicKey ? { backgroundMusicKey } : {}),
    ...(backgroundDrumsKey ? { backgroundDrumsKey } : {}),
    ...(backgroundNoiseKey ? { backgroundNoiseKey } : {}),
    ...(sessionTokenForBody() ? { sessionToken: sessionTokenForBody() } : {}),
  };

  if (typeof params.backgroundNatureGain === "number") {
    jobBody.backgroundNatureGain = params.backgroundNatureGain;
  }
  if (typeof params.backgroundMusicGain === "number") {
    jobBody.backgroundMusicGain = params.backgroundMusicGain;
  }
  if (typeof params.backgroundDrumsGain === "number") {
    jobBody.backgroundDrumsGain = params.backgroundDrumsGain;
  }
  if (typeof params.backgroundNoiseGain === "number") {
    jobBody.backgroundNoiseGain = params.backgroundNoiseGain;
  }

  const createRes = await medimadeFetch(`${base}/meditation/audio/jobs`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify(jobBody),
  });

  const createData = (await createRes.json()) as {
    jobId?: string;
    error?: string;
    detail?: string;
  };

  if (!createRes.ok || !createData.jobId) {
    const authMsg = meditationAudioAuthFailureMessage(
      createRes.status,
      createData.detail ?? createData.error,
    );
    throw new Error(
      authMsg ??
        (createData.detail ??
          createData.error ??
          createRes.statusText ??
          "Audio job creation failed"),
    );
  }

  const jobId = createData.jobId;

  // Poll job status until completion or failure.
  const start = Date.now();
  const timeoutMs = 10 * 60 * 1000; // 10 minutes
  let delayMs = 1500;

  while (true) {
    if (Date.now() - start > timeoutMs) {
      throw new Error("Audio generation timed out");
    }

    const statusRes = await medimadeFetch(meditationAudioJobStatusUrl(base, jobId), {
      headers: medimadeApiAuthHeaders(),
    });
    const statusData = (await statusRes.json()) as {
      status?: string;
      audioUrl?: string;
      scriptTextUsed?: string;
      audioKey?: string;
      error?: string;
    };

    if (!statusRes.ok) {
      const msg =
        statusData.error ?? statusRes.statusText ?? "Audio job status failed";
      throw new Error(msg);
    }

    if (statusData.status === "completed") {
      if (!statusData.audioUrl || !statusData.scriptTextUsed || !statusData.audioKey) {
        throw new Error("Audio job completed with incomplete data");
      }
      return {
        audioUrl: statusData.audioUrl,
        scriptTextUsed: statusData.scriptTextUsed,
        audioKey: statusData.audioKey,
      };
    }

    if (statusData.status === "failed") {
      throw new Error(statusData.error ?? "Audio generation failed");
    }

    await new Promise((r) => setTimeout(r, delayMs));
    delayMs = Math.min(5000, delayMs + 500);
  }
}

/** Creates an async meditation audio job and returns the job id (does not poll). */
export async function createMeditationAudioJob(params: {
  meditationStyle: string | null;
  /** When true, library metadata must infer preset `meditationType` from chat + script (journal flow). */
  journalMode?: boolean;
  /** Guided length for worker script generation when `scriptText` is empty. */
  meditationTargetMinutes?: MeditationTargetMinutes;
  transcript: string;
  scriptText?: string | null;
  reference_id: string;
  ttsProvider?: TtsProvider;
  /** Fish Audio model. New jobs send `s2.1-pro-free`; `s1` remains accepted. */
  fishTtsModel?: "s2.1-pro" | "s2.1-pro-free" | "s1" | string;
  /** Dev-only Claude A/B for worker script + metadata generation. */
  claudeModel?: string;
  /** Dev: Fish qualitative tags vs ffmpeg silence chunks. Default segmented. */
  fishPauseMode?: FishPauseMode;
  /**
   * Dev: silence_words_haiku — Haiku each phase toward its target (no
   * whole-script gate). When omitted, worker uses admin streamPhasesToTts.
   */
  streamPhasesToTts?: boolean;
  /** Dev: also render Speechify warm + calm emotion stems (serial). */
  speechifyEmotionVariants?: boolean;
  /** Dev: skip wet Voice FX bounce entirely (dry stem only). */
  skipVoiceFx?: boolean;
  /** Dev: disable Speechify API loudness_normalization (raw volume A/B). */
  skipSpeechifyLoudnorm?: boolean;
  /** Dev override for Speechify SSML rate percent (admin voice default when omitted). */
  speechifyRate?: number | null;
  /** Experienced pacing — cued open sits (~1–2 min); same Length target. */
  longerBreaks?: boolean;
  /** Casual | Guided | Open sits (Sound step delivery). */
  deliveryStyle?: "casual" | "guided" | "open_sits";
  /** Program shelf audio — keep off My Creations. */
  excludeFromLibrary?: boolean;
  /** Ideate life-area id when generated from that area / goal path. */
  lifeAreaId?: string | null;
  /** Create-path snapshot for Library “How this was made”. */
  creationProvenance?: MeditationCreationProvenance | null;
  speed?: number;
  /** If set, applies voice FX (Pedalboard) after loudness normalization. */
  voiceFxPreset?: string | null;
  voiceFxDial?: number;
  /** Bed-only seconds before voice (e.g. 0, 2, or 20). */
  leadInSeconds?: number;
  /** Fade beds after voice ends (default true). */
  fadeOut?: boolean;
  /**
   * Optional library + spoken title override (Story narrations).
   * When set, the worker skips Claude title derivation for this field.
   */
  title?: string;
  /** Admin: create under the Consciously house account. */
  asHouse?: boolean;
  /** @deprecated use layered background keys + gains */
  backgroundSoundKey?: string | null;
  backgroundNatureKey?: string | null;
  backgroundMusicKey?: string | null;
  backgroundDrumsKey?: string | null;
  backgroundNoiseKey?: string | null;
  backgroundNatureGain?: number;
  backgroundMusicGain?: number;
  backgroundDrumsGain?: number;
  backgroundNoiseGain?: number;
}): Promise<{ jobId: string }> {
  // Shared guest: generation is refused before any request — sign-up sheet instead.
  if (guestBlocks("meditation")) {
    throw new Error("Sign up to create your own meditation.");
  }
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");

  const speed =
    typeof params.speed === "number" && Number.isFinite(params.speed)
      ? params.speed
      : undefined;
  const backgroundSoundKey =
    typeof params.backgroundSoundKey === "string" &&
    params.backgroundSoundKey.trim().length > 0
      ? params.backgroundSoundKey.trim()
      : undefined;

  const trimBg = (v: string | null | undefined) =>
    typeof v === "string" && v.trim().length > 0 ? v.trim() : undefined;

  const backgroundNatureKey = trimBg(params.backgroundNatureKey ?? null);
  const backgroundMusicKey = trimBg(params.backgroundMusicKey ?? null);
  const backgroundDrumsKey = trimBg(params.backgroundDrumsKey ?? null);
  const backgroundNoiseKey = trimBg(params.backgroundNoiseKey ?? null);

  const meditationTargetMinutes = coerceMeditationTargetMinutes(
    params.meditationTargetMinutes,
  );

  const jobBody: Record<string, unknown> = {
    meditationStyle: params.meditationStyle ?? "",
    transcript: params.transcript,
    scriptText: params.scriptText ?? "",
    reference_id: params.reference_id,
    ...(params.ttsProvider ? { ttsProvider: params.ttsProvider } : {}),
    ...(params.fishTtsModel ? { fishTtsModel: params.fishTtsModel } : {}),
    ...(params.claudeModel ? { claudeModel: params.claudeModel } : {}),
    ...(params.fishPauseMode === "native" || params.fishPauseMode === "segmented"
      ? { fishPauseMode: params.fishPauseMode }
      : {}),
    ...(typeof params.streamPhasesToTts === "boolean"
      ? { streamPhasesToTts: params.streamPhasesToTts }
      : {}),
    ...(params.speechifyEmotionVariants === true
      ? { speechifyEmotionVariants: true }
      : {}),
    ...(params.skipVoiceFx === true ? { skipVoiceFx: true } : {}),
    ...(params.skipSpeechifyLoudnorm === true
      ? { skipSpeechifyLoudnorm: true }
      : {}),
    ...(typeof params.speechifyRate === "number" &&
    Number.isFinite(params.speechifyRate)
      ? {
          speechifyRate: Math.max(
            -50,
            Math.min(50, Math.round(params.speechifyRate)),
          ),
        }
      : {}),
    ...(params.longerBreaks === true ? { longerBreaks: true } : {}),
    ...(params.deliveryStyle === "casual" ||
    params.deliveryStyle === "guided" ||
    params.deliveryStyle === "open_sits"
      ? { deliveryStyle: params.deliveryStyle }
      : {}),
    meditationTargetMinutes,
    ...(params.journalMode === true ? { journalMode: true } : {}),
    ...(params.excludeFromLibrary === true ? { excludeFromLibrary: true } : {}),
    ...(typeof params.lifeAreaId === "string" && params.lifeAreaId.trim()
      ? { lifeAreaId: params.lifeAreaId.trim() }
      : {}),
    ...(params.creationProvenance
      ? { creationProvenance: params.creationProvenance }
      : {}),
    ...(params.asHouse === true ? { asHouse: true } : {}),
    ...(params.voiceFxPreset ? { voiceFxPreset: params.voiceFxPreset } : {}),
    ...(typeof params.voiceFxDial === "number" ? { voiceFxDial: params.voiceFxDial } : {}),
    ...(typeof params.leadInSeconds === "number" &&
    Number.isFinite(params.leadInSeconds) &&
    params.leadInSeconds >= 0
      ? { leadInSeconds: params.leadInSeconds }
      : {}),
    ...(typeof params.fadeOut === "boolean" ? { fadeOut: params.fadeOut } : {}),
    ...(typeof params.title === "string" && params.title.trim()
      ? { title: params.title.trim().slice(0, 120) }
      : {}),
    ...(sessionTokenForBody() ? { sessionToken: sessionTokenForBody() } : {}),
    ...(speed === undefined ? {} : { speed }),
    ...(backgroundSoundKey === undefined ? {} : { backgroundSoundKey }),
    ...(backgroundNatureKey ? { backgroundNatureKey } : {}),
    ...(backgroundMusicKey ? { backgroundMusicKey } : {}),
    ...(backgroundDrumsKey ? { backgroundDrumsKey } : {}),
    ...(backgroundNoiseKey ? { backgroundNoiseKey } : {}),
  };

  if (typeof params.backgroundNatureGain === "number") {
    jobBody.backgroundNatureGain = params.backgroundNatureGain;
  }
  if (typeof params.backgroundMusicGain === "number") {
    jobBody.backgroundMusicGain = params.backgroundMusicGain;
  }
  if (typeof params.backgroundDrumsGain === "number") {
    jobBody.backgroundDrumsGain = params.backgroundDrumsGain;
  }
  if (typeof params.backgroundNoiseGain === "number") {
    jobBody.backgroundNoiseGain = params.backgroundNoiseGain;
  }

  const createRes = await medimadeFetch(`${base}/meditation/audio/jobs`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify(jobBody),
  });

  let createData: { jobId?: string; error?: string; detail?: string } = {};
  try {
    createData = (await createRes.json()) as typeof createData;
  } catch {
    throw new Error(
      meditationAudioAuthFailureMessage(createRes.status, null) ??
        `Audio job creation failed (${createRes.status || "network error"})`,
    );
  }

  if (!createRes.ok || !createData.jobId) {
    const authMsg = meditationAudioAuthFailureMessage(
      createRes.status,
      createData.detail ?? createData.error,
    );
    throw new Error(
      authMsg ??
        (createData.detail ??
          createData.error ??
          createRes.statusText ??
          "Audio job creation failed"),
    );
  }

  return { jobId: createData.jobId };
}

export async function getMeditationAudioJobStatus(
  jobId: string,
): Promise<MeditationAudioJobStatus> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const id = jobId.trim();
  if (!id) throw new Error("jobId is required");

  const res = await medimadeFetch(meditationAudioJobStatusUrl(base, id), {
    headers: medimadeApiAuthHeaders(),
  });
  const data = (await res.json()) as MeditationAudioJobStatus;
  if (!res.ok) {
    throw new Error(
      meditationAudioAuthFailureMessage(res.status, data.error) ??
        (data.error ?? res.statusText ?? "Audio job status failed"),
    );
  }
  return { ...data, jobId: data.jobId ?? id };
}

export type AdminSoundCategory = "music" | "compositions" | "ambience" | "drums" | "noise";

/** loop_verified is categorised with the loop seam checked — admin-only marker. */
export type AdminSoundStatus =
  | "in_use"
  | "pending"
  | "unused"
  | "categorised"
  | "loop_verified";

export type AdminSoundProcessingStage =
  | "uploading"
  | "downloading"
  | "normalizing"
  | "encoding"
  | "storing"
  | "done"
  | "failed";

export type AdminSoundProcessing = {
  stage: AdminSoundProcessingStage;
  error?: string;
  detail?: string;
  attempt?: number;
  updatedAt: string;
};

/** Multipart upload started in the browser but never completed. */
export type AdminSoundPendingUpload = {
  uploadId: string;
  initiatedAt: string | null;
  uploadedBytes: number;
  partCount: number;
};

export type AdminSoundItem = {
  key: string;
  wavKey?: string;
  name: string;
  size: number | null;
  packPath?: string | null;
  folderCategory: AdminSoundCategory | null;
  category: AdminSoundCategory;
  subcategory: string;
  suggestedCategory: AdminSoundCategory | null;
  suggestedSubcategory: string | null;
  suggestedName: string | null;
  tags: string[];
  enabled: boolean;
  status: AdminSoundStatus;
  notes: string;
  originalKey?: string;
  trimStartSec: number;
  trimEndSec: number | null;
  fadeInSec: number;
  fadeOutSec: number;
  /** AAC (.m4a) last rewritten by trim or EQ — show dual waveform in admin. */
  streamingEditedAt?: string | null;
  /** Last EQ bands baked into the AAC (restore in admin EQ panel). */
  eqBands?: Array<{
    type: string;
    frequency: number;
    Q: number;
    gain: number;
    enabled?: boolean;
  }> | null;
  inCatalog: boolean;
  ready: boolean;
  hasRaw?: boolean;
  rawKey?: string | null;
  processing?: AdminSoundProcessing | null;
  pendingUpload?: AdminSoundPendingUpload | null;
  importedAt: string | null;
  updatedAt: string | null;
  coverImageKey?: string | null;
  coverImageUrl?: string | null;
  lastCoverPrompt?: string | null;
  adminFavourite?: boolean;
  customPackName?: string | null;
};

export type AdminSoundsList = {
  baseUrl?: string;
  categories: AdminSoundCategory[];
  counts: {
    total: number;
    inUse: number;
    pending: number;
    unused: number;
    categorised: number;
    loopVerified: number;
    inCatalog: number;
  };
  items: AdminSoundItem[];
};

export async function listAdminSounds(): Promise<AdminSoundsList> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/sounds`, { headers: medimadeApiAuthHeaders() });
  const data = (await res.json()) as AdminSoundsList & { error?: string; detail?: string };
  if (!res.ok) {
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
  return {
    baseUrl: data.baseUrl,
    categories: data.categories ?? ["music", "compositions", "ambience", "drums", "noise"],
    counts: {
      total: data.counts?.total ?? 0,
      inUse: data.counts?.inUse ?? 0,
      pending: data.counts?.pending ?? 0,
      unused: data.counts?.unused ?? 0,
      categorised: data.counts?.categorised ?? 0,
      loopVerified: data.counts?.loopVerified ?? 0,
      inCatalog: data.counts?.inCatalog ?? 0,
    },
    items: (data.items ?? []).map((it) => {
      const rawCat = String(it.category ?? "");
      const rawFolder = it.folderCategory ? String(it.folderCategory) : null;
      const rawSuggested = it.suggestedCategory ? String(it.suggestedCategory) : null;
      return {
        ...it,
        category: (rawCat === "nature" ? "ambience" : it.category) as AdminSoundCategory,
        folderCategory: (rawFolder === "nature" ? "ambience" : it.folderCategory) as
          | AdminSoundCategory
          | null,
        suggestedCategory: (rawSuggested === "nature" ? "ambience" : it.suggestedCategory) as
          | AdminSoundCategory
          | null,
        status: it.status ?? (it.enabled ? "in_use" : "unused"),
        suggestedName: it.suggestedName ?? null,
        importedAt: it.importedAt ?? it.updatedAt ?? null,
      };
    }),
  };
}

export type AdminCompositionTagType = {
  id: string;
  label: string;
  tags: string[];
  sort: number;
};

/** Fallback when the list API has not returned tag types yet. */
export const DEFAULT_COMPOSITION_TAG_TYPES: AdminCompositionTagType[] = [
  {
    id: "brainwave",
    label: "Brainwave",
    tags: ["alpha", "beta", "theta", "delta", "gamma", "binaural"],
    sort: 0,
  },
  {
    id: "instruments",
    label: "Instruments",
    tags: [
      "bowl",
      "chime",
      "gong",
      "pan flute",
      "synth pads",
      "bass",
      "arpeggios",
      "drone",
      "pulse",
      "white noise",
      "voice",
    ],
    sort: 1,
  },
  {
    id: "nature",
    label: "Nature",
    tags: ["birds", "water", "waves", "fire", "animals", "nature", "nature-led"],
    sort: 2,
  },
  {
    id: "mood",
    label: "Mood",
    tags: [
      "dreamy",
      "eerie",
      "majestic",
      "melodic",
      "simple",
      "distant",
      "retro",
      "world",
    ],
    sort: 3,
  },
];

/** Create · Sound cover band aspect (width ÷ height). Matches ~544×136 card. */
export const SOUND_CARD_COVER_ASPECT = 4;

/** Allowed composer credits for Music › Compositions. */
export const COMPOSITION_COMPOSERS = [
  "zenmix",
  "Consciously Originals",
] as const;
export type CompositionComposer = (typeof COMPOSITION_COMPOSERS)[number];
export const DEFAULT_COMPOSITION_COMPOSER: CompositionComposer = "zenmix";

export type AdminCompositionCoverItem = {
  key: string;
  name: string;
  category: "compositions";
  coverImageKey: string | null;
  coverImageUrl: string | null;
  coverImageThumbKey: string | null;
  coverImageThumbUrl: string | null;
  coverPhotoKey: string | null;
  coverPhotoUrl: string | null;
  coverPhotoThumbUrl: string | null;
  coverIllustrationKey: string | null;
  coverIllustrationUrl: string | null;
  coverIllustrationThumbUrl: string | null;
  coverVariant: "photo" | "illustration";
  /** CSS object-position Y % for the widescreen sound-card crop. */
  coverWideCropY: number;
  lastCoverPrompt: string | null;
  coverPromptHistory: string[];
  tags: string[];
  /** Beat frequency in Hz when the bed has a binaural component; null if unset. */
  binauralHz: number | null;
  adminFavourite: boolean;
  customPackName: string | null;
  composer: CompositionComposer;
  /** Raw → normalize pipeline (shown during replace). */
  processing?: AdminSoundProcessing | null;
  /** Integrated LUFS of raw before loudnorm. */
  loudnormSourceLufs: number | null;
  /** Nominal LUFS after last loudnorm pass. */
  loudnormOutputLufs: number | null;
  /** Target I used for last loudnorm pass. */
  loudnormTargetLufs: number | null;
  /** dB full −16 loudnorm would cut from the source. */
  loudnormReductionDb: number | null;
  /** 0 = full −16; 100 = restore toward source LUFS. */
  loudnormRestorePct: number;
  trimStartSec: number;
  trimEndSec: number | null;
  fadeInSec: number;
  fadeOutSec: number;
  /** Set only after AAC bake confirms; null means catalog EQ/trim are stale. */
  streamingEditedAt: string | null;
  eqBands: Array<{
    type: string;
    frequency: number;
    Q: number;
    gain: number;
    enabled?: boolean;
  }> | null;
  updatedAt: string | null;
};

function parseAdminCompositionCoverItem(
  raw: unknown,
): AdminCompositionCoverItem | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const key = typeof o.key === "string" ? o.key.trim() : "";
  const name = typeof o.name === "string" ? o.name.trim() : "";
  if (!key || !name) return null;
  return {
    key,
    name,
    category: "compositions",
    coverImageKey:
      typeof o.coverImageKey === "string" && o.coverImageKey.trim()
        ? o.coverImageKey.trim()
        : null,
    coverImageUrl:
      typeof o.coverImageUrl === "string" && o.coverImageUrl.trim()
        ? o.coverImageUrl.trim()
        : null,
    coverImageThumbKey:
      typeof o.coverImageThumbKey === "string" && o.coverImageThumbKey.trim()
        ? o.coverImageThumbKey.trim()
        : null,
    coverImageThumbUrl:
      typeof o.coverImageThumbUrl === "string" && o.coverImageThumbUrl.trim()
        ? o.coverImageThumbUrl.trim()
        : null,
    coverPhotoKey:
      typeof o.coverPhotoKey === "string" && o.coverPhotoKey.trim()
        ? o.coverPhotoKey.trim()
        : null,
    coverPhotoUrl:
      typeof o.coverPhotoUrl === "string" && o.coverPhotoUrl.trim()
        ? o.coverPhotoUrl.trim()
        : null,
    coverPhotoThumbUrl:
      typeof o.coverPhotoThumbUrl === "string" && o.coverPhotoThumbUrl.trim()
        ? o.coverPhotoThumbUrl.trim()
        : null,
    coverIllustrationKey:
      typeof o.coverIllustrationKey === "string" && o.coverIllustrationKey.trim()
        ? o.coverIllustrationKey.trim()
        : null,
    coverIllustrationUrl:
      typeof o.coverIllustrationUrl === "string" &&
      o.coverIllustrationUrl.trim()
        ? o.coverIllustrationUrl.trim()
        : null,
    coverIllustrationThumbUrl:
      typeof o.coverIllustrationThumbUrl === "string" &&
      o.coverIllustrationThumbUrl.trim()
        ? o.coverIllustrationThumbUrl.trim()
        : null,
    coverVariant: o.coverVariant === "illustration" ? "illustration" : "photo",
    coverWideCropY: (() => {
      if (o.coverWideCropY == null || o.coverWideCropY === "") return 50;
      const n =
        typeof o.coverWideCropY === "number"
          ? o.coverWideCropY
          : Number(String(o.coverWideCropY).trim());
      if (!Number.isFinite(n)) return 50;
      return Math.min(100, Math.max(0, Math.round(n)));
    })(),
    lastCoverPrompt:
      typeof o.lastCoverPrompt === "string" && o.lastCoverPrompt.trim()
        ? o.lastCoverPrompt.trim()
        : null,
    coverPromptHistory: Array.isArray(o.coverPromptHistory)
      ? o.coverPromptHistory
          .filter((p): p is string => typeof p === "string")
          .map((p) => p.trim())
          .filter(Boolean)
      : [],
    tags: Array.isArray(o.tags)
      ? o.tags
          .filter((t): t is string => typeof t === "string")
          .map((t) => t.trim().toLowerCase())
          .filter(Boolean)
      : [],
    binauralHz: (() => {
      if (o.binauralHz == null || o.binauralHz === "") return null;
      const n =
        typeof o.binauralHz === "number"
          ? o.binauralHz
          : Number(String(o.binauralHz).trim());
      if (!Number.isFinite(n) || n <= 0 || n > 1000) return null;
      return Math.round(n * 10) / 10;
    })(),
    adminFavourite: o.adminFavourite === true,
    customPackName:
      typeof o.customPackName === "string" && o.customPackName.trim()
        ? o.customPackName.trim().slice(0, 48)
        : null,
    composer: (() => {
      const raw = typeof o.composer === "string" ? o.composer.trim() : "";
      if ((COMPOSITION_COMPOSERS as readonly string[]).includes(raw)) {
        return raw as CompositionComposer;
      }
      return DEFAULT_COMPOSITION_COMPOSER;
    })(),
    processing: (() => {
      if (!o.processing || typeof o.processing !== "object") return null;
      const p = o.processing as Record<string, unknown>;
      const stage = p.stage;
      if (
        stage !== "uploading" &&
        stage !== "downloading" &&
        stage !== "normalizing" &&
        stage !== "encoding" &&
        stage !== "storing" &&
        stage !== "done" &&
        stage !== "failed"
      ) {
        return null;
      }
      return {
        stage,
        error: typeof p.error === "string" ? p.error : undefined,
        detail: typeof p.detail === "string" ? p.detail : undefined,
        updatedAt: typeof p.updatedAt === "string" ? p.updatedAt : "",
      };
    })(),
    loudnormSourceLufs: (() => {
      if (o.loudnormSourceLufs == null || o.loudnormSourceLufs === "") return null;
      const n =
        typeof o.loudnormSourceLufs === "number"
          ? o.loudnormSourceLufs
          : Number(String(o.loudnormSourceLufs).trim());
      return Number.isFinite(n) ? Math.round(n * 10) / 10 : null;
    })(),
    loudnormOutputLufs: (() => {
      if (o.loudnormOutputLufs == null || o.loudnormOutputLufs === "") return null;
      const n =
        typeof o.loudnormOutputLufs === "number"
          ? o.loudnormOutputLufs
          : Number(String(o.loudnormOutputLufs).trim());
      return Number.isFinite(n) ? Math.round(n * 10) / 10 : null;
    })(),
    loudnormTargetLufs: (() => {
      if (o.loudnormTargetLufs == null || o.loudnormTargetLufs === "") return null;
      const n =
        typeof o.loudnormTargetLufs === "number"
          ? o.loudnormTargetLufs
          : Number(String(o.loudnormTargetLufs).trim());
      return Number.isFinite(n) ? Math.round(n * 10) / 10 : null;
    })(),
    loudnormReductionDb: (() => {
      if (o.loudnormReductionDb == null || o.loudnormReductionDb === "") return null;
      const n =
        typeof o.loudnormReductionDb === "number"
          ? o.loudnormReductionDb
          : Number(String(o.loudnormReductionDb).trim());
      return Number.isFinite(n) && n >= 0 ? Math.round(n * 10) / 10 : null;
    })(),
    loudnormRestorePct: (() => {
      if (o.loudnormRestorePct == null || o.loudnormRestorePct === "") return 0;
      const n =
        typeof o.loudnormRestorePct === "number"
          ? o.loudnormRestorePct
          : Number(String(o.loudnormRestorePct).trim());
      if (!Number.isFinite(n)) return 0;
      return Math.min(100, Math.max(0, Math.round(n)));
    })(),
    trimStartSec: (() => {
      if (o.trimStartSec == null || o.trimStartSec === "") return 0;
      const n =
        typeof o.trimStartSec === "number"
          ? o.trimStartSec
          : Number(String(o.trimStartSec).trim());
      return Number.isFinite(n) && n > 0 ? n : 0;
    })(),
    trimEndSec: (() => {
      if (o.trimEndSec == null || o.trimEndSec === "") return null;
      const n =
        typeof o.trimEndSec === "number"
          ? o.trimEndSec
          : Number(String(o.trimEndSec).trim());
      return Number.isFinite(n) ? n : null;
    })(),
    fadeInSec: (() => {
      if (o.fadeInSec == null || o.fadeInSec === "") return 0;
      const n =
        typeof o.fadeInSec === "number"
          ? o.fadeInSec
          : Number(String(o.fadeInSec).trim());
      return Number.isFinite(n) && n > 0 ? n : 0;
    })(),
    fadeOutSec: (() => {
      if (o.fadeOutSec == null || o.fadeOutSec === "") return 0;
      const n =
        typeof o.fadeOutSec === "number"
          ? o.fadeOutSec
          : Number(String(o.fadeOutSec).trim());
      return Number.isFinite(n) && n > 0 ? n : 0;
    })(),
    streamingEditedAt:
      typeof o.streamingEditedAt === "string" && o.streamingEditedAt.trim()
        ? o.streamingEditedAt.trim()
        : null,
    eqBands: (() => {
      if (!Array.isArray(o.eqBands)) return null;
      const out: NonNullable<AdminCompositionCoverItem["eqBands"]> = [];
      for (const row of o.eqBands) {
        if (!row || typeof row !== "object") continue;
        const b = row as Record<string, unknown>;
        const type = typeof b.type === "string" ? b.type.trim() : "";
        const frequency = Number(b.frequency);
        const Q = Number(b.Q ?? b.q);
        const gain = Number(b.gain ?? 0);
        if (!type || !Number.isFinite(frequency) || !Number.isFinite(Q)) continue;
        if (!Number.isFinite(gain)) continue;
        out.push({
          type,
          frequency,
          Q,
          gain,
          enabled: b.enabled !== false,
        });
        if (out.length >= 12) break;
      }
      return out.length > 0 ? out : null;
    })(),
    updatedAt:
      typeof o.updatedAt === "string" && o.updatedAt.trim()
        ? o.updatedAt.trim()
        : null,
  };
}

function parseAdminCompositionTagType(
  raw: unknown,
): AdminCompositionTagType | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const id = typeof o.id === "string" ? o.id.trim() : "";
  const label = typeof o.label === "string" ? o.label.trim() : "";
  if (!id || !label) return null;
  const tags = Array.isArray(o.tags)
    ? o.tags
        .filter((t): t is string => typeof t === "string")
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean)
    : [];
  const sort =
    typeof o.sort === "number" && Number.isFinite(o.sort)
      ? Math.floor(o.sort)
      : 0;
  return { id, label, tags, sort };
}

export async function listAdminCompositionCovers(): Promise<{
  baseUrl?: string;
  items: AdminCompositionCoverItem[];
  tagTypes: AdminCompositionTagType[];
  packNames: string[];
}> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/composition-covers`, {
    headers: medimadeApiAuthHeaders(),
  });
  const data = (await res.json()) as {
    baseUrl?: string;
    items?: unknown[];
    tagTypes?: unknown[];
    packNames?: unknown[];
    error?: string;
    detail?: string;
  };
  if (!res.ok) {
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
  const items: AdminCompositionCoverItem[] = [];
  for (const raw of data.items ?? []) {
    const item = parseAdminCompositionCoverItem(raw);
    if (item) items.push(item);
  }
  const tagTypes: AdminCompositionTagType[] = [];
  for (const raw of data.tagTypes ?? []) {
    const t = parseAdminCompositionTagType(raw);
    if (t) tagTypes.push(t);
  }
  tagTypes.sort((a, b) => a.sort - b.sort || a.label.localeCompare(b.label));
  const packNames = Array.isArray(data.packNames)
    ? data.packNames
        .filter((n): n is string => typeof n === "string")
        .map((n) => n.trim().slice(0, 48))
        .filter(Boolean)
    : [];
  return { baseUrl: data.baseUrl, items, tagTypes, packNames };
}

async function postAdminCompositionCoverAction(
  body: Record<string, unknown>,
): Promise<AdminCompositionCoverItem> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/composition-covers`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify(body),
  });
  const data = (await res.json()) as {
    item?: unknown;
    error?: string;
    detail?: string;
  };
  if (!res.ok) {
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
  const item = parseAdminCompositionCoverItem(data.item);
  if (!item) throw new Error("Invalid composition cover response");
  invalidateBackgroundAudioClientCache();
  return item;
}

export async function generateAdminCompositionCover(params: {
  key: string;
  title?: string;
  model?: AdminImageModel;
  /**
   * Optional creative direction for first gen / fresh idea.
   * Ignored when `changeRequest` is set (refine path).
   */
  guidePrompt?: string;
  /** Refinement note for regen — uses prior prompts + LLM rewrite. */
  changeRequest?: string;
}): Promise<AdminCompositionCoverItem> {
  return postAdminCompositionCoverAction({
    action: "generate-cover",
    key: params.key,
    title: params.title ?? "",
    model: params.model ?? "nano-banana-pro",
    guidePrompt: params.guidePrompt ?? "",
    changeRequest: params.changeRequest ?? "",
  });
}

/** Redraw the existing photograph as a second cover. Does not switch the live cover. */
export async function generateAdminCompositionIllustration(
  key: string,
): Promise<AdminCompositionCoverItem> {
  return postAdminCompositionCoverAction({
    action: "generate-illustration",
    key,
  });
}

/** Point one composition, or every composition, at its photograph or illustration. */
export async function setAdminCompositionCoverVariant(params: {
  variant: "photo" | "illustration";
  key?: string;
}): Promise<{
  updated: number;
  skipped: number;
  items: AdminCompositionCoverItem[];
}> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/composition-covers`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({
      action: "set-cover-variant",
      variant: params.variant,
      ...(params.key ? { key: params.key } : {}),
    }),
  });
  const data = (await res.json()) as {
    updated?: number;
    skipped?: number;
    items?: unknown;
    item?: unknown;
    error?: string;
    detail?: string;
  };
  if (!res.ok) {
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
  const items: AdminCompositionCoverItem[] = [];
  if (Array.isArray(data.items)) {
    for (const raw of data.items) {
      const item = parseAdminCompositionCoverItem(raw);
      if (item) items.push(item);
    }
  }
  const single = parseAdminCompositionCoverItem(data.item);
  if (single && !items.some((row) => row.key === single.key)) items.push(single);
  invalidateBackgroundAudioClientCache();
  return {
    updated: typeof data.updated === "number" ? data.updated : items.length,
    skipped: typeof data.skipped === "number" ? data.skipped : 0,
    items,
  };
}

export async function clearAdminCompositionCover(
  key: string,
): Promise<AdminCompositionCoverItem> {
  return postAdminCompositionCoverAction({
    action: "clear-cover",
    key,
  });
}

/**
 * Measure raw LUFS only — catalog metadata, no audio overwrite.
 */
export async function measureAdminCompositionLoudnorm(
  key: string,
): Promise<AdminCompositionCoverItem> {
  return postAdminCompositionCoverAction({
    action: "measure-loudnorm",
    key,
  });
}

/**
 * Partial loudnorm restore for compositions.
 * 0 = full −16 LUFS; 100 = target source LUFS. Re-runs normalize from raw.
 */
export async function applyAdminCompositionLoudnormRestore(params: {
  key: string;
  restorePct: number;
}): Promise<AdminCompositionCoverItem> {
  return postAdminCompositionCoverAction({
    action: "apply-loudnorm-restore",
    key: params.key,
    restorePct: params.restorePct,
  });
}

export async function setAdminCompositionCoverTags(params: {
  key: string;
  tags: string[];
  title?: string;
}): Promise<AdminCompositionCoverItem> {
  return postAdminCompositionCoverAction({
    action: "set-tags",
    key: params.key,
    tags: params.tags,
    title: params.title ?? "",
  });
}

export async function updateAdminCompositionCoverMeta(params: {
  key: string;
  name: string;
  /** Pass null to clear; omit to leave unchanged on the server. */
  binauralHz?: number | null;
  customPackName?: string | null;
  composer?: CompositionComposer;
  adminFavourite?: boolean;
  /** CSS object-position Y % for Create · Sound 4:1 cover band. */
  coverWideCropY?: number;
}): Promise<AdminCompositionCoverItem> {
  return postAdminCompositionCoverAction({
    action: "update-meta",
    key: params.key,
    name: params.name,
    ...(params.binauralHz !== undefined
      ? { binauralHz: params.binauralHz }
      : {}),
    ...(params.customPackName !== undefined
      ? { customPackName: params.customPackName }
      : {}),
    ...(params.composer !== undefined ? { composer: params.composer } : {}),
    ...(params.adminFavourite !== undefined
      ? { adminFavourite: params.adminFavourite }
      : {}),
    ...(params.coverWideCropY !== undefined
      ? { coverWideCropY: params.coverWideCropY }
      : {}),
  });
}

export async function saveAdminCompositionTagTypes(
  tagTypes: AdminCompositionTagType[],
): Promise<AdminCompositionTagType[]> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/composition-covers`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({ action: "set-tag-types", tagTypes }),
  });
  const data = (await res.json()) as {
    tagTypes?: unknown[];
    error?: string;
    detail?: string;
  };
  if (!res.ok) {
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
  const out: AdminCompositionTagType[] = [];
  for (const raw of data.tagTypes ?? []) {
    const t = parseAdminCompositionTagType(raw);
    if (t) out.push(t);
  }
  out.sort((a, b) => a.sort - b.sort || a.label.localeCompare(b.label));
  return out;
}

export async function saveAdminCompositionPackNames(
  packNames: string[],
): Promise<string[]> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/composition-covers`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({ action: "set-pack-names", packNames }),
  });
  const data = (await res.json()) as {
    packNames?: unknown[];
    error?: string;
    detail?: string;
  };
  if (!res.ok) {
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
  return Array.isArray(data.packNames)
    ? data.packNames
        .filter((n): n is string => typeof n === "string")
        .map((n) => n.trim().slice(0, 48))
        .filter(Boolean)
    : [];
}

/** Rename a pack label and rewrite assignments on every composition using it. */
export async function renameAdminCompositionPackName(
  from: string,
  to: string,
): Promise<{ packNames: string[]; updatedCount: number }> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/composition-covers`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({ action: "rename-pack-name", from, to }),
  });
  const data = (await res.json()) as {
    packNames?: unknown[];
    updatedCount?: number;
    error?: string;
    detail?: string;
  };
  if (!res.ok) {
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
  const packNames = Array.isArray(data.packNames)
    ? data.packNames
        .filter((n): n is string => typeof n === "string")
        .map((n) => n.trim().slice(0, 48))
        .filter(Boolean)
    : [];
  return {
    packNames,
    updatedCount:
      typeof data.updatedCount === "number" && Number.isFinite(data.updatedCount)
        ? data.updatedCount
        : 0,
  };
}

/** Resize existing full covers → thumbs. Does not call AI image gen. */
export async function ensureAdminCompositionCoverThumbs(params?: {
  keys?: string[];
}): Promise<{
  ok: number;
  fail: number;
  processed: number;
  errors: { key: string; error: string }[];
  items: AdminCompositionCoverItem[];
}> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/composition-covers`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({
      action: "ensure-thumbs",
      ...(params?.keys?.length ? { keys: params.keys } : {}),
    }),
  });
  const data = (await res.json()) as {
    ok?: number;
    fail?: number;
    processed?: number;
    errors?: { key?: string; error?: string }[];
    items?: unknown[];
    error?: string;
    detail?: string;
  };
  if (!res.ok) {
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
  const items: AdminCompositionCoverItem[] = [];
  for (const raw of data.items ?? []) {
    const item = parseAdminCompositionCoverItem(raw);
    if (item) items.push(item);
  }
  return {
    ok: typeof data.ok === "number" ? data.ok : 0,
    fail: typeof data.fail === "number" ? data.fail : 0,
    processed: typeof data.processed === "number" ? data.processed : 0,
    errors: (data.errors ?? [])
      .map((e) => ({
        key: typeof e.key === "string" ? e.key : "",
        error: typeof e.error === "string" ? e.error : "failed",
      }))
      .filter((e) => e.key),
    items,
  };
}

export type AdminAiProviderId =
  | "anthropic"
  | "fish"
  | "openai"
  | "google"
  | "speechify";

export type AdminAiProviderCard = {
  id: AdminAiProviderId;
  label: string;
  uses: string;
  rateLines: string[];
  creditSource: "live" | "manual" | "none";
  creditNote: string;
  remainingUsd: number | null;
  remainingSource: "live" | "manual" | "unknown";
  manualNote: string;
  manualUpdatedAt: string | null;
  trackedSpendUsd: number;
  trackedDetail: string;
  fishLiveError: string | null;
};

export type AdminAiClaudeEvent = {
  createdAt: string;
  feature: string;
  model: string | null;
  source: "admin" | "user" | "system" | null;
  reason: string | null;
  userId: string | null;
  inputTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  cacheCreationTokens: number;
  cacheReadTokens: number;
  usd: number;
};

export type AdminAiCostsSnapshot = {
  generatedAt: string;
  providers: AdminAiProviderCard[];
  trackedTotalUsd: number;
  notes: string[];
  claudeEventsDay?: string;
  claudeEventsDayUsd?: number;
  claudeEvents?: AdminAiClaudeEvent[];
};

export async function getAdminAiCosts(opts?: {
  day?: string;
  limit?: number;
}): Promise<AdminAiCostsSnapshot> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const q = new URLSearchParams();
  if (opts?.day) q.set("day", opts.day);
  if (opts?.limit) q.set("limit", String(opts.limit));
  const qs = q.toString();
  const res = await medimadeFetch(
    `${base}/admin/ai-costs${qs ? `?${qs}` : ""}`,
    {
      headers: medimadeApiAuthHeaders(),
    },
  );
  const data = (await res.json()) as Partial<AdminAiCostsSnapshot> & {
    error?: string;
    detail?: string;
  };
  if (!res.ok) {
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
  return {
    generatedAt:
      typeof data.generatedAt === "string"
        ? data.generatedAt
        : new Date().toISOString(),
    providers: Array.isArray(data.providers)
      ? (data.providers as AdminAiProviderCard[])
      : [],
    trackedTotalUsd:
      typeof data.trackedTotalUsd === "number" ? data.trackedTotalUsd : 0,
    notes: Array.isArray(data.notes)
      ? data.notes.filter((n): n is string => typeof n === "string")
      : [],
    claudeEventsDay:
      typeof data.claudeEventsDay === "string" ? data.claudeEventsDay : undefined,
    claudeEventsDayUsd:
      typeof data.claudeEventsDayUsd === "number"
        ? data.claudeEventsDayUsd
        : undefined,
    claudeEvents: Array.isArray(data.claudeEvents)
      ? (data.claudeEvents as AdminAiClaudeEvent[])
      : [],
  };
}

export async function setAdminAiCreditBalance(params: {
  provider: AdminAiProviderId;
  remainingUsd: number | null;
  note?: string;
}): Promise<void> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/ai-costs`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({
      action: "set-credits",
      provider: params.provider,
      remainingUsd: params.remainingUsd,
      note: params.note ?? "",
    }),
  });
  const data = (await res.json()) as { error?: string; detail?: string };
  if (!res.ok) {
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
}

export type AdminGuestAccountRow = {
  email: string;
  userId: string;
  displayName: string;
  guestIndex: number;
  guestLabel: string;
  lastResetAt: string | null;
  aiSpendLimitUsd: number;
  aiSpendSinceResetUsd: number;
};

export type AdminAlwaysNewAccountRow = {
  email: string;
  userId: string;
  displayName: string;
  guestLabel: string;
  lastWipeAt: string | null;
  aiSpendLimitUsd: number;
  aiSpendSinceResetUsd: number;
  activeSession: boolean;
};

export type AdminGuestRegenerateEstimate = {
  estimatedInputTokens: number;
  estimatedOutputTokens: number;
  estimatedUsd: number;
  model: string;
};

export type AdminUserDetail = {
  email: string;
  userId: string | null;
  displayName: string | null;
  role: string;
  plan: string;
  planTier: "free" | "paid";
  createdAt: string | null;
  isGuestAccount: boolean;
  isAlwaysNewAccount: boolean;
  allowance: VisionPictureAllowance | null;
};

export async function adminUsersGet(email: string): Promise<AdminUserDetail> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const qs = `email=${encodeURIComponent(email.trim().toLowerCase())}`;
  const res = await medimadeFetch(`${base}/admin/users?${qs}`, {
    headers: medimadeApiAuthHeaders(),
  });
  const data = (await res.json()) as {
    user?: AdminUserDetail;
    error?: string;
  };
  if (!res.ok) throw new Error(data.error ?? res.statusText);
  if (!data.user) throw new Error("User missing from response");
  return data.user;
}

export async function adminUsersSetPlan(
  email: string,
  plan: "free" | "paid",
): Promise<AdminUserDetail> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/users`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({
      action: "set-plan",
      email: email.trim().toLowerCase(),
      plan,
    }),
  });
  const data = (await res.json()) as {
    user?: AdminUserDetail;
    error?: string;
  };
  if (!res.ok) throw new Error(data.error ?? res.statusText);
  if (!data.user) throw new Error("User missing from response");
  return data.user;
}

export async function adminGuestAccountsList(): Promise<{
  guests: AdminGuestAccountRow[];
  alwaysNew: AdminAlwaysNewAccountRow | null;
  regenerateEstimate: AdminGuestRegenerateEstimate | null;
}> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/guest-accounts`, {
    headers: medimadeApiAuthHeaders(),
  });
  const data = (await res.json()) as {
    guests?: AdminGuestAccountRow[];
    alwaysNew?: AdminAlwaysNewAccountRow | null;
    regenerateEstimate?: AdminGuestRegenerateEstimate;
    error?: string;
  };
  if (!res.ok) throw new Error(data.error ?? res.statusText);
  return {
    guests: Array.isArray(data.guests) ? data.guests : [],
    alwaysNew: data.alwaysNew ?? null,
    regenerateEstimate: data.regenerateEstimate ?? null,
  };
}

export type HealCheckFlagKind =
  | "prescribed"
  | "on_paper"
  | "events_not_feelings"
  | "foreign_framing"
  | "quoted_direction"
  | "multi_question"
  | "repeated_question";

export type HealCheckFlag = {
  kind: HealCheckFlagKind;
  line: string;
  note: string;
};

export type HealCheckScore = {
  pass: boolean;
  flags: HealCheckFlag[];
  summary: string;
};

export type HealCheckMessage = {
  role: "user" | "assistant";
  text: string;
};

export type HealCheckRun = {
  id: string;
  at: string;
  label: string;
  source: string;
  personaId?: string | null;
  fixtureId?: string | null;
  guestLabel?: string | null;
  messages: HealCheckMessage[];
  pass: boolean;
  summary: string;
  flags: HealCheckFlag[];
  prepromptVersions?: Record<string, number>;
};

export type HealCheckPersona = {
  id: string;
  label: string;
  setupKind: string;
  turnCount: number;
};

export type HealCheckFixture = {
  id: string;
  label: string;
  expectedPass: boolean;
  messageCount: number;
};

export async function adminHealCheckList(): Promise<{
  personas: HealCheckPersona[];
  fixtures: HealCheckFixture[];
  runs: HealCheckRun[];
}> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/heal-check`, {
    headers: medimadeApiAuthHeaders(),
  });
  const data = (await res.json()) as {
    personas?: HealCheckPersona[];
    fixtures?: HealCheckFixture[];
    runs?: HealCheckRun[];
    error?: string;
  };
  if (!res.ok) throw new Error(data.error ?? res.statusText);
  return {
    personas: Array.isArray(data.personas) ? data.personas : [],
    fixtures: Array.isArray(data.fixtures) ? data.fixtures : [],
    runs: Array.isArray(data.runs) ? data.runs : [],
  };
}

export async function adminHealCheckScore(body: {
  messages?: HealCheckMessage[];
  fixtureId?: string;
  label?: string;
  guestLabel?: string;
}): Promise<{ run: HealCheckRun; score: HealCheckScore }> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/heal-check/score`, {
    method: "POST",
    headers: {
      ...medimadeApiAuthHeaders(),
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const data = (await res.json()) as {
    run?: HealCheckRun;
    score?: HealCheckScore;
    error?: string;
  };
  if (!res.ok) throw new Error(data.error ?? res.statusText);
  if (!data.run || !data.score) throw new Error("Heal check score returned empty");
  return { run: data.run, score: data.score };
}

export async function adminHealCheckRun(body: {
  personaId: string;
  guestLabel?: string;
}): Promise<{ run: HealCheckRun; score: HealCheckScore }> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/heal-check/run`, {
    method: "POST",
    headers: {
      ...medimadeApiAuthHeaders(),
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const data = (await res.json()) as {
    run?: HealCheckRun;
    score?: HealCheckScore;
    error?: string;
  };
  if (!res.ok) throw new Error(data.error ?? res.statusText);
  if (!data.run || !data.score) throw new Error("Heal check run returned empty");
  return { run: data.run, score: data.score };
}

export async function adminAlwaysNewWipe(): Promise<AdminAlwaysNewAccountRow | null> {
  const data = await adminGuestAccountsPost({ action: "wipe-always-new" });
  const row = data.alwaysNew;
  return row && typeof row === "object"
    ? (row as AdminAlwaysNewAccountRow)
    : null;
}

export async function adminAlwaysNewEnsure(): Promise<AdminAlwaysNewAccountRow | null> {
  const data = await adminGuestAccountsPost({ action: "ensure-always-new" });
  const row = data.alwaysNew;
  return row && typeof row === "object"
    ? (row as AdminAlwaysNewAccountRow)
    : null;
}

async function adminGuestAccountsPost(
  body: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/guest-accounts`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify(body),
  });
  const data = (await res.json()) as Record<string, unknown> & {
    error?: string;
  };
  if (!res.ok) throw new Error(data.error ?? res.statusText);
  return data;
}

export async function adminGuestAccountsCreate(): Promise<void> {
  await adminGuestAccountsPost({ action: "create" });
}

export async function adminGuestAccountsReset(email: string): Promise<void> {
  await adminGuestAccountsPost({ action: "reset", email });
  // Heal/Focus are device-local — forget apply marker so Sign in as / next open
  // hydrates the fresh guestDeviceSeed (Reset alone used to leave stale Heal).
  const { clearGuestDeviceSeedApplied } = await import(
    "@/lib/guest-device-seed-hydrate"
  );
  clearGuestDeviceSeedApplied(email);
}

export async function adminGuestAccountsDelete(email: string): Promise<void> {
  await adminGuestAccountsPost({ action: "delete", email });
}

export async function adminGuestAccountsRegenerate(): Promise<{
  journalEntries: number;
  lifeAreas: number;
  fixture?: unknown;
}> {
  const data = await adminGuestAccountsPost({
    action: "regenerate",
    confirm: true,
  });
  return {
    journalEntries:
      typeof data.journalEntries === "number" ? data.journalEntries : 0,
    lifeAreas: typeof data.lifeAreas === "number" ? data.lifeAreas : 0,
    fixture: data.fixture,
  };
}

export async function adminGuestAccountsRotatePassword(): Promise<{
  password: string;
  appliedTo: string[];
}> {
  const data = await adminGuestAccountsPost({ action: "rotate-password" });
  return {
    password: typeof data.password === "string" ? data.password : "",
    appliedTo: Array.isArray(data.appliedTo)
      ? data.appliedTo.filter((e): e is string => typeof e === "string")
      : [],
  };
}

export async function adminGuestAccountsSignInAs(email: string): Promise<void> {
  const data = await adminGuestAccountsPost({ action: "sign-in-as", email });
  const token = typeof data.token === "string" ? data.token : "";
  const refreshToken =
    typeof data.refreshToken === "string" ? data.refreshToken : null;
  const userId = typeof data.userId === "string" ? data.userId : "";
  const displayName =
    typeof data.displayName === "string" ? data.displayName : "Sam";
  const sessionEmail =
    typeof data.email === "string" ? data.email : email;
  if (!token || !userId) throw new Error("Sign-in-as did not return a session");
  // Always re-pull device seed after Sign in as (Reset / fixture updates).
  const { clearGuestDeviceSeedApplied } = await import(
    "@/lib/guest-device-seed-hydrate"
  );
  clearGuestDeviceSeedApplied(sessionEmail);
  setMedimadeSession(token, sessionEmail, displayName, refreshToken);
}

export async function fetchGuestDeviceSeed(): Promise<{
  heal: unknown;
  focusSessions: unknown[];
  seededAt: string;
  fixtureContentVersion?: string;
  expectedThemes?: Record<string, string[]>;
  testHooks?: string[];
  supportCountry?: string | null;
  supportNation?: string | null;
  /** Server date-shift fingerprint (consciously-guest-recent-dates-v3). */
  guestDateShift?: { signature: string };
} | null> {
  const base = getMedimadeApiBase();
  if (!base) return null;
  const res = await medimadeFetch(`${base}/guest/device-seed`, {
    headers: medimadeApiAuthHeaders(),
  });
  if (res.status === 404) return null;
  const data = (await res.json()) as {
    seed?: {
      heal?: unknown;
      focusSessions?: unknown[];
      seededAt?: string;
      fixtureContentVersion?: string;
      expectedThemes?: Record<string, string[]>;
      testHooks?: string[];
      supportCountry?: string | null;
      supportNation?: string | null;
      guestDateShift?: { signature?: string };
    };
    error?: string;
  };
  if (!res.ok) throw new Error(data.error ?? res.statusText);
  if (!data.seed?.heal) return null;
  return {
    heal: data.seed.heal,
    focusSessions: Array.isArray(data.seed.focusSessions)
      ? data.seed.focusSessions
      : [],
    seededAt:
      typeof data.seed.seededAt === "string"
        ? data.seed.seededAt
        : new Date().toISOString(),
    fixtureContentVersion:
      typeof data.seed.fixtureContentVersion === "string"
        ? data.seed.fixtureContentVersion
        : undefined,
    expectedThemes: data.seed.expectedThemes,
    testHooks: data.seed.testHooks,
    supportCountry:
      typeof data.seed.supportCountry === "string"
        ? data.seed.supportCountry
        : null,
    supportNation:
      typeof data.seed.supportNation === "string"
        ? data.seed.supportNation
        : null,
    ...(typeof data.seed.guestDateShift?.signature === "string"
      ? { guestDateShift: { signature: data.seed.guestDateShift.signature } }
      : {}),
  };
}

export async function patchAdminSound(body: {
  key: string;
  enabled?: boolean;
  status?: AdminSoundStatus;
  category?: AdminSoundCategory;
  subcategory?: string;
  tags?: string[];
  name?: string;
  notes?: string;
  adminFavourite?: boolean;
}): Promise<{ key: string }> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/sounds`, {
    method: "PATCH",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify(body),
  });
  const data = (await res.json()) as { key?: string; error?: string; detail?: string };
  if (!res.ok) {
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
  invalidateBackgroundAudioClientCache();
  return { key: data.key ?? body.key };
}

export async function createAdminSoundUploads(params: {
  files: Array<{ relativePath: string; contentType: string; size: number }>;
  /** Pins the imported files to a category instead of letting the classifier pick. */
  category?: AdminSoundCategory;
  subcategory?: string;
  /**
   * Replace audio for an existing compositions catalog key (keeps name/tags/cover).
   * Requires exactly one file.
   */
  replaceKey?: string;
  signal?: AbortSignal;
}): Promise<{
  uploads: AdminSoundUpload[];
  skippedCount: number;
  skipped: string[];
  /** Already in S3 but unprocessed: normalization was re-triggered, no re-upload. */
  reprocessedCount: number;
  reprocessed: string[];
  replaced?: boolean;
}> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/sounds`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({
      files: params.files,
      ...(params.category ? { category: params.category } : {}),
      ...(params.category && params.subcategory
        ? { subcategory: params.subcategory }
        : {}),
      ...(params.replaceKey ? { replaceKey: params.replaceKey } : {}),
    }),
    signal: params.signal,
  });
  const data = (await res.json()) as {
    uploads?: AdminSoundUpload[];
    skippedCount?: number;
    skipped?: string[];
    reprocessedCount?: number;
    reprocessed?: string[];
    replaced?: boolean;
    error?: string;
    detail?: string;
  };
  if (!res.ok) {
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
  return {
    uploads: data.uploads ?? [],
    skippedCount: data.skippedCount ?? data.skipped?.length ?? 0,
    skipped: data.skipped ?? [],
    reprocessedCount: data.reprocessedCount ?? data.reprocessed?.length ?? 0,
    reprocessed: data.reprocessed ?? [],
    replaced: data.replaced === true,
  };
}

export type AdminSoundUpload = {
  filename: string;
  relativePath: string;
  url?: string;
  multipart?: { uploadId: string; partSize: number; urls: string[] };
  rawKey: string;
  key: string;
  wavKey: string;
  contentType: string;
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** XHR rather than fetch: it is the only way to read upload progress. */
function putS3Once(
  url: string,
  body: Blob,
  signal?: AbortSignal,
  onProgress?: (loaded: number) => void,
): Promise<{ status: number; etag: string | null; detail: string }> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const xhr = new XMLHttpRequest();
    const onAbort = () => xhr.abort();
    const cleanup = () => signal?.removeEventListener("abort", onAbort);
    signal?.addEventListener("abort", onAbort, { once: true });
    xhr.open("PUT", url, true);
    xhr.upload.onprogress = (e) => onProgress?.(e.loaded);
    xhr.onload = () => {
      cleanup();
      onProgress?.(body.size);
      resolve({
        status: xhr.status,
        etag: xhr.getResponseHeader("ETag"),
        detail: typeof xhr.responseText === "string" ? xhr.responseText : "",
      });
    };
    xhr.onerror = () => {
      cleanup();
      reject(new Error("network error"));
    };
    xhr.onabort = () => {
      cleanup();
      reject(new DOMException("Aborted", "AbortError"));
    };
    xhr.ontimeout = () => {
      cleanup();
      reject(new Error("timed out"));
    };
    xhr.send(body);
  });
}

async function putS3WithRetry(
  url: string,
  body: Blob,
  signal?: AbortSignal,
  onProgress?: (loaded: number) => void,
): Promise<{ etag: string | null }> {
  let lastStatus = 0;
  let lastDetail = "";
  for (let attempt = 0; attempt < 4; attempt++) {
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    try {
      const res = await putS3Once(url, body, signal, onProgress);
      if (res.status >= 200 && res.status < 300) return { etag: res.etag };
      lastStatus = res.status;
      lastDetail = res.detail;
      const retryable = res.status === 403 || res.status === 408 || res.status === 429 || res.status >= 500;
      if (!retryable) break;
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") throw e;
      lastStatus = 0;
      lastDetail = e instanceof Error ? e.message : "network error";
    }
    onProgress?.(0);
    await sleep(500 * 2 ** attempt);
  }
  throw new Error(
    lastStatus
      ? `${lastStatus}${lastDetail ? `: ${lastDetail.slice(0, 120)}` : ""}`
      : lastDetail || "upload failed",
  );
}

async function completeAdminSoundMultipart(body: {
  rawKey: string;
  uploadId: string;
  parts: Array<{ partNumber: number; etag: string }>;
}): Promise<void> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/sounds`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({ completeMultipart: body }),
  });
  const data = (await res.json()) as { error?: string; detail?: string };
  if (!res.ok) throw new Error(data.detail ?? data.error ?? res.statusText);
}

async function abortAdminSoundMultipart(rawKey: string, uploadId: string): Promise<void> {
  const base = getMedimadeApiBase();
  if (!base) return;
  await medimadeFetch(`${base}/admin/sounds`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({ abortMultipart: { rawKey, uploadId } }),
  }).catch(() => undefined);
}

/** Re-runs normalization from the raw upload already in S3, without re-uploading. */
export async function reprocessAdminSound(key: string): Promise<void> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/sounds`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({ reprocess: { key } }),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string; detail?: string };
  if (!res.ok) throw new Error(data.detail ?? data.error ?? res.statusText);
}

/** Presigned GET for the best available original (raw → archived → WAV → public). */
export async function downloadAdminSoundOriginal(
  key: string,
): Promise<{ url: string; key: string; filename: string }> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/sounds`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({ downloadOriginal: { key } }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    url?: string;
    key?: string;
    filename?: string;
    error?: string;
    detail?: string;
  };
  if (!res.ok) throw new Error(data.detail ?? data.error ?? res.statusText);
  const url = typeof data.url === "string" ? data.url.trim() : "";
  if (!url) throw new Error("No download URL returned");
  return {
    url,
    key: typeof data.key === "string" ? data.key : key,
    filename:
      typeof data.filename === "string" && data.filename.trim()
        ? data.filename.trim()
        : "sound",
  };
}

export async function analyseAdminSoundTitles(keys: string[]): Promise<number> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  let updated = 0;
  for (let i = 0; i < keys.length; i += 40) {
    const slice = keys.slice(i, i + 40);
    const res = await medimadeFetch(`${base}/admin/sounds`, {
      method: "POST",
      headers: medimadeJsonHeaders(),
      body: JSON.stringify({ analyseTitles: { keys: slice } }),
    });
    const data = (await res.json()) as { updated?: number; error?: string; detail?: string };
    if (!res.ok) throw new Error(data.detail ?? data.error ?? res.statusText);
    updated += data.updated ?? 0;
  }
  return updated;
}

export async function suggestAdminSoundCategories(paths: string[]): Promise<number> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  let updated = 0;
  for (let i = 0; i < paths.length; i += 40) {
    const slice = paths.slice(i, i + 40);
    const res = await medimadeFetch(`${base}/admin/sounds`, {
      method: "POST",
      headers: medimadeJsonHeaders(),
      body: JSON.stringify({ suggest: { paths: slice } }),
    });
    const data = (await res.json()) as { updated?: number; error?: string; detail?: string };
    if (!res.ok) throw new Error(data.detail ?? data.error ?? res.statusText);
    updated += data.updated ?? 0;
  }
  return updated;
}

export async function uploadAdminSoundToS3(
  u: AdminSoundUpload,
  file: File,
  signal?: AbortSignal,
  /** Bytes of this file sent so far, for progress display. */
  onProgress?: (loaded: number) => void,
): Promise<void> {
  if (u.multipart?.urls?.length) {
    const etags: Array<{ partNumber: number; etag: string }> = [];
    try {
      const partSize = u.multipart.partSize;
      for (let i = 0; i < u.multipart.urls.length; i++) {
        const url = u.multipart.urls[i];
        if (!url) throw new Error("missing part URL");
        const blob = file.slice(i * partSize, Math.min((i + 1) * partSize, file.size));
        const done = i * partSize;
        const res = await putS3WithRetry(url, blob, signal, (loaded) => onProgress?.(done + loaded));
        const etag = res.etag;
        if (!etag) throw new Error("S3 part missing ETag");
        etags.push({ partNumber: i + 1, etag });
      }
      await completeAdminSoundMultipart({
        rawKey: u.rawKey,
        uploadId: u.multipart.uploadId,
        parts: etags,
      });
    } catch (e) {
      await abortAdminSoundMultipart(u.rawKey, u.multipart.uploadId);
      throw e;
    }
    return;
  }
  if (!u.url) throw new Error("missing upload url");
  await putS3WithRetry(u.url, file, signal, onProgress);
}

function isLikelyGatewayTimeout(res: Response, errText: string): boolean {
  if (res.status === 503 || res.status === 504 || res.status === 502) return true;
  return /timeout|timed out|gateway|service unavailable/i.test(errText);
}

/** Poll catalog until async streaming AAC bake finishes (or fails). */
async function pollAdminSoundStreamingBake(params: {
  key: string;
  bakeStartedAt: string;
  timeoutMs?: number;
}): Promise<AdminSoundItem> {
  const deadline = Date.now() + (params.timeoutMs ?? 12 * 60 * 1000);
  const started = params.bakeStartedAt;
  while (Date.now() < deadline) {
    await sleep(2000);
    const list = await listAdminSounds();
    const item = list.items.find((i) => i.key === params.key);
    if (!item) continue;
    const proc = item.processing;
    if (
      proc?.stage === "failed" &&
      typeof proc.detail === "string" &&
      proc.detail.startsWith("streaming-aac")
    ) {
      throw new Error(proc.error || "Streaming AAC bake failed");
    }
    const edited = item.streamingEditedAt;
    if (
      edited &&
      edited >= started &&
      (proc?.stage === "done" ||
        (proc?.stage !== "encoding" && proc?.stage !== "storing"))
    ) {
      return item;
    }
  }
  throw new Error("Streaming AAC bake is still running — check again in a moment.");
}

export async function trimAdminSound(body: {
  key: string;
  startSec: number;
  endSec: number | null;
  fadeInSec?: number;
  fadeOutSec?: number;
}): Promise<{
  originalKey: string | null;
  streamingEditedAt: string | null;
  startSec: number;
  endSec: number | null;
  fadeInSec: number;
  fadeOutSec: number;
}> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/sounds/trim`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify(body),
  });
  let data: {
    error?: string;
    detail?: string;
    originalKey?: string | null;
    streamingEditedAt?: string;
    startSec?: number;
    endSec?: number | null;
    fadeInSec?: number;
    fadeOutSec?: number;
    baked?: boolean;
    accepted?: boolean;
    async?: boolean;
    bakeStartedAt?: string;
    key?: string;
  } = {};
  try {
    data = (await res.json()) as typeof data;
  } catch {
    data = {};
  }
  const errText = data.detail ?? data.error ?? res.statusText;
  if (!res.ok && res.status !== 202) {
    if (isLikelyGatewayTimeout(res, errText)) {
      throw new Error(
        "Timed out before AAC bake could start — trim was not applied. Try again.",
      );
    }
    throw new Error(errText || "Trim failed");
  }

  if (data.accepted === true || data.async === true || res.status === 202) {
    const bakeStartedAt =
      typeof data.bakeStartedAt === "string" && data.bakeStartedAt
        ? data.bakeStartedAt
        : new Date().toISOString();
    const item = await pollAdminSoundStreamingBake({
      key: typeof data.key === "string" ? data.key : body.key,
      bakeStartedAt,
    });
    invalidateBackgroundAudioClientCache();
    return {
      originalKey:
        typeof data.originalKey === "string" && data.originalKey.trim()
          ? data.originalKey.trim()
          : item.originalKey ?? null,
      streamingEditedAt: item.streamingEditedAt ?? null,
      startSec: item.trimStartSec,
      endSec: item.trimEndSec,
      fadeInSec: item.fadeInSec,
      fadeOutSec: item.fadeOutSec,
    };
  }

  if (data.baked !== true) {
    throw new Error("Trim did not confirm AAC bake — try again.");
  }
  invalidateBackgroundAudioClientCache();
  return {
    originalKey:
      typeof data.originalKey === "string" && data.originalKey.trim()
        ? data.originalKey.trim()
        : null,
    streamingEditedAt:
      typeof data.streamingEditedAt === "string" ? data.streamingEditedAt : null,
    startSec:
      typeof data.startSec === "number" && Number.isFinite(data.startSec)
        ? data.startSec
        : body.startSec,
    endSec:
      data.endSec === null || data.endSec === undefined
        ? body.endSec
        : Number(data.endSec),
    fadeInSec:
      typeof data.fadeInSec === "number" && Number.isFinite(data.fadeInSec)
        ? data.fadeInSec
        : body.fadeInSec ?? 0,
    fadeOutSec:
      typeof data.fadeOutSec === "number" && Number.isFinite(data.fadeOutSec)
        ? data.fadeOutSec
        : body.fadeOutSec ?? 0,
  };
}

/** Clear baked trim + fades and regenerate AAC (keeps EQ if any). */
export async function clearAdminSoundTrim(key: string): Promise<{
  streamingEditedAt: string | null;
  startSec: number;
  endSec: number | null;
  fadeInSec: number;
  fadeOutSec: number;
  originalKey: string | null;
}> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  // Always send zeroed trim fields so older lambdas (pre-`clear`) still accept
  // the request instead of rejecting with "startSec must be a non-negative number".
  const res = await medimadeFetch(`${base}/admin/sounds/trim`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({
      key,
      clear: true,
      startSec: 0,
      endSec: null,
      fadeInSec: 0,
      fadeOutSec: 0,
    }),
  });
  let data: {
    error?: string;
    detail?: string;
    originalKey?: string | null;
    streamingEditedAt?: string;
    baked?: boolean;
    accepted?: boolean;
    async?: boolean;
    bakeStartedAt?: string;
    key?: string;
  } = {};
  try {
    data = (await res.json()) as typeof data;
  } catch {
    data = {};
  }
  const errText = data.detail ?? data.error ?? res.statusText;
  if (!res.ok && res.status !== 202) {
    if (isLikelyGatewayTimeout(res, errText)) {
      throw new Error(
        "Timed out before AAC bake could start — trim was not cleared. Try again.",
      );
    }
    throw new Error(errText || "Clear trim failed");
  }
  if (data.accepted === true || data.async === true || res.status === 202) {
    const item = await pollAdminSoundStreamingBake({
      key: typeof data.key === "string" ? data.key : key,
      bakeStartedAt:
        typeof data.bakeStartedAt === "string" && data.bakeStartedAt
          ? data.bakeStartedAt
          : new Date().toISOString(),
    });
    invalidateBackgroundAudioClientCache();
    return {
      originalKey:
        typeof data.originalKey === "string" && data.originalKey.trim()
          ? data.originalKey.trim()
          : item.originalKey ?? null,
      streamingEditedAt: item.streamingEditedAt ?? null,
      startSec: 0,
      endSec: null,
      fadeInSec: 0,
      fadeOutSec: 0,
    };
  }
  if (data.baked !== true) {
    throw new Error("Trim clear did not confirm AAC bake — try again.");
  }
  invalidateBackgroundAudioClientCache();
  return {
    originalKey:
      typeof data.originalKey === "string" && data.originalKey.trim()
        ? data.originalKey.trim()
        : null,
    streamingEditedAt:
      typeof data.streamingEditedAt === "string" ? data.streamingEditedAt : null,
    startSec: 0,
    endSec: null,
    fadeInSec: 0,
    fadeOutSec: 0,
  };
}

export async function applyAdminSoundEq(body: {
  key: string;
  bands: Array<{
    type: string;
    frequency: number;
    Q: number;
    gain: number;
    enabled?: boolean;
  }>;
}): Promise<{
  streamingEditedAt: string | null;
  bands: NonNullable<AdminSoundItem["eqBands"]>;
}> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/sounds/eq`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify(body),
  });
  let data: {
    error?: string;
    detail?: string;
    streamingEditedAt?: string;
    bands?: AdminSoundItem["eqBands"];
    baked?: boolean;
    accepted?: boolean;
    async?: boolean;
    bakeStartedAt?: string;
    key?: string;
  } = {};
  try {
    data = (await res.json()) as typeof data;
  } catch {
    data = {};
  }
  const errText = data.detail ?? data.error ?? res.statusText;
  if (!res.ok && res.status !== 202) {
    if (isLikelyGatewayTimeout(res, errText)) {
      throw new Error(
        "Timed out before AAC bake could start — EQ was not applied. Try again.",
      );
    }
    throw new Error(errText || "EQ apply failed");
  }
  if (data.accepted === true || data.async === true || res.status === 202) {
    const item = await pollAdminSoundStreamingBake({
      key: typeof data.key === "string" ? data.key : body.key,
      bakeStartedAt:
        typeof data.bakeStartedAt === "string" && data.bakeStartedAt
          ? data.bakeStartedAt
          : new Date().toISOString(),
    });
    invalidateBackgroundAudioClientCache();
    return {
      streamingEditedAt: item.streamingEditedAt ?? null,
      bands: item.eqBands?.length ? item.eqBands : body.bands,
    };
  }
  if (data.baked !== true) {
    throw new Error("EQ apply did not confirm AAC bake — try again.");
  }
  invalidateBackgroundAudioClientCache();
  return {
    streamingEditedAt:
      typeof data.streamingEditedAt === "string" ? data.streamingEditedAt : null,
    bands: Array.isArray(data.bands) ? data.bands : body.bands,
  };
}

/** Clear baked EQ and regenerate AAC (keeps trim/fade if any). */
export async function clearAdminSoundEq(body: {
  key: string;
  /** Included so older trim lambdas pass startSec validation; clearEq ignores them. */
  startSec?: number;
  endSec?: number | null;
  fadeInSec?: number;
  fadeOutSec?: number;
}): Promise<{
  streamingEditedAt: string | null;
  bands: NonNullable<AdminSoundItem["eqBands"]>;
}> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const startSec =
    typeof body.startSec === "number" && Number.isFinite(body.startSec)
      ? Math.max(0, body.startSec)
      : 0;
  const endSec =
    body.endSec === null || body.endSec === undefined
      ? null
      : Number(body.endSec);
  // Route through /trim with clearEq — the EQ endpoint rejects empty bands on
  // older deploys ("At least one active EQ band is required").
  // Always send trim fields so a not-yet-redeployed trim lambda does not
  // reject with "startSec must be a non-negative number".
  const res = await medimadeFetch(`${base}/admin/sounds/trim`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({
      key: body.key,
      clearEq: true,
      startSec,
      endSec:
        endSec != null && Number.isFinite(endSec) && endSec > startSec
          ? endSec
          : null,
      fadeInSec:
        typeof body.fadeInSec === "number" && Number.isFinite(body.fadeInSec)
          ? Math.max(0, body.fadeInSec)
          : 0,
      fadeOutSec:
        typeof body.fadeOutSec === "number" && Number.isFinite(body.fadeOutSec)
          ? Math.max(0, body.fadeOutSec)
          : 0,
    }),
  });
  let data: {
    error?: string;
    detail?: string;
    streamingEditedAt?: string;
    bands?: AdminSoundItem["eqBands"];
    clearedEq?: boolean;
    baked?: boolean;
    accepted?: boolean;
    async?: boolean;
    bakeStartedAt?: string;
    key?: string;
  } = {};
  try {
    data = (await res.json()) as typeof data;
  } catch {
    data = {};
  }
  const errText = data.detail ?? data.error ?? res.statusText;
  if (!res.ok && res.status !== 202) {
    if (isLikelyGatewayTimeout(res, errText)) {
      throw new Error(
        "Timed out before AAC bake could start — EQ was not cleared. Try again.",
      );
    }
    throw new Error(errText || "Clear EQ failed");
  }
  if (data.accepted === true || data.async === true || res.status === 202) {
    const item = await pollAdminSoundStreamingBake({
      key: typeof data.key === "string" ? data.key : body.key,
      bakeStartedAt:
        typeof data.bakeStartedAt === "string" && data.bakeStartedAt
          ? data.bakeStartedAt
          : new Date().toISOString(),
    });
    invalidateBackgroundAudioClientCache();
    return {
      streamingEditedAt: item.streamingEditedAt ?? null,
      bands: item.eqBands ?? [],
    };
  }
  // Older trim lambdas ignore clearEq and just re-apply trim (EQ stays).
  if (data.clearedEq !== true || data.baked !== true) {
    throw new Error(
      "EQ clear did not confirm AAC bake. Redeploy admin-sounds-trim if this persists.",
    );
  }
  invalidateBackgroundAudioClientCache();
  return {
    streamingEditedAt:
      typeof data.streamingEditedAt === "string" ? data.streamingEditedAt : null,
    bands: Array.isArray(data.bands) ? data.bands : [],
  };
}

export type VoiceSpeakerBrand = "fish" | "speechify";

export type SpeechifyEmotionSampleTag = "neutral" | "warm" | "calm";

export type AdminVoiceSpeaker = {
  name: string;
  modelId: string;
  brand: VoiceSpeakerBrand;
  hidden: boolean;
  sort: number;
  description?: string;
  goodFor?: string[];
  gender?: VoiceGender | null;
  energy?: VoiceEnergy[];
  pitch?: VoicePitch | null;
  accent?: VoiceAccent | null;
  /** Speechify rate offset in percent (e.g. -7). Unused for Fish. */
  speechifyRate?: number | null;
  appearanceDescription?: string;
  portraitBgColor?: string;
  portraitImageKey?: string | null;
  portraitImageUrl?: string | null;
  /** ISO time set when the speaker was added. Absent on older rows. */
  createdAt?: string;
  hasSample?: boolean;
  sampleUrl?: string | null;
  /** Speechify emotion audition clips (neutral / warm / calm). */
  emotionSampleUrls?: Partial<Record<SpeechifyEmotionSampleTag, string>> | null;
};

export type AdminPauseBands = {
  "extra-short": number;
  short: number;
  medium: number;
  long: number;
  "extra-long": number;
  open: number;
};

export type AdminCalibrationSummary = {
  modelId: string;
  wpm: number | null;
  measuredAt: string | null;
  measuring: boolean;
  error: string | null;
  audioUrl: string | null;
  /** "Measuring… 1/3" while a measurement is speaking. */
  progress?: string | null;
  /** WPM of each text, text 1 first. Fish numbers include [break]. */
  texts?: number[];
  /** Fish only. Average WPM with no [break]. */
  plainWpm?: number | null;
  /** Fish only. Plain WPM of each text, text 1 first. */
  plainTexts?: number[];
  /** Fish only. Estimated seconds added by one [break]. */
  shortPauseSec?: number | null;
  /** Speechify only. Sentence break the latest measurement used. */
  sentencePauseSec?: number | null;
  /** atempo pace adjustment in percent (null = none). */
  paceAdjustPct?: number | null;
  /** Average final length vs request over the last 20 meditations (null under 3). */
  lengthVsRequestPct?: number | null;
};

export type AdminDeliveryLengthStats = {
  count: number;
  avgVsRequestPct: number | null;
  checkedCount: number;
  preScaledPct: number | null;
  postScaledPct: number | null;
  revisedPct: number | null;
};

export type AdminSectionStatsRow = {
  delivery: "casual" | "guided" | "open_sits";
  minutes: number;
  count: number;
  openingPct: number | null;
  mainPct: number | null;
  closingPct: number | null;
  totalPct: number | null;
  fixRatePct: number;
  shortRatePct: number;
  avgPlanMs?: number | null;
  avgSectionsWriteMs?: number | null;
};

export type AdminCalibrationHistoryEntry = {
  at: string;
  by: string;
  naturalWpm: number;
  rate: number;
  rateLabel: string;
  confirmedWpm: number;
  outOfRange: boolean;
};

export type AdminVoiceDetail = {
  modelId: string;
  speaker: AdminVoiceSpeaker | null;
  summary: AdminCalibrationSummary | null;
  targetWpm: number;
  standardSampleUrl: string | null;
  calibratedSampleUrl: string | null;
  history: AdminCalibrationHistoryEntry[];
};

export type AdminCalibrationConfig = {
  targetWpm: number;
  text: string;
  texts?: string[];
};

export type AdminVoiceState = {
  baseUrl?: string;
  speakers: AdminVoiceSpeaker[];
  pauses: AdminPauseBands;
  styleVoicePrefs: Record<string, VoicePreferredTraits>;
  calibration?: AdminCalibrationSummary[];
  calibrationConfig?: AdminCalibrationConfig;
  deliveryProfiles?: DeliveryProfiles;
  targetCorrection?: import("./script-target-correction").ScriptTargetCorrection;
  scriptGeneration?: import("./script-generation-settings").ScriptGenerationSettings;
  deliveryProfileMeta?: {
    updatedAt: string | null;
    updatedBy: string | null;
    history: Array<{ at: string; by: string; note: string }>;
  };
  calibrationScripts?: { guided: string; casual: string; reading: string };
  voiceDetail?: AdminVoiceDetail | null;
  lengthStats?: Partial<Record<"casual" | "guided" | "open_sits", AdminDeliveryLengthStats>>;
  sectionStats?: AdminSectionStatsRow[];
};

export async function listAdminVoice(modelId?: string): Promise<AdminVoiceState> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const query = modelId ? `?modelId=${encodeURIComponent(modelId)}` : "";
  const res = await medimadeFetch(`${base}/admin/voice${query}`, {
    headers: medimadeApiAuthHeaders(),
  });
  const data = (await res.json()) as AdminVoiceState & { error?: string; detail?: string };
  if (!res.ok) {
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
  return {
    baseUrl: data.baseUrl,
    speakers: (data.speakers ?? []).map((s) => ({
      ...s,
      brand: s.brand === "speechify" ? "speechify" : "fish",
      energy: coerceEnergies(s.energy),
      speechifyRate:
        typeof s.speechifyRate === "number" && Number.isFinite(s.speechifyRate)
          ? Math.round(s.speechifyRate)
          : null,
    })),
    pauses: data.pauses,
    styleVoicePrefs: coerceStyleVoicePrefsMap(
      (data as { styleVoicePrefs?: unknown }).styleVoicePrefs,
    ),
    calibration: data.calibration,
    calibrationConfig: data.calibrationConfig,
    deliveryProfiles: data.deliveryProfiles,
    targetCorrection: data.targetCorrection,
    scriptGeneration: data.scriptGeneration,
    deliveryProfileMeta: data.deliveryProfileMeta,
    voiceDetail: data.voiceDetail ?? null,
    lengthStats: data.lengthStats,
    sectionStats: data.sectionStats ?? [],
  };
}

function waitMs(ms: number, shouldStop?: () => boolean): Promise<void> {
  const slice = 200;
  return new Promise((resolve) => {
    const started = Date.now();
    const tick = () => {
      if (shouldStop?.() || Date.now() - started >= ms) {
        resolve();
        return;
      }
      setTimeout(tick, Math.min(slice, ms - (Date.now() - started)));
    };
    setTimeout(tick, Math.min(slice, ms));
  });
}

/** Speak the calibration text one short chunk at a time. A timed-out chunk is waited out, not started twice. */
export async function runAdminVoiceCalibration(
  modelId: string,
  onUpdate?: (summary: AdminCalibrationSummary) => void,
  shouldStop?: () => boolean,
): Promise<void> {
  const stop = async () => {
    try {
      const res = await postAdminVoice<{ summary?: AdminCalibrationSummary }>({
        action: "calibration-cancel",
        modelId,
      });
      if (res.summary) onUpdate?.(res.summary);
    } catch {
      // The batch has already stopped asking for the next chunk.
    }
  };
  let waits = 0;
  for (let step = 0; step < 280; ) {
    if (shouldStop?.()) {
      await stop();
      return;
    }
    try {
      const res = await postAdminVoice<{
        done?: boolean;
        busy?: boolean;
        summary?: AdminCalibrationSummary;
      }>({ action: "calibration-step", modelId });
      if (shouldStop?.()) {
        await stop();
        return;
      }
      if (res.summary) onUpdate?.(res.summary);
      if (res.busy) {
        waits += 1;
        if (waits > 40) throw new Error("Calibration step did not finish");
        await waitMs(3000, shouldStop);
        continue;
      }
      waits = 0;
      if (res.done || res.summary?.error) return;
      step += 1;
    } catch (e) {
      if (shouldStop?.()) {
        await stop();
        return;
      }
      waits += 1;
      if (waits > 40) throw e instanceof Error ? e : new Error("Measurement failed");
      await waitMs(3000, shouldStop);
      try {
        const data = await listAdminVoice();
        const summary = (data.calibration ?? []).find((s) => s.modelId === modelId);
        if (summary) onUpdate?.(summary);
        if (summary?.error) return;
        if (summary && !summary.measuring) return;
      } catch {
        // The chunk may still be speaking. Keep waiting.
      }
    }
  }
  throw new Error("Calibration did not finish");
}

export async function postAdminVoice<T>(body: Record<string, unknown>): Promise<T> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/voice`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let data: (T & { error?: string; detail?: string }) | null = null;
  try {
    data = text ? (JSON.parse(text) as T & { error?: string; detail?: string }) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const msg =
      data?.detail ??
      data?.error ??
      (text && text.length < 200 ? text : null) ??
      `Request failed (${res.status})`;
    const err = new Error(msg) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  if (!data) {
    throw new Error("Empty response from admin voice");
  }
  return data;
}

/** Admin-gated localhost-only UI switches (defaults off). */
export type DevUiSettings = {
  createAudioDevControls: boolean;
  libraryDevFlyout: boolean;
  /** Marketing homepage waitlist (pre-release). Off = normal sign-up / sign-in. */
  homeWaitlist: boolean;
  /** Hide every Fish voice from customer-facing voice lists. Applies on production. */
  hideFishVoices: boolean;
};

export function defaultDevUiSettings(): DevUiSettings {
  return {
    createAudioDevControls: false,
    libraryDevFlyout: false,
    homeWaitlist: true,
    hideFishVoices: false,
  };
}

export async function fetchDevUiSettings(): Promise<DevUiSettings> {
  const base = getMedimadeApiBase();
  if (!base) return defaultDevUiSettings();
  try {
    const res = await medimadeFetch(`${base}/dev-ui-settings`, {
      headers: { Accept: "application/json" },
    });
    const data = (await res.json()) as {
      settings?: Partial<DevUiSettings>;
      error?: string;
    };
    if (!res.ok) return defaultDevUiSettings();
    return {
      createAudioDevControls: data.settings?.createAudioDevControls === true,
      libraryDevFlyout: data.settings?.libraryDevFlyout === true,
      homeWaitlist: data.settings?.homeWaitlist === true,
      hideFishVoices: data.settings?.hideFishVoices === true,
    };
  } catch {
    return defaultDevUiSettings();
  }
}

// Was: ClaudePrepromptRow / fetchAdminClaudePreprompts (read-only Claude catalog).
// Now: versioned script-generation pre-prompts + style guides (Admin › Pre-prompts).

export type PrepromptGroup = "preprompt" | "style_guide" | "dataset";
export type PrepromptSource = "deploy" | "manual" | "harvester";

/** Per-style summary on a harvester dataset version. */
export type DatasetStyleSummary = {
  style: string;
  meditationType: string;
  skeletons?: number;
  primary?: number;
  medianRuntimeS?: number | null;
  videos?: number;
  speechShareMedian?: number | null;
  /** Delivery fingerprints: median ratings (1–5) and family counts. */
  directivenessMedian?: number | null;
  certaintyMedian?: number | null;
  families?: { marker: number; generic: number; foreign: number };
};

export type PrepromptEntrySummary = {
  id: string;
  name: string;
  description: string;
  group: PrepromptGroup;
  repoPath: string;
  requiredPlaceholders: string[];
  sortOrder: number;
  latestVersion: number;
  lastRepoVersion: number;
  preferredVersionNumbers: number[];
  replacedManualAt?: string;
  replacedManualNote?: string;
  latestSource: PrepromptSource;
  latestCreatedAt: string;
  latestAuthorEmail?: string;
  latestDeployId?: string;
  latestBundleId?: string;
  lastHarvesterBundleId?: string;
  updatedAt: string;
  /** false = not synced to the database yet (before first deploy). */
  seeded: boolean;
  latestPreferred: boolean;
  latestPreferredVersion: number | null;
  /** Edits past the most recent preferred version (null = none preferred). */
  editsPastPreferred: number | null;
};

export type PrepromptVersion = {
  id: string;
  version: number;
  text: string;
  createdAt: string;
  source: PrepromptSource;
  deployId?: string;
  authorEmail?: string;
  note?: string;
  preferred?: boolean;
  preferredLabel?: string;
  replacedManualEdit?: boolean;
  replacedManualFrom?: string;
  restoredFromVersion?: number;
  /** Harvester bundle version stamp. */
  bundleId?: string;
  bundleHash?: string;
  importedVia?: string;
  /** Datasets only. */
  contentHash?: string;
  chunkVersion?: number;
  chunkCount?: number;
  byteLength?: number;
  summary?: DatasetStyleSummary[];
};

export type HarvesterSkeletonSegment =
  | { type: "pause"; start: number; length: number }
  | {
      type: "passage";
      start: number;
      length: number;
      words: number;
      position?: number;
      role: string;
      phase: string;
      short_pauses?: { count: number; lengths_s?: number[] };
    };

export type HarvesterSkeletonMeta = {
  id: string;
  title?: string;
  channel?: string;
  views?: number | null;
  likes?: number | null;
  runtime_s: number;
  style: string;
  fit: string;
  counts?: { passages?: number; pauses?: number; words?: number };
};

export type HarvesterMoveShare = { move: string; share: number };

export type HarvesterPhraseFamily = {
  id: string;
  name: string;
  meaning?: string;
  examples?: string[];
  class: string;
  rate_per_1k?: number;
  prevalence?: number;
  other_rate_per_1k?: number;
  other_prevalence?: number;
  belongs_to?: string[];
};

type HarvesterSpread = {
  median?: number;
  p25?: number;
  p75?: number;
  min?: number;
  max?: number;
  mean?: number;
};

export type HarvesterFingerprint = {
  label?: string;
  videos?: { annotated?: number; primary?: number; secondary?: number };
  opening?: { moves?: HarvesterMoveShare[]; usual_order?: string[] };
  closing?: { moves?: HarvesterMoveShare[]; usual_order?: string[] };
  delivery?: Partial<
    Record<"directiveness" | "energy" | "certainty" | "warmth" | "formality", HarvesterSpread>
  >;
  voice?: {
    person?: Record<string, number>;
    listener_i_statements?: number;
    tense?: Record<string, number>;
    question_rate?: Record<string, number>;
  };
  repetition?: { level?: Record<string, number>; listener_repeats?: number };
  families?: {
    marker?: HarvesterPhraseFamily[];
    generic?: HarvesterPhraseFamily[];
    foreign?: HarvesterPhraseFamily[];
  };
};

export type HarvesterDatasetView = {
  version: PrepromptVersion;
  summary: DatasetStyleSummary[];
  style?: string;
  skeletons?: HarvesterSkeletonMeta[];
  skeleton?: HarvesterSkeletonMeta & { segments: HarvesterSkeletonSegment[] };
  profile?: Record<string, unknown>;
  fingerprint?: HarvesterFingerprint;
};

export type ConformanceFamilyHit = {
  id: string;
  name: string;
  hits: number;
  phrases: string[];
  belongsTo?: string[];
  per1k?: number;
  stylePer1k?: number;
  overused?: boolean;
};

export type ConformanceMoves = { expected: string[]; present: string[]; missing: string[] };

export type ConformanceRecord = {
  version: number;
  style: string;
  fingerprintVersion: number;
  score: number;
  components: {
    phrasing: number | null;
    moves: number | null;
    structure: number;
    words: number;
  };
  foreign: { families: number; hits: number; list: ConformanceFamilyHit[] };
  generic: { families: number; hits: number; overused: number; list: ConformanceFamilyHit[] };
  marker: { families: number; hits: number };
  moves: { opening: ConformanceMoves; closing: ConformanceMoves } | null;
  structure: {
    plannedBlocks: number;
    writtenBlocks: number;
    plannedPassages: number;
    plannedGroups: number;
    writtenGroups: number;
    groupMatchShare: number;
    roleChecks: number;
    roleCueShare: number;
    roleMisses: Array<{ block: number; roles: string[] }>;
  };
  words: {
    target: number;
    written: number;
    ratio: number;
    blocksWithinTolerance: number;
    blocks: Array<{ block: number; target: number; written: number }>;
  };
};

export type ConformanceGeneration = {
  at: string;
  jobId: string;
  style: string;
  meditationType: string;
  requestedMinutes: number | null;
  skeletonSourceId: string | null;
  prepromptVersions?: Record<string, number>;
  datasetVersions?: Record<string, number>;
  conformance: ConformanceRecord;
};

export type ConformanceStyleAverage = {
  style: string;
  meditationType: string;
  count: number;
  averageScore: number;
  noForeignShare: number;
  movesPresentShare: number | null;
};

export type HarvesterImportSummary = {
  bundle: { id: string; hash: string; generatedAt: string | null; schema: string };
  importedVia: "deploy" | "admin";
  styleGuides: Array<{
    style: string;
    meditationType: string | null;
    entryId: string | null;
    action: "created" | "appended" | "unchanged" | "skipped";
    version: number;
    error?: string;
  }>;
  datasets: Array<{
    id: string;
    action: "created" | "appended" | "unchanged" | "skipped";
    version: number;
    styles: number;
  }>;
  skeletonsPerStyle: DatasetStyleSummary[];
  rejected: Array<{ section: string; key: string; reason: string }>;
};

export type PrepromptEntryDetail = {
  entry: PrepromptEntrySummary;
  latest: PrepromptVersion | null;
  versions: PrepromptVersion[];
  defaultText: string;
  sampleValues: Record<string, string>;
  repoFileName: string;
};

export type PrepromptPreview = {
  missingPlaceholders: string[];
  sampleValues: Record<string, string>;
  filledText: string;
  assembled: {
    systemStable: string;
    meditationContext: string;
    taskContent: string;
  };
};

async function prepromptsRequest<T>(
  path: string,
  init?: { method?: "GET" | "POST"; body?: unknown },
): Promise<T> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/preprompts${path}`, {
    method: init?.method ?? "GET",
    headers:
      init?.body !== undefined
        ? medimadeJsonHeaders()
        : medimadeApiAuthHeaders(),
    ...(init?.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
  });
  const data = (await res.json().catch(() => ({}))) as T & {
    error?: string;
    detail?: string;
  };
  if (!res.ok) {
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
  return data;
}

export async function fetchAdminPrepromptEntries(): Promise<{
  entries: PrepromptEntrySummary[];
  meta: { syncedAt: string; deployId: string | null } | null;
}> {
  const data = await prepromptsRequest<{
    entries?: PrepromptEntrySummary[];
    meta?: { syncedAt: string; deployId: string | null } | null;
  }>("");
  return {
    entries: Array.isArray(data.entries) ? data.entries : [],
    meta: data.meta ?? null,
  };
}

export function fetchAdminPrepromptEntry(
  id: string,
): Promise<PrepromptEntryDetail> {
  return prepromptsRequest<PrepromptEntryDetail>(
    `/${encodeURIComponent(id)}`,
  );
}

export async function saveAdminPrepromptVersion(
  id: string,
  body: { text: string; note?: string },
): Promise<PrepromptVersion> {
  const data = await prepromptsRequest<{ version: PrepromptVersion }>(
    `/${encodeURIComponent(id)}/versions`,
    { method: "POST", body },
  );
  return data.version;
}

export async function setAdminPrepromptPreferred(
  id: string,
  version: number,
  body: { preferred: boolean; label?: string },
): Promise<{ version: PrepromptVersion; preferredVersionNumbers: number[] }> {
  return prepromptsRequest(
    `/${encodeURIComponent(id)}/versions/${version}/prefer`,
    { method: "POST", body },
  );
}

export async function restoreAdminPrepromptVersion(
  id: string,
  version: number,
  body?: { note?: string },
): Promise<PrepromptVersion> {
  const data = await prepromptsRequest<{ version: PrepromptVersion }>(
    `/${encodeURIComponent(id)}/versions/${version}/restore`,
    { method: "POST", body: body ?? {} },
  );
  return data.version;
}

export async function importAdminHarvesterBundle(
  bundle: unknown,
): Promise<HarvesterImportSummary> {
  const data = await prepromptsRequest<{ summary: HarvesterImportSummary }>(
    "/import",
    { method: "POST", body: { bundle } },
  );
  return data.summary;
}

export async function fetchAdminHarvesterDataset(
  id: string,
  q?: { version?: number; style?: string; skeleton?: string },
): Promise<HarvesterDatasetView> {
  const params = new URLSearchParams();
  if (q?.version) params.set("version", String(q.version));
  if (q?.style) params.set("style", q.style);
  if (q?.skeleton) params.set("skeleton", q.skeleton);
  const qs = params.toString();
  const data = await prepromptsRequest<{ view: HarvesterDatasetView }>(
    `/${encodeURIComponent(id)}/dataset${qs ? `?${qs}` : ""}`,
  );
  return data.view;
}

export async function fetchAdminConformance(q?: { days?: number }): Promise<{
  generations: ConformanceGeneration[];
  byStyle: ConformanceStyleAverage[];
}> {
  const data = await prepromptsRequest<{
    generations?: ConformanceGeneration[];
    byStyle?: ConformanceStyleAverage[];
  }>(`/conformance${q?.days ? `?days=${q.days}` : ""}`);
  return {
    generations: Array.isArray(data.generations) ? data.generations : [],
    byStyle: Array.isArray(data.byStyle) ? data.byStyle : [],
  };
}

export function previewAdminPreprompt(
  id: string,
  body: { text?: string },
): Promise<PrepromptPreview> {
  return prepromptsRequest<PrepromptPreview>(
    `/${encodeURIComponent(id)}/preview`,
    { method: "POST", body },
  );
}

export async function patchDevUiSettings(
  patch: Partial<DevUiSettings>,
): Promise<DevUiSettings> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/dev-ui-settings`, {
    method: "PATCH",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify(patch),
  });
  const data = (await res.json()) as {
    settings?: Partial<DevUiSettings>;
    error?: string;
    detail?: string;
  };
  if (!res.ok) {
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
  return {
    createAudioDevControls: data.settings?.createAudioDevControls === true,
    libraryDevFlyout: data.settings?.libraryDevFlyout === true,
    homeWaitlist: data.settings?.homeWaitlist === true,
    hideFishVoices: data.settings?.hideFishVoices === true,
  };
}

/** Library → Community category card images. */
export type LibraryCategoryImagePublic = {
  category: string;
  imageUrl: string;
  updatedAt: string;
};

export type AdminLibraryCategoryImageVersion = {
  id: string;
  imageUrl: string;
  imageKey: string;
  lastPrompt: string | null;
  createdAt: string;
};

/** Admin image gen model (category / program covers). Meditations always use Flare at low quality. */
export type AdminImageModel = "gpt-image-2.5-flare" | "nano-banana-pro";

export const ADMIN_IMAGE_MODELS: ReadonlyArray<{
  id: AdminImageModel;
  label: string;
}> = [
  { id: "gpt-image-2.5-flare", label: "GPT Image 2.5 Flare" },
  { id: "nano-banana-pro", label: "Nano Banana Pro" },
];

export type AdminLibraryCategoryImage = LibraryCategoryImagePublic & {
  imageKey: string;
  lastPrompt: string | null;
  versions: AdminLibraryCategoryImageVersion[];
};

function normalizeLibraryCategoryImagePublic(
  raw: unknown,
): LibraryCategoryImagePublic | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const category = typeof o.category === "string" ? o.category.trim() : "";
  const imageUrl = typeof o.imageUrl === "string" ? o.imageUrl.trim() : "";
  if (!category || !imageUrl) return null;
  return {
    category,
    imageUrl,
    updatedAt: typeof o.updatedAt === "string" ? o.updatedAt : "",
  };
}

function normalizeAdminLibraryCategoryVersion(
  raw: unknown,
): AdminLibraryCategoryImageVersion | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const id = typeof o.id === "string" ? o.id.trim() : "";
  const imageUrl = typeof o.imageUrl === "string" ? o.imageUrl.trim() : "";
  const imageKey = typeof o.imageKey === "string" ? o.imageKey.trim() : "";
  if (!id || !imageUrl || !imageKey) return null;
  return {
    id,
    imageUrl,
    imageKey,
    lastPrompt:
      typeof o.lastPrompt === "string" && o.lastPrompt.trim()
        ? o.lastPrompt.trim()
        : null,
    createdAt: typeof o.createdAt === "string" ? o.createdAt : "",
  };
}

function normalizeAdminLibraryCategoryImage(
  raw: unknown,
): AdminLibraryCategoryImage | null {
  const base = normalizeLibraryCategoryImagePublic(raw);
  if (!base) return null;
  const o = raw as Record<string, unknown>;
  const versions = Array.isArray(o.versions)
    ? o.versions
        .map(normalizeAdminLibraryCategoryVersion)
        .filter((x): x is AdminLibraryCategoryImageVersion => Boolean(x))
    : [];
  return {
    ...base,
    imageKey: typeof o.imageKey === "string" ? o.imageKey : "",
    lastPrompt:
      typeof o.lastPrompt === "string" && o.lastPrompt.trim()
        ? o.lastPrompt.trim()
        : null,
    versions,
  };
}

/** Public map for Community category cards. */
export async function fetchLibraryCategoryImages(): Promise<
  LibraryCategoryImagePublic[]
> {
  const base = getMedimadeApiBase();
  if (!base) return [];
  try {
    // Bust HTTP cache via query param only — do not set Cache-Control /
    // cache:"no-store" (those trigger a CORS preflight API Gateway rejects).
    const res = await medimadeFetch(
      `${base}/dev-ui-settings?categoryImages=1&v=2`,
      { headers: { Accept: "application/json" } },
    );
    const data = (await res.json()) as { images?: unknown; error?: string };
    if (!res.ok || !Array.isArray(data.images)) return [];
    return data.images
      .map(normalizeLibraryCategoryImagePublic)
      .filter((x): x is LibraryCategoryImagePublic => Boolean(x));
  } catch {
    return [];
  }
}

export async function fetchAdminLibraryCategories(): Promise<{
  categories: string[];
  images: AdminLibraryCategoryImage[];
}> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(
    `${base}/admin/dev-ui-settings?categoryImages=1`,
    { headers: medimadeApiAuthHeaders() },
  );
  const data = (await res.json()) as {
    categories?: unknown;
    images?: unknown;
    error?: string;
    detail?: string;
  };
  if (!res.ok) {
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
  return {
    categories: Array.isArray(data.categories)
      ? data.categories.filter((x): x is string => typeof x === "string")
      : [],
    images: Array.isArray(data.images)
      ? data.images
          .map(normalizeAdminLibraryCategoryImage)
          .filter((x): x is AdminLibraryCategoryImage => Boolean(x))
      : [],
  };
}

async function postAdminLibraryCategoryAction(
  body: Record<string, unknown>,
): Promise<{ images: AdminLibraryCategoryImage[] }> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(
    `${base}/admin/dev-ui-settings?categoryImages=1`,
    {
      method: "PATCH",
      headers: medimadeJsonHeaders(),
      body: JSON.stringify(body),
    },
  );
  const data = (await res.json()) as {
    images?: unknown;
    error?: string;
    detail?: string;
  };
  if (!res.ok) {
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
  return {
    images: Array.isArray(data.images)
      ? data.images
          .map(normalizeAdminLibraryCategoryImage)
          .filter((x): x is AdminLibraryCategoryImage => Boolean(x))
      : [],
  };
}

export async function uploadAdminLibraryCategoryImage(params: {
  category: string;
  imageBase64: string;
  mimeType: string;
}): Promise<{ images: AdminLibraryCategoryImage[] }> {
  return postAdminLibraryCategoryAction({
    action: "upload",
    category: params.category,
    imageBase64: params.imageBase64,
    mimeType: params.mimeType,
  });
}

export async function generateAdminLibraryCategoryImage(params: {
  category: string;
  prompt: string;
  model?: AdminImageModel;
}): Promise<{ images: AdminLibraryCategoryImage[] }> {
  return postAdminLibraryCategoryAction({
    action: "generate",
    category: params.category,
    prompt: params.prompt,
    model: params.model ?? "gpt-image-2.5-flare",
  });
}

export async function clearAdminLibraryCategoryImage(
  category: string,
): Promise<{ images: AdminLibraryCategoryImage[] }> {
  return postAdminLibraryCategoryAction({
    action: "clear",
    category,
  });
}

export async function restoreAdminLibraryCategoryImage(params: {
  category: string;
  versionId: string;
}): Promise<{ images: AdminLibraryCategoryImage[] }> {
  return postAdminLibraryCategoryAction({
    action: "restore",
    category: params.category,
    versionId: params.versionId,
  });
}

export type AdminVoiceFxSettings = {
  delayMs: number;
  delayMs2: number;
  delayMs3: number;
  delayDecay: number;
  delayDecay2: number;
  delayDecay3: number;
  irLengthSec: number;
  soxReverberance: number;
  soxHfDamping: number;
  soxRoomScale: number;
  soxStereoDepth: number;
  soxPredelayMs: number;
  soxWetGain: number;
  wetGain: number;
  tailPadSec: number;
  updatedAt?: string;
  irFingerprint?: string;
};

export type AdminVoiceFxState = {
  baseUrl?: string;
  draft: AdminVoiceFxSettings;
  committed: AdminVoiceFxSettings;
  draftDirty: boolean;
  irDraftUrl?: string | null;
  irCommittedUrl?: string | null;
  previewSpeakerModelId?: string;
  previewDryKey?: string;
};

export async function listAdminVoiceFx(): Promise<AdminVoiceFxState> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/voice-fx`, {
    headers: medimadeApiAuthHeaders(),
  });
  const data = (await res.json()) as AdminVoiceFxState & {
    error?: string;
    detail?: string;
  };
  if (!res.ok) {
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
  return data;
}

export async function patchAdminVoiceFx(settings: Partial<AdminVoiceFxSettings>): Promise<{
  draft: AdminVoiceFxSettings;
  irRegenerated?: boolean;
  irDraftUrl?: string | null;
}> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/voice-fx`, {
    method: "PATCH",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({ settings }),
  });
  const data = (await res.json()) as {
    draft?: AdminVoiceFxSettings;
    irRegenerated?: boolean;
    irDraftUrl?: string | null;
    error?: string;
    detail?: string;
  };
  if (!res.ok) {
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
  if (!data.draft) throw new Error("Missing draft in response");
  return {
    draft: data.draft,
    irRegenerated: data.irRegenerated,
    irDraftUrl: data.irDraftUrl,
  };
}

export async function previewAdminVoiceFx(
  settings?: Partial<AdminVoiceFxSettings>,
): Promise<{
  previewUrl: string | null;
  wetOnlyUrl: string | null;
  settings: AdminVoiceFxSettings;
  irRegenerated?: boolean;
  timings?: Record<string, number>;
}> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/voice-fx`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({ action: "preview", settings }),
  });
  const data = (await res.json()) as {
    previewUrl?: string | null;
    wetOnlyUrl?: string | null;
    settings?: AdminVoiceFxSettings;
    irRegenerated?: boolean;
    timings?: Record<string, number>;
    error?: string;
    detail?: string;
  };
  if (!res.ok) {
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
  if (!data.settings) throw new Error("Missing settings in preview response");
  return {
    previewUrl: data.previewUrl ?? null,
    wetOnlyUrl: data.wetOnlyUrl ?? null,
    settings: data.settings,
    irRegenerated: data.irRegenerated,
    timings: data.timings,
  };
}

export async function commitAdminVoiceFx(
  settings?: Partial<AdminVoiceFxSettings>,
): Promise<{
  committed: AdminVoiceFxSettings;
  samplesRebuilt: number;
  failed: Array<{ key: string; error: string }>;
}> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/voice-fx`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({ action: "commit", settings }),
  });
  const data = (await res.json()) as {
    committed?: AdminVoiceFxSettings;
    samplesRebuilt?: number;
    failed?: Array<{ key: string; error: string }>;
    error?: string;
    detail?: string;
  };
  if (!res.ok) {
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
  if (!data.committed) throw new Error("Missing committed settings");
  return {
    committed: data.committed,
    samplesRebuilt: data.samplesRebuilt ?? 0,
    failed: data.failed ?? [],
  };
}

export async function patchAdminVoice(body: {
  pauses?: Partial<AdminPauseBands>;
  styleVoicePrefs?: Record<string, VoicePreferredTraits>;
  speaker?: {
    name: string;
    modelId: string;
    previousModelId?: string;
    brand?: VoiceSpeakerBrand;
    hidden?: boolean;
    sort?: number;
    description?: string;
    goodFor?: string[];
    gender?: VoiceGender | null;
    energy?: VoiceEnergy[];
    pitch?: VoicePitch | null;
    accent?: VoiceAccent | null;
    speechifyRate?: number | null;
    appearanceDescription?: string;
    portraitBgColor?: string;
  };
}): Promise<{
  pauses?: AdminPauseBands;
  speaker?: AdminVoiceSpeaker;
  styleVoicePrefs?: Record<string, VoicePreferredTraits>;
}> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/voice`, {
    method: "PATCH",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify(body),
  });
  const data = (await res.json()) as {
    pauses?: AdminPauseBands;
    speaker?: AdminVoiceSpeaker;
    error?: string;
    detail?: string;
  };
  if (!res.ok) {
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
  invalidateFishSpeakersClientCache();
  return {
    pauses: data.pauses,
    styleVoicePrefs: data.styleVoicePrefs,
    speaker: data.speaker
      ? { ...data.speaker, energy: coerceEnergies(data.speaker.energy) }
      : undefined,
  };
}

export async function deleteAdminVoiceSpeaker(modelId: string): Promise<void> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/voice`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({ action: "delete", modelId }),
  });
  const data = (await res.json()) as { error?: string; detail?: string };
  if (!res.ok) {
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
  invalidateFishSpeakersClientCache();
}

export async function generateAdminVoiceSample(
  modelId: string,
  opts?: { force?: boolean; speechifyRate?: number },
): Promise<{ sampleUrl?: string | null }> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/voice`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({
      action: "sample",
      modelId,
      force: opts?.force === true,
      ...(typeof opts?.speechifyRate === "number" &&
      Number.isFinite(opts.speechifyRate)
        ? { speechifyRate: Math.round(opts.speechifyRate) }
        : {}),
    }),
  });
  const data = (await res.json()) as {
    sampleUrl?: string | null;
    error?: string;
    detail?: string;
  };
  if (!res.ok) {
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
  invalidateFishSpeakersClientCache();
  return data;
}

export async function generateAdminVoicePortrait(
  modelId: string,
  opts?: {
    appearanceDescription?: string;
    portraitBgColor?: string;
    model?: string;
  },
): Promise<{
  portraitImageUrl?: string | null;
  speaker?: AdminVoiceSpeaker;
}> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/voice`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({
      action: "portrait",
      modelId,
      ...(opts?.appearanceDescription
        ? { appearanceDescription: opts.appearanceDescription }
        : {}),
      ...(opts?.portraitBgColor
        ? { portraitBgColor: opts.portraitBgColor }
        : {}),
      ...(opts?.model ? { model: opts.model } : {}),
    }),
  });
  const data = (await res.json()) as {
    portraitImageUrl?: string | null;
    speaker?: AdminVoiceSpeaker;
    error?: string;
    detail?: string;
  };
  if (!res.ok) {
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
  invalidateFishSpeakersClientCache();
  return data;
}

export async function generateAdminVoiceEmotionSamples(
  modelId: string,
  opts?: { force?: boolean; emotion?: SpeechifyEmotionSampleTag | "all" },
): Promise<{
  emotionSampleUrls?: Partial<Record<SpeechifyEmotionSampleTag, string>> | null;
}> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const emotion =
    opts?.emotion && opts.emotion !== "all" ? opts.emotion : undefined;
  const res = await medimadeFetch(`${base}/admin/voice`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({
      action: "emotion-samples",
      modelId,
      force: opts?.force === true,
      ...(emotion ? { emotion } : {}),
    }),
  });
  const data = (await res.json()) as {
    emotionSampleUrls?: Partial<Record<SpeechifyEmotionSampleTag, string>> | null;
    error?: string;
    detail?: string;
  };
  if (!res.ok) {
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
  invalidateFishSpeakersClientCache();
  return data;
}

export type ScriptLabScope = "general" | "types";

export type ScriptLabLengthTier = "short" | "medium" | "long";

export type ScriptLabRepeatability = "connective" | "singular";

export type ScriptLabTag = {
  name: string;
  scope: ScriptLabScope;
  types: string[];
  lengthTiered: boolean;
  repeatability: ScriptLabRepeatability;
  repeatabilityExplicit: boolean;
  description: string;
  createdAt: string;
  updatedAt: string;
};

export type ScriptLabEmbeddingStats = {
  total: number;
  embedded: number;
  queued: number;
  missing: number;
  updatedAt: string;
};

export type ScriptLabVariant = {
  tagName: string;
  variantId: string;
  text: string;
  lengthTier: ScriptLabLengthTier | null;
  direction?: string | null;
  requiredConstraints: string[];
  excludedConstraints: string[];
  source?: "authored" | "auto";
  approved?: boolean;
  promotionSimilarity?: number | null;
  promotionNearestTag?: string | null;
  promotionNearestText?: string | null;
  promotionContext?: string | null;
  promotionNeighbors?: Array<{
    tag: string;
    text: string;
    score: number;
  }> | null;
  sort: number;
  createdAt: string;
  updatedAt: string;
};

export type ScriptLabVariantAudio = {
  tagName: string;
  variantId: string;
  modelId: string;
  status: "not_generated" | "generating" | "generated" | "failed";
  s3Key: string;
  durationSeconds: number;
  updatedAt: string;
};

export type ScriptLabSpeaker = {
  modelId: string;
  name: string;
};

export type ScriptLabState = {
  baseUrl?: string;
  speakers: ScriptLabSpeaker[];
  constraintVocabulary: string[];
  tags: ScriptLabTag[];
  variantsByTag: Record<string, ScriptLabVariant[]>;
  audioByVariantKey: Record<string, ScriptLabVariantAudio[]>;
  pendingReview?: ScriptLabVariant[];
  embeddingStats?: ScriptLabEmbeddingStats;
};

export type ScriptLabFlow = "by-type" | "guide-chat" | "journal" | "single-prompt";

export async function listAdminScriptLab(): Promise<ScriptLabState> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/script-lab`, {
    headers: medimadeApiAuthHeaders(),
  });
  const data = (await res.json()) as ScriptLabState & { error?: string; detail?: string };
  if (!res.ok) throw new Error(data.detail ?? data.error ?? res.statusText);
  return {
    baseUrl: data.baseUrl,
    speakers: data.speakers ?? [],
    constraintVocabulary: data.constraintVocabulary ?? [],
    tags: (data.tags ?? []).map((t) => ({
      ...t,
      lengthTiered: t.lengthTiered === true,
      repeatability:
        t.repeatability === "connective" || t.repeatability === "singular"
          ? t.repeatability
          : "singular",
      repeatabilityExplicit: t.repeatabilityExplicit === true,
      description: typeof t.description === "string" ? t.description : "",
    })),
    variantsByTag: Object.fromEntries(
      Object.entries(data.variantsByTag ?? {}).map(([tag, variants]) => [
        tag,
        (variants ?? []).map((v) => ({
          ...v,
          lengthTier: v.lengthTier ?? null,
          direction: v.direction ?? null,
          requiredConstraints: v.requiredConstraints ?? [],
          excludedConstraints: v.excludedConstraints ?? [],
        })),
      ]),
    ),
    audioByVariantKey: data.audioByVariantKey ?? {},
    pendingReview: Array.isArray(data.pendingReview)
      ? (data.pendingReview as ScriptLabVariant[])
      : [],
    embeddingStats: data.embeddingStats,
  };
}

export async function fetchAdminScriptLabEmbeddingProgress(): Promise<ScriptLabEmbeddingStats> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/script-lab?embeddingProgress=1`, {
    headers: medimadeApiAuthHeaders(),
  });
  const data = (await res.json()) as {
    embeddingStats?: ScriptLabEmbeddingStats;
    error?: string;
    detail?: string;
  };
  if (!res.ok) throw new Error(data.detail ?? data.error ?? res.statusText);
  if (!data.embeddingStats) {
    throw new Error("Embedding progress response missing stats");
  }
  return data.embeddingStats;
}

export async function patchAdminScriptLab(body: {
  tag?: {
    name: string;
    scope?: ScriptLabScope;
    types?: string[];
    lengthTiered?: boolean;
    repeatability?: ScriptLabRepeatability;
    description?: string;
  };
  variant?: {
    tagName: string;
    variantId?: string;
    text: string;
    sort?: number;
    lengthTier?: ScriptLabLengthTier | null;
    requiredConstraints?: string[];
    excludedConstraints?: string[];
  };
  constraintTag?: { tag: string };
}): Promise<{
  tag?: ScriptLabTag;
  variant?: ScriptLabVariant;
  constraintTag?: string;
}> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/script-lab`, {
    method: "PATCH",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify(body),
  });
  const data = (await res.json()) as {
    tag?: ScriptLabTag;
    variant?: ScriptLabVariant;
    error?: string;
    detail?: string;
  };
  if (!res.ok) throw new Error(data.detail ?? data.error ?? res.statusText);
  return data;
}

export async function exportAdminScriptLab(): Promise<{ segments: unknown[] }> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/script-lab?export=segments`, {
    headers: medimadeApiAuthHeaders(),
  });
  const data = (await res.json()) as { segments?: unknown[]; error?: string; detail?: string };
  if (!res.ok) throw new Error(data.detail ?? data.error ?? res.statusText);
  return { segments: data.segments ?? [] };
}

export async function importAdminScriptLabTagMetadata(
  payload: unknown,
): Promise<{
  summary: { tagsCreated: number; tagsUpdated: number; tagNames: string[] };
}> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/script-lab`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({ action: "import-tag-metadata", payload }),
  });
  const data = (await res.json()) as {
    summary?: { tagsCreated: number; tagsUpdated: number; tagNames: string[] };
    errors?: Array<{ path: string; message: string }>;
    error?: string;
    detail?: string;
  };
  if (!res.ok) {
    if (Array.isArray(data.errors) && data.errors.length > 0) {
      const err = new Error("Metadata import validation failed") as Error & {
        importErrors?: Array<{ path: string; message: string }>;
      };
      err.importErrors = data.errors;
      throw err;
    }
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
  if (!data.summary) throw new Error("Metadata import returned no summary");
  return { summary: data.summary };
}

export async function postAdminScriptLab(
  body: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const usesScriptLabUrl =
    body.action === "generate-script" || body.action === "fill-placeholders";
  const scriptLabUrl = usesScriptLabUrl ? getMedimadeScriptLabUrl() : null;
  const base = scriptLabUrl ?? getMedimadeApiBase();
  if (!base) {
    throw new Error(
      usesScriptLabUrl
        ? "VITE_MEDIMADE_SCRIPT_LAB_URL or VITE_MEDIMADE_API_URL is not set"
        : "VITE_MEDIMADE_API_URL is not set",
    );
  }
  const path = scriptLabUrl ? "" : "/admin/script-lab";
  const res = await medimadeFetch(`${base}${path}`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify(body),
  });
  const data = (await res.json()) as Record<string, unknown> & {
    error?: string;
    detail?: string;
  };
  if (!res.ok) throw new Error(String(data.detail ?? data.error ?? res.statusText));
  return data;
}

export async function listAdminFactoryMixes(): Promise<MixerFactoryPreset[]> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/factory-mixes`, {
    headers: medimadeApiAuthHeaders(),
  });
  const data = (await res.json()) as {
    mixes?: unknown[];
    error?: string;
    detail?: string;
  };
  if (!res.ok) {
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
  return (data.mixes ?? [])
    .map(normalizeFactoryPreset)
    .filter((x): x is MixerFactoryPreset => Boolean(x));
}

export async function saveAdminFactoryMix(
  mix: MixerFactoryPreset,
): Promise<MixerFactoryPreset> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/factory-mixes`, {
    method: "PATCH",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify(mix),
  });
  const data = (await res.json()) as {
    mix?: unknown;
    error?: string;
    detail?: string;
  };
  if (!res.ok) {
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
  const saved = normalizeFactoryPreset(data.mix);
  if (!saved) throw new Error("Invalid factory mix response");
  invalidateBackgroundAudioClientCache();
  return saved;
}

export async function deleteAdminFactoryMix(id: string): Promise<void> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/factory-mixes`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({ action: "delete", id }),
  });
  const data = (await res.json()) as { error?: string; detail?: string };
  if (!res.ok) {
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
  invalidateBackgroundAudioClientCache();
}

export type AdminProgramDayStatus = "draft" | "generating" | "ready" | "failed";

export type AdminProgramDay = {
  id: string;
  dayNumber: number;
  title: string;
  prompt: string;
  description: string;
  /** Details By Program create chat should gather to customise this session. */
  customizationIntake: string;
  speakerModelId: string;
  compositionKey: string;
  targetMinutes: MeditationTargetMinutes;
  status: AdminProgramDayStatus;
  jobId: string | null;
  audioUrl: string | null;
  audioKey: string | null;
  /** Measured MP3 length from the last successful generate. */
  durationSeconds: number | null;
  errorMessage: string | null;
  generatedAt: string | null;
  /** Inputs used for last successful audio — for stale detection. */
  generatedPrompt: string | null;
  generatedSpeakerModelId: string | null;
  generatedTargetMinutes: MeditationTargetMinutes | null;
  coverImageKey: string | null;
  coverImageUrl: string | null;
};

export type AdminProgram = {
  id: string;
  title: string;
  description: string;
  published: boolean;
  /** Fish speaker shared by every lesson. */
  speakerModelId: string;
  preferredEnergy: VoiceEnergy[];
  preferredPitch: VoicePitch | null;
  preferredGender: VoiceGender | null;
  preferredAccent: VoiceAccent | null;
  sort: number;
  days: AdminProgramDay[];
  createdAt: string;
  updatedAt: string;
  coverImageKey: string | null;
  coverImageUrl: string | null;
};

function normalizeAdminProgramDay(raw: unknown): AdminProgramDay | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const id = typeof o.id === "string" ? o.id.trim() : "";
  if (!id) return null;
  const status =
    o.status === "generating" || o.status === "ready" || o.status === "failed"
      ? o.status
      : "draft";
  return {
    id,
    dayNumber:
      typeof o.dayNumber === "number" && Number.isFinite(o.dayNumber)
        ? Math.max(1, Math.floor(o.dayNumber))
        : 1,
    title: typeof o.title === "string" ? o.title : "",
    prompt: typeof o.prompt === "string" ? o.prompt : "",
    description: typeof o.description === "string" ? o.description : "",
    customizationIntake:
      typeof o.customizationIntake === "string" ? o.customizationIntake : "",
    speakerModelId: typeof o.speakerModelId === "string" ? o.speakerModelId : "",
    compositionKey: typeof o.compositionKey === "string" ? o.compositionKey : "",
    targetMinutes: coerceMeditationTargetMinutes(o.targetMinutes),
    status,
    jobId: typeof o.jobId === "string" ? o.jobId : null,
    audioUrl: typeof o.audioUrl === "string" ? o.audioUrl : null,
    audioKey: typeof o.audioKey === "string" ? o.audioKey : null,
    durationSeconds:
      typeof o.durationSeconds === "number" &&
      Number.isFinite(o.durationSeconds) &&
      o.durationSeconds > 0
        ? o.durationSeconds
        : null,
    errorMessage: typeof o.errorMessage === "string" ? o.errorMessage : null,
    generatedAt: typeof o.generatedAt === "string" ? o.generatedAt : null,
    generatedPrompt:
      typeof o.generatedPrompt === "string" ? o.generatedPrompt : null,
    generatedSpeakerModelId:
      typeof o.generatedSpeakerModelId === "string"
        ? o.generatedSpeakerModelId.trim() || null
        : null,
    generatedTargetMinutes:
      typeof o.generatedTargetMinutes === "number" &&
      Number.isFinite(o.generatedTargetMinutes)
        ? coerceMeditationTargetMinutes(o.generatedTargetMinutes)
        : null,
    coverImageKey:
      typeof o.coverImageKey === "string" && o.coverImageKey.trim()
        ? o.coverImageKey.trim()
        : null,
    coverImageUrl:
      typeof o.coverImageUrl === "string" && o.coverImageUrl.trim()
        ? o.coverImageUrl.trim()
        : null,
  };
}

function normalizeAdminProgram(raw: unknown): AdminProgram | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const id = typeof o.id === "string" ? o.id.trim() : "";
  if (!id) return null;
  const days = Array.isArray(o.days)
    ? o.days
        .map(normalizeAdminProgramDay)
        .filter((d): d is AdminProgramDay => Boolean(d))
    : [];
  let speakerModelId =
    typeof o.speakerModelId === "string" ? o.speakerModelId.trim() : "";
  if (!speakerModelId) {
    for (const d of days) {
      if (d.speakerModelId.trim()) {
        speakerModelId = d.speakerModelId.trim();
        break;
      }
    }
  }
  const prefs = coerceVoicePrefs({
    energy: o.preferredEnergy,
    pitch: o.preferredPitch,
    gender: o.preferredGender,
    accent: o.preferredAccent,
  });
  return {
    id,
    title: typeof o.title === "string" ? o.title : "Untitled program",
    description: typeof o.description === "string" ? o.description : "",
    published: o.published === true,
    speakerModelId,
    preferredEnergy: prefs.energy,
    preferredPitch: prefs.pitch,
    preferredGender: prefs.gender,
    preferredAccent: prefs.accent,
    sort: typeof o.sort === "number" && Number.isFinite(o.sort) ? o.sort : 0,
    days: days.map((d) =>
      speakerModelId ? { ...d, speakerModelId } : d,
    ),
    createdAt: typeof o.createdAt === "string" ? o.createdAt : "",
    updatedAt: typeof o.updatedAt === "string" ? o.updatedAt : "",
    coverImageKey:
      typeof o.coverImageKey === "string" && o.coverImageKey.trim()
        ? o.coverImageKey.trim()
        : null,
    coverImageUrl:
      typeof o.coverImageUrl === "string" && o.coverImageUrl.trim()
        ? o.coverImageUrl.trim()
        : null,
  };
}

export async function listAdminPrograms(): Promise<AdminProgram[]> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/programs`, {
    headers: medimadeApiAuthHeaders(),
  });
  const data = (await res.json()) as {
    programs?: unknown[];
    error?: string;
    detail?: string;
  };
  if (!res.ok) {
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
  return (data.programs ?? [])
    .map(normalizeAdminProgram)
    .filter((p): p is AdminProgram => Boolean(p));
}

/** Published programs for the Library Programs shelf (ready days only). */
export type LibraryProgramDay = {
  id: string;
  dayNumber: number;
  title: string;
  description: string;
  /** Details By Program create chat should gather to customise this session. */
  customizationIntake: string;
  targetMinutes: MeditationTargetMinutes;
  /** Measured voice-stem length; prefer over targetMinutes for display. */
  durationSeconds: number | null;
  audioUrl: string;
  audioKey: string;
  /** Music / composition bed mixed live under the voice stem. */
  backgroundMusicKey: string;
  coverImageUrl: string | null;
};

export type LibraryProgram = {
  id: string;
  title: string;
  description: string;
  sort: number;
  days: LibraryProgramDay[];
  coverImageUrl: string | null;
  speakerModelId: string;
  preferredEnergy: VoiceEnergy[];
  preferredPitch: VoicePitch | null;
  preferredGender: VoiceGender | null;
  preferredAccent: VoiceAccent | null;
};

function normalizeLibraryProgramDay(raw: unknown): LibraryProgramDay | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const id = typeof o.id === "string" ? o.id.trim() : "";
  const audioUrl = typeof o.audioUrl === "string" ? o.audioUrl.trim() : "";
  const audioKey = typeof o.audioKey === "string" ? o.audioKey.trim() : "";
  if (!id || !audioUrl || !audioKey) return null;
  return {
    id,
    dayNumber:
      typeof o.dayNumber === "number" && Number.isFinite(o.dayNumber)
        ? Math.max(1, Math.floor(o.dayNumber))
        : 1,
    title: typeof o.title === "string" ? o.title : "",
    description: typeof o.description === "string" ? o.description : "",
    customizationIntake:
      typeof o.customizationIntake === "string" ? o.customizationIntake : "",
    targetMinutes: coerceMeditationTargetMinutes(o.targetMinutes),
    durationSeconds:
      typeof o.durationSeconds === "number" &&
      Number.isFinite(o.durationSeconds) &&
      o.durationSeconds > 0
        ? o.durationSeconds
        : null,
    audioUrl,
    audioKey,
    backgroundMusicKey:
      typeof o.backgroundMusicKey === "string"
        ? o.backgroundMusicKey.trim()
        : typeof o.compositionKey === "string"
          ? o.compositionKey.trim()
          : "",
    coverImageUrl:
      typeof o.coverImageUrl === "string" && o.coverImageUrl.trim()
        ? o.coverImageUrl.trim()
        : null,
  };
}

function normalizeLibraryProgram(raw: unknown): LibraryProgram | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const id = typeof o.id === "string" ? o.id.trim() : "";
  if (!id) return null;
  const days = Array.isArray(o.days)
    ? o.days
        .map(normalizeLibraryProgramDay)
        .filter((d): d is LibraryProgramDay => Boolean(d))
    : [];
  const prefs = coerceVoicePrefs({
    energy: o.preferredEnergy,
    pitch: o.preferredPitch,
    gender: o.preferredGender,
    accent: o.preferredAccent,
  });
  return {
    id,
    title: typeof o.title === "string" ? o.title : "Untitled program",
    description: typeof o.description === "string" ? o.description : "",
    sort: typeof o.sort === "number" && Number.isFinite(o.sort) ? o.sort : 0,
    days,
    coverImageUrl:
      typeof o.coverImageUrl === "string" && o.coverImageUrl.trim()
        ? o.coverImageUrl.trim()
        : null,
    speakerModelId:
      typeof o.speakerModelId === "string" ? o.speakerModelId.trim() : "",
    preferredEnergy: prefs.energy,
    preferredPitch: prefs.pitch,
    preferredGender: prefs.gender,
    preferredAccent: prefs.accent,
  };
}

export async function listLibraryPrograms(): Promise<LibraryProgram[]> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/library/programs`);
  const data = (await res.json()) as {
    programs?: unknown[];
    error?: string;
    detail?: string;
  };
  if (!res.ok) {
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
  return (data.programs ?? [])
    .map(normalizeLibraryProgram)
    .filter((p): p is LibraryProgram => Boolean(p));
}

export async function saveAdminProgram(
  program: Partial<AdminProgram> & { id?: string },
): Promise<AdminProgram> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/programs`, {
    method: "PATCH",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify(program),
  });
  const data = (await res.json()) as {
    program?: unknown;
    error?: string;
    detail?: string;
  };
  if (!res.ok) {
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
  const saved = normalizeAdminProgram(data.program);
  if (!saved) throw new Error("Invalid program response");
  return saved;
}

export async function deleteAdminProgram(id: string): Promise<void> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/programs`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({ action: "delete", id }),
  });
  const data = (await res.json()) as { error?: string; detail?: string };
  if (!res.ok) {
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
}

async function postAdminProgramCoverAction(body: Record<string, unknown>): Promise<AdminProgram> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/programs`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify(body),
  });
  const data = (await res.json()) as {
    program?: unknown;
    error?: string;
    detail?: string;
  };
  if (!res.ok) {
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
  const saved = normalizeAdminProgram(data.program);
  if (!saved) throw new Error("Invalid program response");
  return saved;
}

export async function generateAdminProgramCover(params: {
  programId: string;
  dayId?: string | null;
  prompt?: string;
  model?: AdminImageModel;
}): Promise<AdminProgram> {
  return postAdminProgramCoverAction({
    action: "generate-cover",
    programId: params.programId,
    dayId: params.dayId ?? null,
    prompt: params.prompt ?? "",
    model: params.model ?? "gpt-image-2.5-flare",
  });
}

export async function uploadAdminProgramCover(params: {
  programId: string;
  dayId?: string | null;
  imageBase64: string;
  mimeType: string;
}): Promise<AdminProgram> {
  return postAdminProgramCoverAction({
    action: "upload-cover",
    programId: params.programId,
    dayId: params.dayId ?? null,
    imageBase64: params.imageBase64,
    mimeType: params.mimeType,
  });
}

export async function clearAdminProgramCover(params: {
  programId: string;
  dayId?: string | null;
}): Promise<AdminProgram> {
  return postAdminProgramCoverAction({
    action: "clear-cover",
    programId: params.programId,
    dayId: params.dayId ?? null,
  });
}

export type AdminBlogAudioStatus = "none" | "generating" | "ready" | "failed";

export type AdminBlogPost = {
  id: string;
  slug: string;
  title: string;
  subheader: string;
  excerpt: string;
  tags: string[];
  category: BlogCategory;
  series: string;
  part: number | null;
  /** Admin-only working notes — not returned on public blog APIs. */
  notes: string;
  body: string;
  published: boolean;
  /** App-related highlight (admin-assigned). */
  pinned: boolean;
  /** Curated top picks / personal favourites (admin-assigned). */
  topPicks: boolean;
  /** Up to 3 essays in the public “Start here” row. */
  startHere: boolean;
  coverImageUrl: string | null;
  coverImageKey: string | null;
  listenSlug: string | null;
  listenCardLabel: string;
  publishedAt: string | null;
  audioUrl: string | null;
  audioStatus: AdminBlogAudioStatus;
  audioError: string | null;
  audioGeneratedAt: string | null;
  audioProgress: string | null;
  audioStartedAt: string | null;
  audioTtsProvider: "fish" | "speechify" | null;
  createdAt: string;
  updatedAt: string;
};

export type AdminBlogSettings = {
  indexSummary: string;
  authorPhotoUrl: string | null;
  authorPhotoEnabled: boolean;
  updatedAt: string;
};

const DEFAULT_ADMIN_INDEX_SUMMARY = "Essays and updates from Consciously.";

function normalizeAdminBlogTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const tag = item.trim().replace(/\s+/g, " ").slice(0, 40);
    if (!tag) continue;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(tag);
    if (out.length >= 12) break;
  }
  return out;
}

function normalizeAdminBlogPost(raw: unknown): AdminBlogPost | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const id = typeof o.id === "string" ? o.id.trim() : "";
  const slug = typeof o.slug === "string" ? o.slug.trim() : "";
  const title = typeof o.title === "string" ? o.title.trim() : "";
  if (!id || !slug || !title) return null;
  return {
    id,
    slug,
    title,
    subheader: typeof o.subheader === "string" ? o.subheader : "",
    excerpt: typeof o.excerpt === "string" ? o.excerpt : "",
    tags: normalizeAdminBlogTags(o.tags),
    category: normalizeBlogCategory(o.category),
    series: typeof o.series === "string" ? o.series : "",
    part: (() => {
      const n =
        typeof o.part === "number" ? o.part : Number(String(o.part ?? "").trim());
      return Number.isFinite(n) && n >= 1 ? Math.round(n) : null;
    })(),
    notes: typeof o.notes === "string" ? o.notes : "",
    body: typeof o.body === "string" ? o.body : "",
    published: o.published === true,
    pinned: o.pinned === true,
    topPicks: o.topPicks === true,
    startHere:
      o.startHere === true || (o.startHere !== false && o.pinned === true),
    coverImageUrl:
      typeof o.coverImageUrl === "string" && o.coverImageUrl.trim()
        ? o.coverImageUrl.trim()
        : null,
    coverImageKey:
      typeof o.coverImageKey === "string" && o.coverImageKey.trim()
        ? o.coverImageKey.trim()
        : null,
    listenSlug:
      typeof o.listenSlug === "string" && o.listenSlug.trim()
        ? o.listenSlug.trim()
        : null,
    listenCardLabel:
      typeof o.listenCardLabel === "string" && o.listenCardLabel.trim()
        ? o.listenCardLabel.trim()
        : "From Listen",
    publishedAt:
      typeof o.publishedAt === "string" && o.publishedAt.trim()
        ? o.publishedAt.trim()
        : null,
    audioUrl:
      typeof o.audioUrl === "string" && o.audioUrl.trim()
        ? o.audioUrl.trim()
        : null,
    audioStatus:
      o.audioStatus === "generating" ||
      o.audioStatus === "ready" ||
      o.audioStatus === "failed"
        ? o.audioStatus
        : "none",
    audioError:
      typeof o.audioError === "string" && o.audioError.trim()
        ? o.audioError.trim()
        : null,
    audioGeneratedAt:
      typeof o.audioGeneratedAt === "string" && o.audioGeneratedAt.trim()
        ? o.audioGeneratedAt.trim()
        : null,
    audioProgress:
      typeof o.audioProgress === "string" && o.audioProgress.trim()
        ? o.audioProgress.trim()
        : null,
    audioStartedAt:
      typeof o.audioStartedAt === "string" && o.audioStartedAt.trim()
        ? o.audioStartedAt.trim()
        : null,
    audioTtsProvider:
      o.audioTtsProvider === "fish" || o.audioTtsProvider === "speechify"
        ? o.audioTtsProvider
        : null,
    createdAt: typeof o.createdAt === "string" ? o.createdAt : "",
    updatedAt: typeof o.updatedAt === "string" ? o.updatedAt : "",
  };
}

function normalizeAdminBlogSettings(raw: unknown): AdminBlogSettings {
  if (!raw || typeof raw !== "object") {
    return {
      indexSummary: DEFAULT_ADMIN_INDEX_SUMMARY,
      authorPhotoUrl: null,
      authorPhotoEnabled: false,
      updatedAt: "",
    };
  }
  const o = raw as Record<string, unknown>;
  const photo =
    typeof o.authorPhotoUrl === "string" && o.authorPhotoUrl.trim()
      ? o.authorPhotoUrl.trim()
      : null;
  return {
    indexSummary:
      typeof o.indexSummary === "string" && o.indexSummary.trim()
        ? o.indexSummary.trim()
        : DEFAULT_ADMIN_INDEX_SUMMARY,
    authorPhotoUrl: photo,
    authorPhotoEnabled: o.authorPhotoEnabled === true,
    updatedAt: typeof o.updatedAt === "string" ? o.updatedAt : "",
  };
}

export async function listAdminBlogPosts(): Promise<AdminBlogPost[]> {
  const { posts } = await fetchAdminBlog();
  return posts;
}

export async function fetchAdminBlog(): Promise<{
  posts: AdminBlogPost[];
  settings: AdminBlogSettings;
}> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/blog`, {
    headers: medimadeApiAuthHeaders(),
  });
  const data = (await res.json()) as {
    posts?: unknown[];
    settings?: unknown;
    error?: string;
    detail?: string;
  };
  if (!res.ok) {
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
  return {
    posts: (data.posts ?? [])
      .map(normalizeAdminBlogPost)
      .filter((p): p is AdminBlogPost => Boolean(p)),
    settings: normalizeAdminBlogSettings(data.settings),
  };
}

export async function saveAdminBlogSettings(
  settings: Pick<AdminBlogSettings, "indexSummary" | "authorPhotoEnabled">,
): Promise<AdminBlogSettings> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/blog`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({
      action: "saveSettings",
      indexSummary: settings.indexSummary,
      authorPhotoEnabled: settings.authorPhotoEnabled,
    }),
  });
  const data = (await res.json()) as {
    settings?: unknown;
    error?: string;
    detail?: string;
  };
  if (!res.ok) {
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
  if (!data.settings || typeof data.settings !== "object") {
    throw new Error(
      "Server did not save page intro — redeploy backend, then try again",
    );
  }
  return normalizeAdminBlogSettings(data.settings);
}

/** Upload an in-post image; returns a CDN URL for TipTap insertion. */
export async function uploadAdminBlogPostImage(params: {
  imageBase64: string;
  mimeType: string;
}): Promise<{ url: string }> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/blog`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({
      action: "uploadPostImage",
      imageBase64: params.imageBase64,
      mimeType: params.mimeType,
    }),
  });
  const data = (await res.json()) as {
    url?: unknown;
    error?: string;
    detail?: string;
  };
  if (!res.ok) {
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
  const url = typeof data.url === "string" ? data.url.trim() : "";
  if (!url) {
    throw new Error(
      "Server did not return an image URL — redeploy backend, then try again",
    );
  }
  return { url };
}

export type AdminBlogCoverOption = { url: string; key: string };

export type AdminBlogListenPreview = {
  slug: string;
  kind: string;
  title: string;
  description: string;
  listed: boolean;
  durationSec: number | null;
  coverImageUrl: string | null;
  audioUrl: string | null;
};

/**
 * Write or revise the cover image prompt (Haiku) without generating images.
 * Pass `previousPrompt` + `revisionNotes` to iterate on an existing prompt.
 */
export async function generateAdminBlogCoverPrompt(params: {
  title?: string;
  subheader?: string;
  /** Full essay plain text — used to summarise the whole piece for the cover prompt. */
  bodyText?: string;
  /** @deprecated Prefer bodyText; kept for older clients. */
  opening?: string;
  /** Current prompt to revise (with revisionNotes). */
  previousPrompt?: string;
  /** What to change about the previous prompt. */
  revisionNotes?: string;
}): Promise<{ prompt: string }> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/blog`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({
      action: "generateCoverPrompt",
      title: params.title,
      subheader: params.subheader,
      bodyText: params.bodyText,
      opening: params.opening,
      previousPrompt: params.previousPrompt,
      revisionNotes: params.revisionNotes,
    }),
  });
  let data: { prompt?: unknown; error?: string; detail?: string } = {};
  try {
    data = (await res.json()) as typeof data;
  } catch {
    /* non-JSON */
  }
  if (!res.ok) {
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
  const prompt = typeof data.prompt === "string" ? data.prompt.trim() : "";
  if (!prompt) throw new Error("No cover prompt came back");
  return { prompt };
}

/**
 * Generate Nano Banana Pro 16:9 cover option(s) for a Read essay.
 * Prefer `count: 1` (default) — API Gateway times out around 30s, so a batch
 * of several images in one call usually never reaches the browser.
 */
export async function generateAdminBlogCoverOptions(params: {
  prompt?: string;
  title?: string;
  subheader?: string;
  /** Full essay plain text — used to summarise the whole piece for the cover prompt. */
  bodyText?: string;
  /** @deprecated Prefer bodyText; kept for older clients. */
  opening?: string;
  count?: number;
}): Promise<{ prompt: string; options: AdminBlogCoverOption[] }> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/blog`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({
      action: "generateCoverOptions",
      prompt: params.prompt,
      title: params.title,
      subheader: params.subheader,
      bodyText: params.bodyText,
      opening: params.opening,
      count: params.count ?? 1,
    }),
  });
  let data: {
    prompt?: unknown;
    options?: unknown;
    error?: string;
    detail?: string;
  } = {};
  try {
    data = (await res.json()) as typeof data;
  } catch {
    /* non-JSON (e.g. API Gateway HTML timeout page) */
  }
  if (!res.ok) {
    if (res.status === 503 || res.status === 504 || res.status === 502) {
      throw new Error(
        "Cover generation timed out. Try again — each cover is generated separately.",
      );
    }
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
  const options = Array.isArray(data.options)
    ? data.options
        .map((raw) => {
          if (!raw || typeof raw !== "object") return null;
          const o = raw as Record<string, unknown>;
          const url = typeof o.url === "string" ? o.url.trim() : "";
          const key = typeof o.key === "string" ? o.key.trim() : "";
          return url && key ? { url, key } : null;
        })
        .filter((x): x is AdminBlogCoverOption => Boolean(x))
    : [];
  return {
    prompt: typeof data.prompt === "string" ? data.prompt : "",
    options,
  };
}

export async function uploadAdminBlogCoverImage(params: {
  imageBase64: string;
  mimeType: string;
}): Promise<AdminBlogCoverOption> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/blog`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({
      action: "uploadCoverImage",
      imageBase64: params.imageBase64,
      mimeType: params.mimeType,
    }),
  });
  const data = (await res.json()) as {
    url?: unknown;
    key?: unknown;
    error?: string;
    detail?: string;
  };
  if (!res.ok) {
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
  const url = typeof data.url === "string" ? data.url.trim() : "";
  const key = typeof data.key === "string" ? data.key.trim() : "";
  if (!url || !key) throw new Error("Server did not return a cover URL");
  return { url, key };
}

export async function resolveAdminBlogListenSlug(
  slugOrUrl: string,
): Promise<{
  status: "ok" | "unlisted" | "revoked" | "missing";
  item?: AdminBlogListenPreview;
  warning?: string;
  error?: string;
}> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/blog`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({
      action: "resolveListenSlug",
      slug: slugOrUrl,
    }),
  });
  const data = (await res.json()) as {
    status?: unknown;
    item?: unknown;
    warning?: unknown;
    error?: unknown;
    detail?: string;
  };
  const status =
    data.status === "ok" ||
    data.status === "unlisted" ||
    data.status === "revoked" ||
    data.status === "missing"
      ? data.status
      : res.status === 410
        ? "revoked"
        : res.status === 404
          ? "missing"
          : "missing";
  let item: AdminBlogListenPreview | undefined;
  if (data.item && typeof data.item === "object") {
    const o = data.item as Record<string, unknown>;
    const slug = typeof o.slug === "string" ? o.slug.trim() : "";
    const title = typeof o.title === "string" ? o.title.trim() : "";
    if (slug && title) {
      item = {
        slug,
        kind: typeof o.kind === "string" ? o.kind : "meditation",
        title,
        description:
          typeof o.description === "string" ? o.description.trim() : "",
        listed: o.listed === true,
        durationSec:
          typeof o.durationSec === "number" && Number.isFinite(o.durationSec)
            ? o.durationSec
            : null,
        coverImageUrl:
          typeof o.coverImageUrl === "string" && o.coverImageUrl.trim()
            ? o.coverImageUrl.trim()
            : null,
        audioUrl:
          typeof o.audioUrl === "string" && o.audioUrl.trim()
            ? o.audioUrl.trim()
            : null,
      };
    }
  }
  return {
    status,
    item,
    warning: typeof data.warning === "string" ? data.warning : undefined,
    error:
      typeof data.error === "string"
        ? data.error
        : typeof data.detail === "string"
          ? data.detail
          : undefined,
  };
}

/** Upload author photo for the Read index (JPEG/PNG/WebP, compressed client-side). */
export async function uploadAdminBlogAuthorPhoto(params: {
  imageBase64: string;
  mimeType: string;
}): Promise<AdminBlogSettings> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/blog`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({
      action: "uploadAuthorPhoto",
      imageBase64: params.imageBase64,
      mimeType: params.mimeType,
    }),
  });
  const data = (await res.json()) as {
    settings?: unknown;
    error?: string;
    detail?: string;
  };
  if (!res.ok) {
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
  if (!data.settings || typeof data.settings !== "object") {
    throw new Error(
      "Server did not save author photo — redeploy backend, then try again",
    );
  }
  return normalizeAdminBlogSettings(data.settings);
}

export async function clearAdminBlogAuthorPhoto(): Promise<AdminBlogSettings> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/blog`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({ action: "clearAuthorPhoto" }),
  });
  const data = (await res.json()) as {
    settings?: unknown;
    error?: string;
    detail?: string;
  };
  if (!res.ok) {
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
  if (!data.settings || typeof data.settings !== "object") {
    throw new Error(
      "Server did not clear author photo — redeploy backend, then try again",
    );
  }
  return normalizeAdminBlogSettings(data.settings);
}

export async function saveAdminBlogPost(
  post: Partial<AdminBlogPost> & { id?: string },
): Promise<AdminBlogPost> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/blog`, {
    method: "PATCH",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify(post),
  });
  const data = (await res.json()) as {
    post?: unknown;
    error?: string;
    detail?: string;
  };
  if (!res.ok) {
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
  const saved = normalizeAdminBlogPost(data.post);
  if (!saved) throw new Error("Invalid blog post response");
  return saved;
}

export type AdminListenPreview = {
  slotId: string;
  ownerPk: string;
  ownerSk: string;
  kind: "meditation" | "story";
  sort: number;
  published: boolean;
  title: string;
  description: string;
  /** Hand-written “Made from” line on /listen. */
  promptLine: string | null;
  /** Who this example was for (e.g. Meditation for Bob). */
  exampleFor: string | null;
  style: string | null;
  durationSec: number | null;
  coverImageUrl: string | null;
  audioUrl: string | null;
  listenSlug: string | null;
  href: string | null;
  missing: boolean;
};

export type AdminListenState = {
  includeCommunity: boolean;
  previews: AdminListenPreview[];
};

function normalizeAdminListenPreview(raw: unknown): AdminListenPreview | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const slotId = typeof o.slotId === "string" ? o.slotId.trim() : "";
  const ownerPk = typeof o.ownerPk === "string" ? o.ownerPk.trim() : "";
  const ownerSk = typeof o.ownerSk === "string" ? o.ownerSk.trim() : "";
  if (!slotId || !ownerPk || !ownerSk) return null;
  return {
    slotId,
    ownerPk,
    ownerSk,
    kind: o.kind === "story" ? "story" : "meditation",
    sort: typeof o.sort === "number" ? o.sort : 0,
    published: o.published !== false,
    title: typeof o.title === "string" ? o.title : "Untitled",
    description: typeof o.description === "string" ? o.description : "",
    promptLine:
      typeof o.promptLine === "string" && o.promptLine.trim()
        ? o.promptLine.trim()
        : null,
    exampleFor:
      typeof o.exampleFor === "string" && o.exampleFor.trim()
        ? o.exampleFor.trim()
        : null,
    style: typeof o.style === "string" ? o.style : null,
    durationSec:
      typeof o.durationSec === "number" && Number.isFinite(o.durationSec)
        ? o.durationSec
        : null,
    coverImageUrl:
      typeof o.coverImageUrl === "string" ? o.coverImageUrl : null,
    audioUrl: typeof o.audioUrl === "string" ? o.audioUrl : null,
    listenSlug: typeof o.listenSlug === "string" ? o.listenSlug : null,
    href: typeof o.href === "string" ? o.href : null,
    missing: o.missing === true,
  };
}

function normalizeAdminListenState(data: {
  includeCommunity?: unknown;
  previews?: unknown;
}): AdminListenState {
  const previews = Array.isArray(data.previews)
    ? data.previews
        .map(normalizeAdminListenPreview)
        .filter((p): p is AdminListenPreview => Boolean(p))
        .sort((a, b) => a.sort - b.sort)
    : [];
  return {
    includeCommunity: data.includeCommunity === true,
    previews,
  };
}

export async function fetchAdminListen(): Promise<AdminListenState> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/listen`, {
    headers: medimadeApiAuthHeaders(),
  });
  const data = (await res.json()) as {
    includeCommunity?: unknown;
    previews?: unknown;
    error?: string;
    detail?: string;
  };
  if (!res.ok) {
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
  return normalizeAdminListenState(data);
}

async function postAdminListen(
  body: Record<string, unknown>,
): Promise<AdminListenState> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/listen`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify(body),
  });
  const data = (await res.json()) as {
    includeCommunity?: unknown;
    previews?: unknown;
    error?: string;
    detail?: string;
  };
  if (!res.ok) {
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
  return normalizeAdminListenState(data);
}

export async function pinAdminListenItem(params: {
  ref: string;
  kind?: "meditation" | "story";
  /** Hand-written “Made from” line shown on /listen. */
  promptLine?: string;
}): Promise<AdminListenState> {
  return postAdminListen({
    action: "pin",
    ref: params.ref,
    ...(params.kind ? { kind: params.kind } : {}),
    ...(params.promptLine != null ? { promptLine: params.promptLine } : {}),
  });
}

export async function setAdminListenPromptLine(
  slotId: string,
  promptLine: string,
): Promise<AdminListenState> {
  return postAdminListen({ action: "setPromptLine", slotId, promptLine });
}

export async function setAdminListenExampleFor(
  slotId: string,
  exampleFor: string,
): Promise<AdminListenState> {
  return postAdminListen({ action: "setExampleFor", slotId, exampleFor });
}

/** Mark a library meditation as a /listen example (admin; max 6 meditations). */
export async function setAdminListenAsExample(params: {
  sk: string;
  s3Key?: string;
  kind?: "meditation" | "story";
  asHouse?: boolean;
}): Promise<AdminListenState & { isExample?: boolean }> {
  return postAdminListen({
    action: "setAsExample",
    sk: params.sk,
    ...(params.s3Key ? { s3Key: params.s3Key } : {}),
    ...(params.kind ? { kind: params.kind } : {}),
    ...(params.asHouse ? { asHouse: true } : {}),
  }) as Promise<AdminListenState & { isExample?: boolean }>;
}

export async function unsetAdminListenAsExample(params: {
  sk: string;
  s3Key?: string;
  asHouse?: boolean;
}): Promise<AdminListenState & { isExample?: boolean }> {
  return postAdminListen({
    action: "unsetAsExample",
    sk: params.sk,
    ...(params.s3Key ? { s3Key: params.s3Key } : {}),
    ...(params.asHouse ? { asHouse: true } : {}),
  }) as Promise<AdminListenState & { isExample?: boolean }>;
}

export async function unpinAdminListenSlot(
  slotId: string,
): Promise<AdminListenState> {
  return postAdminListen({ action: "unpin", slotId });
}

export async function moveAdminListenSlot(
  slotId: string,
  dir: "up" | "down",
): Promise<AdminListenState> {
  return postAdminListen({ action: "move", slotId, dir });
}

export async function setAdminListenSlotPublished(
  slotId: string,
  published: boolean,
): Promise<AdminListenState> {
  return postAdminListen({ action: "setPublished", slotId, published });
}

export async function setAdminListenIncludeCommunity(
  includeCommunity: boolean,
): Promise<AdminListenState> {
  return postAdminListen({ action: "setIncludeCommunity", includeCommunity });
}

export async function generateAdminBlogAudio(
  id: string,
  ttsProvider: "fish" | "speechify" = "speechify",
): Promise<AdminBlogPost> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("NEXT_PUBLIC_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/blog`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({ action: "generateAudio", id, ttsProvider }),
  });
  const data = (await res.json()) as {
    post?: unknown;
    error?: string;
    detail?: string;
  };
  if (!res.ok) {
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
  const saved = normalizeAdminBlogPost(data.post);
  if (!saved) throw new Error("Invalid blog post response");
  return saved;
}

export async function deleteAdminBlogPost(id: string): Promise<void> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/blog`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({ action: "delete", id }),
  });
  const data = (await res.json()) as { error?: string; detail?: string };
  if (!res.ok) {
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
}

// ---------------------------------------------------------------------------
// Guides (database-backed Meditate / Journal / Manifest guides)
// ---------------------------------------------------------------------------

export type GuideArea = "meditate" | "journal" | "manifest" | "heal";
/** Manifest guides only: what the practice card does. */
export type GuidePracticeAction = "lifeArea" | "create";
export type GuideStatus = "draft" | "published";

export type AdminGuide = {
  id: string;
  area: GuideArea;
  title: string;
  slug: string;
  summary: string;
  category: string;
  coverImageUrl: string | null;
  body: string;
  practiceBrief: string;
  /** Only meaningful when `area` is manifest. */
  practiceAction: GuidePracticeAction | null;
  status: GuideStatus;
  order: number;
  readMinutes: number;
  createdAt: string;
  updatedAt: string;
  helpfulYes: number;
  helpfulNo: number;
};

/** Writable subset sent to PATCH /admin/guides (id omitted for new guides). */
export type AdminGuideInput = Partial<
  Pick<
    AdminGuide,
    | "area"
    | "title"
    | "slug"
    | "summary"
    | "category"
    | "coverImageUrl"
    | "body"
    | "practiceBrief"
    | "practiceAction"
    | "status"
    | "order"
  >
> & { id?: string };

/** Seed payload for POST /admin/guides `seedStatic`. */
export type AdminGuideSeed = AdminGuideInput & {
  area: GuideArea;
  title: string;
};

export type PublicGuideListItem = {
  id: string;
  area: GuideArea;
  slug: string;
  title: string;
  summary: string;
  category: string;
  coverImageUrl: string | null;
  practiceBrief: string;
  practiceAction: GuidePracticeAction | null;
  readMinutes: number;
  order: number;
  updatedAt: string;
};

export type PublicGuide = PublicGuideListItem & {
  body: string;
  status: GuideStatus;
  createdAt: string;
  helpfulYes: number;
  helpfulNo: number;
};

function guideStr(v: unknown): string {
  return typeof v === "string" ? v : "";
}

function guideInt(v: unknown): number {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? Math.round(n) : 0;
}

function normalizeGuideListItem(raw: unknown): PublicGuideListItem | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const id = guideStr(o.id).trim();
  const slug = guideStr(o.slug).trim();
  const title = guideStr(o.title).trim();
  if (!id || !slug || !title) return null;
  if (
    o.area !== "meditate" &&
    o.area !== "journal" &&
    o.area !== "manifest" &&
    o.area !== "heal"
  ) {
    return null;
  }
  const cover = guideStr(o.coverImageUrl).trim();
  return {
    id,
    area: o.area,
    slug,
    title,
    summary: guideStr(o.summary),
    category: guideStr(o.category),
    coverImageUrl: cover || null,
    practiceBrief: guideStr(o.practiceBrief),
    practiceAction:
      o.area !== "manifest"
        ? null
        : o.practiceAction === "create"
          ? "create"
          : "lifeArea",
    readMinutes: Math.max(1, guideInt(o.readMinutes)),
    order: guideInt(o.order),
    updatedAt: guideStr(o.updatedAt),
  };
}

function normalizePublicGuide(raw: unknown): PublicGuide | null {
  const base = normalizeGuideListItem(raw);
  if (!base) return null;
  const o = raw as Record<string, unknown>;
  return {
    ...base,
    body: guideStr(o.body),
    status: o.status === "published" ? "published" : "draft",
    createdAt: guideStr(o.createdAt),
    helpfulYes: Math.max(0, guideInt(o.helpfulYes)),
    helpfulNo: Math.max(0, guideInt(o.helpfulNo)),
  };
}

function normalizeAdminGuide(raw: unknown): AdminGuide | null {
  const pub = normalizePublicGuide(raw);
  if (!pub) return null;
  const o = raw as Record<string, unknown>;
  return {
    id: pub.id,
    area: pub.area,
    title: pub.title,
    slug: pub.slug,
    summary: pub.summary,
    category: pub.category,
    coverImageUrl: pub.coverImageUrl,
    body: pub.body,
    practiceBrief: pub.practiceBrief,
    practiceAction: pub.practiceAction,
    status: o.status === "published" ? "published" : "draft",
    order: pub.order,
    readMinutes: pub.readMinutes,
    createdAt: pub.createdAt,
    updatedAt: pub.updatedAt,
    helpfulYes: pub.helpfulYes,
    helpfulNo: pub.helpfulNo,
  };
}

function guideApiError(
  data: { error?: string; detail?: string },
  res: Response,
): Error {
  return new Error(data.detail ?? data.error ?? res.statusText);
}

function requireGuideApiBase(): string {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  return base;
}

async function postAdminGuides(
  payload: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const base = requireGuideApiBase();
  const res = await medimadeFetch(`${base}/admin/guides`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as Record<string, unknown> & {
    error?: string;
    detail?: string;
  };
  if (!res.ok) throw guideApiError(data, res);
  return data;
}

function normalizeAdminGuideList(raw: unknown): AdminGuide[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map(normalizeAdminGuide)
    .filter((g): g is AdminGuide => Boolean(g));
}

export async function fetchAdminGuides(): Promise<AdminGuide[]> {
  const base = requireGuideApiBase();
  const res = await medimadeFetch(`${base}/admin/guides`, {
    headers: medimadeApiAuthHeaders(),
  });
  const data = (await res.json()) as {
    guides?: unknown;
    error?: string;
    detail?: string;
  };
  if (!res.ok) throw guideApiError(data, res);
  return normalizeAdminGuideList(data.guides);
}

export async function saveAdminGuide(
  guide: AdminGuideInput,
): Promise<AdminGuide> {
  const base = requireGuideApiBase();
  const res = await medimadeFetch(`${base}/admin/guides`, {
    method: "PATCH",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify(guide),
  });
  const data = (await res.json()) as {
    guide?: unknown;
    error?: string;
    detail?: string;
  };
  if (!res.ok) throw guideApiError(data, res);
  const saved = normalizeAdminGuide(data.guide);
  if (!saved) throw new Error("Invalid guide response");
  return saved;
}

export async function deleteAdminGuide(id: string): Promise<void> {
  await postAdminGuides({ action: "delete", id });
}

/** Upload a guide cover; returns the CDN URL (then save via `coverImageUrl`). */
export async function uploadAdminGuideCover(params: {
  imageBase64: string;
  mimeType: string;
}): Promise<{ url: string }> {
  const data = await postAdminGuides({
    action: "uploadCover",
    imageBase64: params.imageBase64,
    mimeType: params.mimeType,
  });
  const url = typeof data.url === "string" ? data.url.trim() : "";
  if (!url) {
    throw new Error(
      "Server did not return an image URL — redeploy backend, then try again",
    );
  }
  return { url };
}

/** Draw a guide cover from its title. Save the guide to keep the returned URL. */
export async function generateAdminGuideCover(params: {
  title: string;
  summary?: string;
  category?: string;
  direction?: string;
}): Promise<{ url: string }> {
  const data = await postAdminGuides({
    action: "generateCover",
    title: params.title,
    summary: params.summary ?? "",
    category: params.category ?? "",
    direction: params.direction ?? "",
  });
  const url = typeof data.url === "string" ? data.url.trim() : "";
  if (!url) {
    throw new Error(
      "Server did not return an image URL — redeploy backend, then try again",
    );
  }
  return { url };
}

export async function reorderAdminGuides(ids: string[]): Promise<AdminGuide[]> {
  const data = await postAdminGuides({ action: "reorder", ids });
  return normalizeAdminGuideList(data.guides);
}

export async function seedAdminGuides(
  guides: AdminGuideSeed[],
  opts?: { upsert?: boolean },
): Promise<{ seeded: number; guides: AdminGuide[] }> {
  const data = await postAdminGuides({
    action: "seedStatic",
    guides,
    upsert: opts?.upsert === true,
  });
  return {
    seeded: guideInt(data.seeded),
    guides: normalizeAdminGuideList(data.guides),
  };
}

export async function fetchPublicGuides(
  area?: GuideArea,
): Promise<PublicGuideListItem[]> {
  const base = requireGuideApiBase();
  const qs = area ? `?area=${encodeURIComponent(area)}` : "";
  const res = await medimadeFetch(`${base}/public/guides${qs}`);
  const data = (await res.json()) as {
    guides?: unknown;
    error?: string;
    detail?: string;
  };
  if (!res.ok) throw guideApiError(data, res);
  if (!Array.isArray(data.guides)) return [];
  return data.guides
    .map(normalizeGuideListItem)
    .filter((g): g is PublicGuideListItem => Boolean(g));
}

/** Returns null when the guide doesn't exist (or isn't published). */
export async function fetchPublicGuide(
  area: GuideArea,
  slug: string,
): Promise<PublicGuide | null> {
  const base = requireGuideApiBase();
  const res = await medimadeFetch(
    `${base}/public/guides/${encodeURIComponent(area)}/${encodeURIComponent(slug)}`,
  );
  if (res.status === 404) return null;
  const data = (await res.json()) as {
    guide?: unknown;
    error?: string;
    detail?: string;
  };
  if (!res.ok) throw guideApiError(data, res);
  return normalizePublicGuide(data.guide);
}

export async function votePublicGuideHelpful(
  area: GuideArea,
  slug: string,
  vote: "yes" | "no",
): Promise<{ helpfulYes: number; helpfulNo: number }> {
  const base = requireGuideApiBase();
  const res = await medimadeFetch(
    `${base}/public/guides/${encodeURIComponent(area)}/${encodeURIComponent(slug)}/helpful`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ vote }),
    },
  );
  const data = (await res.json()) as {
    helpfulYes?: unknown;
    helpfulNo?: unknown;
    error?: string;
    detail?: string;
  };
  if (!res.ok) throw guideApiError(data, res);
  return {
    helpfulYes: Math.max(0, guideInt(data.helpfulYes)),
    helpfulNo: Math.max(0, guideInt(data.helpfulNo)),
  };
}

/** LLM ~50-word blurb from a program day one-shot prompt. */
export async function generateAdminProgramDayDescription(params: {
  prompt: string;
  title?: string;
  programTitle?: string;
}): Promise<string> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/admin/programs`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({
      action: "describe-day",
      prompt: params.prompt,
      title: params.title ?? "",
      programTitle: params.programTitle ?? "",
    }),
  });
  const data = (await res.json()) as {
    description?: string;
    error?: string;
    detail?: string;
  };
  if (!res.ok) {
    throw new Error(data.detail ?? data.error ?? res.statusText);
  }
  const description = typeof data.description === "string" ? data.description.trim() : "";
  if (!description) throw new Error("No description returned");
  return description;
}

/** Treat day descriptions shorter than this as missing (auto-generate). */
export const PROGRAM_DAY_DESCRIPTION_MIN_CHARS = 100;

const BG_AUDIO_CACHE_KEY = "mm_bg_audio_list_v8";

type BgAudioClientCache = {
  version: string;
  data: BackgroundAudioByCategory;
};

let bgAudioMemory: BgAudioClientCache | null = null;
let bgAudioInflight: Promise<BackgroundAudioByCategory> | null = null;
const preloadedCoverUrls = new Set<string>();

function readBgAudioLocalCache(): BgAudioClientCache | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(BG_AUDIO_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<BgAudioClientCache>;
    if (
      typeof parsed.version !== "string" ||
      !parsed.version.trim() ||
      !parsed.data ||
      typeof parsed.data !== "object"
    ) {
      return null;
    }
    return {
      version: parsed.version.trim(),
      data: parsed.data as BackgroundAudioByCategory,
    };
  } catch {
    return null;
  }
}

function writeBgAudioLocalCache(entry: BgAudioClientCache): void {
  bgAudioMemory = entry;
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(BG_AUDIO_CACHE_KEY, JSON.stringify(entry));
  } catch {
    /* quota / private mode */
  }
}

/** Sync peek of memory/localStorage catalog — for first-paint hydration. */
export function peekBackgroundAudioCache(): BackgroundAudioByCategory | null {
  if (bgAudioMemory) return bgAudioMemory.data;
  const local = readBgAudioLocalCache();
  if (local) {
    bgAudioMemory = local;
    return local.data;
  }
  return null;
}

/** Warm the browser HTTP cache for composition cover thumbs/fulls. */
export function preloadBackgroundAudioCoverImages(
  data: BackgroundAudioByCategory,
  limit = 80,
): void {
  if (typeof window === "undefined") return;
  const urls: string[] = [];
  for (const item of data.compositions ?? []) {
    const u = (item.coverImageThumbUrl || item.coverImageUrl || "").trim();
    if (u) urls.push(u);
  }
  for (const item of [
    ...(data.music ?? []),
    ...(data.nature ?? []),
    ...(data.drums ?? []),
    ...(data.noise ?? []),
  ]) {
    const u = (item.coverImageThumbUrl || item.coverImageUrl || "").trim();
    if (u) urls.push(u);
  }
  let n = 0;
  for (const url of urls) {
    if (preloadedCoverUrls.has(url)) continue;
    preloadedCoverUrls.add(url);
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    n += 1;
    if (n >= limit) break;
  }
}

/** Drop client-side soundscape/mixer catalog cache (call after admin catalog edits). */
export function invalidateBackgroundAudioClientCache(): void {
  bgAudioMemory = null;
  bgAudioInflight = null;
  preloadedCoverUrls.clear();
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(BG_AUDIO_CACHE_KEY);
  } catch {
    /* ignore */
  }
}

function parseBackgroundAudioPayload(
  data: {
    baseUrl?: string;
    nature?: BackgroundAudioItem[];
    ambience?: BackgroundAudioItem[];
    music?: BackgroundAudioItem[];
    compositions?: BackgroundAudioItem[];
    drums?: BackgroundAudioItem[];
    noise?: BackgroundAudioItem[];
    factoryMixes?: unknown[];
    compositionTagTypes?: unknown[];
  },
): BackgroundAudioByCategory {
  const withTags = (items: BackgroundAudioItem[] | undefined): BackgroundAudioItem[] =>
    (items ?? []).map((item) => {
      const tags = Array.isArray(item.tags)
        ? item.tags
            .filter((t): t is string => typeof t === "string")
            .map((t) => t.trim().toLowerCase())
            .filter(Boolean)
        : [];
      const customPackName =
        typeof item.customPackName === "string" && item.customPackName.trim()
          ? item.customPackName.trim().slice(0, 48)
          : null;
      const composerRaw =
        typeof item.composer === "string" ? item.composer.trim() : "";
      const composer = (COMPOSITION_COMPOSERS as readonly string[]).includes(
        composerRaw,
      )
        ? (composerRaw as CompositionComposer)
        : undefined;
      const hzRaw = (item as { binauralHz?: unknown }).binauralHz;
      const hzNum =
        typeof hzRaw === "number"
          ? hzRaw
          : typeof hzRaw === "string"
            ? Number(hzRaw.trim())
            : NaN;
      const binauralHz =
        Number.isFinite(hzNum) && hzNum > 0 ? hzNum : null;
      const cropRaw = (item as { coverWideCropY?: unknown }).coverWideCropY;
      const cropNum =
        typeof cropRaw === "number"
          ? cropRaw
          : typeof cropRaw === "string"
            ? Number(cropRaw.trim())
            : NaN;
      const coverWideCropY = Number.isFinite(cropNum)
        ? Math.min(100, Math.max(0, Math.round(cropNum)))
        : undefined;
      const updatedRaw = (item as { updatedAt?: unknown }).updatedAt;
      const updatedAt =
        typeof updatedRaw === "string" && updatedRaw.trim()
          ? updatedRaw.trim()
          : null;
      return {
        ...item,
        tags: tags.length > 0 ? tags : undefined,
        binauralHz,
        adminFavourite: item.adminFavourite === true ? true : undefined,
        customPackName: customPackName || undefined,
        ...(composer ? { composer } : {}),
        ...(coverWideCropY != null ? { coverWideCropY } : {}),
        ...(updatedAt ? { updatedAt } : {}),
      };
    });
  const compositionTagTypes: AdminCompositionTagType[] = [];
  for (const raw of data.compositionTagTypes ?? []) {
    const t = parseAdminCompositionTagType(raw);
    if (t) compositionTagTypes.push(t);
  }
  compositionTagTypes.sort(
    (a, b) => a.sort - b.sort || a.label.localeCompare(b.label),
  );
  return {
    baseUrl: data.baseUrl,
    nature: withTags(data.ambience ?? data.nature),
    music: withTags(data.music),
    compositions: withTags(data.compositions),
    drums: withTags(data.drums),
    noise: withTags(data.noise),
    factoryMixes: Array.isArray(data.factoryMixes)
      ? data.factoryMixes
          .map(normalizeFactoryPreset)
          .filter((x): x is MixerFactoryPreset => Boolean(x))
      : undefined,
    compositionTagTypes:
      compositionTagTypes.length > 0
        ? compositionTagTypes
        : DEFAULT_COMPOSITION_TAG_TYPES,
  };
}

export async function listBackgroundAudio(opts?: {
  /** Bypass client + server caches. */
  refresh?: boolean;
}): Promise<BackgroundAudioByCategory> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const refresh = opts?.refresh === true;

  if (!refresh && bgAudioInflight) return bgAudioInflight;

  const cachedVersion = refresh
    ? null
    : bgAudioMemory?.version ?? readBgAudioLocalCache()?.version ?? null;

  // Always revalidate against the server (ETag / cacheVersion). A warm
  // memory hit used to skip the network entirely, so factory-mix edits
  // stayed invisible for the rest of the SPA session.
  if (!refresh && cachedVersion && bgAudioMemory) {
    preloadBackgroundAudioCoverImages(bgAudioMemory.data);
  } else if (!refresh && !bgAudioMemory) {
    const local = readBgAudioLocalCache();
    if (local) {
      bgAudioMemory = local;
      preloadBackgroundAudioCoverImages(local.data);
    }
  }

  const run = fetchBackgroundAudioNetwork(base, cachedVersion, refresh).catch(
    (err) => {
      // Offline / transient failure — serve last known catalog if we have one.
      if (!refresh && bgAudioMemory) return bgAudioMemory.data;
      throw err;
    },
  );
  if (!refresh) bgAudioInflight = run;
  try {
    return await run;
  } finally {
    if (bgAudioInflight === run) bgAudioInflight = null;
  }
}

async function fetchBackgroundAudioNetwork(
  base: string,
  ifNoneMatch: string | null,
  refresh = false,
): Promise<BackgroundAudioByCategory> {
  const url = refresh
    ? `${base}/media/background-audio?refresh=1`
    : `${base}/media/background-audio`;
  const headers: Record<string, string> = {};
  if (ifNoneMatch && !refresh) {
    headers["If-None-Match"] = `"${ifNoneMatch}"`;
  }
  const res = await medimadeFetch(url, {
    cache: "no-store",
    headers,
  });

  if (res.status === 304 && ifNoneMatch) {
    const hit =
      bgAudioMemory?.version === ifNoneMatch
        ? bgAudioMemory
        : readBgAudioLocalCache();
    if (hit && hit.version === ifNoneMatch) {
      bgAudioMemory = hit;
      return hit.data;
    }
    // Stale If-None-Match with no local body — force a full fetch.
    const retry = await medimadeFetch(`${base}/media/background-audio?refresh=1`, {
      cache: "no-store",
    });
    const retryData = (await retry.json()) as {
      baseUrl?: string;
      nature?: BackgroundAudioItem[];
      ambience?: BackgroundAudioItem[];
      music?: BackgroundAudioItem[];
      compositions?: BackgroundAudioItem[];
      drums?: BackgroundAudioItem[];
      noise?: BackgroundAudioItem[];
      factoryMixes?: unknown[];
      cacheVersion?: string;
      error?: string;
      detail?: string;
    };
    if (!retry.ok) {
      throw new Error(retryData.detail ?? retryData.error ?? retry.statusText);
    }
    const parsedRetry = parseBackgroundAudioPayload(retryData);
    const version =
      (typeof retryData.cacheVersion === "string" &&
        retryData.cacheVersion.trim()) ||
      new Date().toISOString();
    writeBgAudioLocalCache({ version, data: parsedRetry });
    preloadBackgroundAudioCoverImages(parsedRetry);
    return parsedRetry;
  }

  const data = (await res.json()) as {
    baseUrl?: string;
    nature?: BackgroundAudioItem[];
    ambience?: BackgroundAudioItem[];
    music?: BackgroundAudioItem[];
    compositions?: BackgroundAudioItem[];
    drums?: BackgroundAudioItem[];
    noise?: BackgroundAudioItem[];
    items?: BackgroundAudioItem[];
    factoryMixes?: unknown[];
    cacheVersion?: string;
    error?: string;
    detail?: string;
  };
  if (!res.ok) {
    const msg = data.detail ?? data.error ?? res.statusText;
    throw new Error(msg);
  }
  const parsed = parseBackgroundAudioPayload(data);
  const etag = (res.headers.get("ETag") || "")
    .trim()
    .replace(/^W\//, "")
    .replace(/^"|"$/g, "");
  const version =
    (typeof data.cacheVersion === "string" && data.cacheVersion.trim()) ||
    etag ||
    new Date().toISOString();
  writeBgAudioLocalCache({ version, data: parsed });
  preloadBackgroundAudioCoverImages(parsed);
  return parsed;
}

/**
 * Library badge line: preset `meditationType` first; omit placeholder style "General"
 * so journal-mode rows show the inferred category (e.g. Breath-led), not "General".
 */
export function libraryMeditationCategoryLabel(m: {
  meditationType: string | null;
  meditationStyle: string | null;
}): string {
  const type = m.meditationType?.trim() ?? "";
  const rawStyle = m.meditationStyle?.trim() ?? "";
  const styleOk =
    rawStyle && rawStyle.toLowerCase() !== "general" ? rawStyle : "";
  if (type && styleOk) {
    if (type.toLowerCase() === styleOk.toLowerCase()) return type;
    return `${type} · ${styleOk}`;
  }
  if (type) return type;
  if (styleOk) return styleOk;
  return "—";
}

/** Snapshot written by PATCH /library/meditations/share for Consciously Listen. */
export type ListenShareSnapshot = {
  kind: "meditation" | "story";
  title: string;
  description: string;
  shownAs: string;
  showBrief: boolean;
  brief: string | null;
  listed: boolean;
  isExample: boolean;
  createdAt: string;
  updatedAt: string;
};

export type LibraryMeditationItem = {
  id: string | null;
  sk: string | null;
  s3Key: string;
  audioUrl: string;
  title: string;
  meditationType: string | null;
  meditationStyle: string | null;
  speakerModelId: string | null;
  speakerName: string | null;
  /** CDN portrait for the speaker (library meta row). */
  speakerPortraitUrl?: string | null;
  description: string | null;
  createdAt: string | null;
  durationSeconds: number | null;
  scriptText: string | null;
  scriptTruncated: boolean;
  /**
   * Timed body chunks for follow-along (absolute stem ms). Present on
   * meditations generated after chunk timing was added.
   */
  scriptChunks?: Array<{
    index: number;
    text: string;
    startMs: number;
    endMs: number;
    pauseAfterMs?: number;
  }> | null;
  /** UTF-8 bytes actually sent to TTS (Fish billable input), when stored. */
  scriptUtf8Bytes?: number | null;
  /** Fish TTS model used at generate time (e.g. s2.1-pro-free, s1). */
  fishTtsModel?: string | null;
  /** TTS engine used at generate time. */
  ttsProvider?: "fish" | "orpheus" | "speechify" | null;
  rating: number | null;
  favourite: boolean;
  archived: boolean;
  isPublic?: boolean;
  /** Unlisted share link (owner library only). */
  shareToken?: string | null;
  /** Listen public slug when shared (owner library only). */
  listenSlug?: string | null;
  /** Listen share sheet snapshot (owner library only). */
  listenShare?: ListenShareSnapshot | null;
  catalogued: boolean;
  mp3Bytes: number | null;
  /** Saved create-flow draft (not shown in main library list). */
  isDraft: boolean;
  /** Ideate life-area this meditation was created for (when linked). */
  lifeAreaId?: string | null;
  /** Create-job id when this row came from Generate. */
  jobId?: string | null;
  /** Speech-only stem; backgrounds are mixed in the Library player. */
  liveMix?: boolean;
  dryAudioKey?: string | null;
  wetAudioKey?: string | null;
  dryAudioUrl?: string | null;
  wetAudioUrl?: string | null;
  /** Dev: Speechify warm/calm locked stems (neutral uses dry/wet above). */
  speechifyEmotionStems?: Partial<
    Record<
      "warm" | "calm",
      {
        dryAudioKey: string;
        wetAudioKey: string | null;
        dryAudioUrl: string;
        wetAudioUrl: string | null;
      }
    >
  > | null;
  coverImageKey?: string | null;
  coverImageUrl?: string | null;
  voiceFxDial?: number | null;
  createdVoiceFxDial?: number | null;
  leadInSeconds?: number | null;
  fadeOut?: boolean | null;
  backgroundNatureKey?: string | null;
  backgroundMusicKey?: string | null;
  backgroundDrumsKey?: string | null;
  backgroundNoiseKey?: string | null;
  backgroundNatureGain?: number | null;
  backgroundMusicGain?: number | null;
  backgroundDrumsGain?: number | null;
  backgroundNoiseGain?: number | null;
  createdBackgroundNatureKey?: string | null;
  createdBackgroundMusicKey?: string | null;
  createdBackgroundDrumsKey?: string | null;
  createdBackgroundNoiseKey?: string | null;
  createdBackgroundNatureGain?: number | null;
  createdBackgroundMusicGain?: number | null;
  createdBackgroundDrumsGain?: number | null;
  createdBackgroundNoiseGain?: number | null;
  publisherBackgroundNatureKey?: string | null;
  publisherBackgroundMusicKey?: string | null;
  publisherBackgroundDrumsKey?: string | null;
  publisherBackgroundNoiseKey?: string | null;
  publisherBackgroundNatureGain?: number | null;
  publisherBackgroundMusicGain?: number | null;
  publisherBackgroundDrumsGain?: number | null;
  publisherBackgroundNoiseGain?: number | null;
  /** ms from Generate click (job create) until library row write. */
  generationElapsedMs?: number | null;
  jobCreatedAt?: string | null;
  /** Claude usage behind the script + metadata calls (dev cost flyover). */
  claudeModel?: string | null;
  claudeHaiku45WorkerInputTokens?: number | null;
  claudeHaiku45WorkerOutputTokens?: number | null;
  claudeHaiku45ChatEstInputTokens?: number | null;
  claudeHaiku45ChatEstOutputTokens?: number | null;
  /** Per-phase + per speech-section worker timings (dev flyover). */
  generationTimings?: GenerationTimings | null;
  /** Localhost create-audio Dev · toggles active at generate time. */
  devToggles?: string[] | null;
  /** Create-path snapshot for “How this was made” (when saved at generate time). */
  creationProvenance?: MeditationCreationProvenance | null;
};

export const MEDITATION_DRAFT_STATE_VERSION = 1 as const;

/** Creator-selected guided length (coach + script targets). */
export type MeditationTargetMinutes = 5 | 10 | 20;
// v9: 2 min removed. Was: 2 | 5 | 10 | 20

export const MEDITATION_TARGET_MINUTES: readonly MeditationTargetMinutes[] = [
  // 2,
  5, 10, 20,
];

export function isMeditationTargetMinutes(
  raw: unknown,
): raw is MeditationTargetMinutes {
  return MEDITATION_TARGET_MINUTES.includes(raw as MeditationTargetMinutes);
}

/** Map any numeric length to the nearest of 5 / 10 / 20. */
export function nearestMeditationTargetMinutes(
  minutes: number,
): MeditationTargetMinutes {
  if (!Number.isFinite(minutes)) return 5;
  let best: MeditationTargetMinutes = 5;
  let bestDist = Infinity;
  for (const opt of MEDITATION_TARGET_MINUTES) {
    const d = Math.abs(opt - minutes);
    if (d < bestDist) {
      best = opt;
      bestDist = d;
    }
  }
  return best;
}

export function coerceMeditationTargetMinutes(
  raw: unknown,
): MeditationTargetMinutes {
  if (isMeditationTargetMinutes(raw)) return raw;
  const n = typeof raw === "number" ? raw : Number(raw);
  if (Number.isFinite(n) && n > 0) return nearestMeditationTargetMinutes(n);
  return 5;
}

export type MeditationDraftStateV1 = {
  v: typeof MEDITATION_DRAFT_STATE_VERSION;
  phase: "style" | "feeling" | "claude";
  journalMode?: boolean;
  meditationStyle: string | null;
  messages: Array<{
    role: "assistant" | "user";
    text: string;
    variant?: "chat" | "script";
    /** Journal → Create: expandable entry cards in the user bubble */
    journalSegments?: Array<{
      entryId: string;
      title: string;
      bodyPlain: string;
      createdAt?: string;
    }>;
  }>;
  claudeThread: MedimadeChatTurn[];
  input: string;
  speechSpeed: number;
  speakerModelId: string;
  ttsProvider?: TtsProvider;
  orpheusVoiceId?: string;
  speakerFxPreviewOn?: boolean;
  backgroundNatureKey: string;
  backgroundMusicKey: string;
  backgroundDrumsKey?: string;
  backgroundNoiseKey: string;
  backgroundNatureGain: number;
  backgroundMusicGain: number;
  backgroundDrumsGain?: number;
  backgroundNoiseGain: number;
  mobileCreateStep: "chat" | "audio";
  lastUsedScript: string | null;
  meditationTargetMinutes?: MeditationTargetMinutes;
  /** Style-path intake: 3 targeted answers + optional "anything else". */
  styleQuestionAnswers?: string[];
};

export async function saveMeditationDraft(params: {
  sk?: string | null;
  title?: string;
  meditationStyle: string | null;
  draftState: MeditationDraftStateV1;
}): Promise<{ sk: string; id: string; createdAt: string; title: string }> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/library/meditations/draft`, {
    method: "POST",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({
      sk: params.sk?.trim() || undefined,
      title: params.title,
      meditationStyle: params.meditationStyle,
      draftState: params.draftState,
    }),
  });
  const data = (await res.json()) as {
    sk?: string;
    id?: string;
    createdAt?: string;
    title?: string;
    error?: string;
    detail?: string;
  };
  if (!res.ok) {
    const msg = data.detail ?? data.error ?? res.statusText;
    throw new Error(msg);
  }
  if (!data.sk || !data.id || !data.createdAt || !data.title) {
    throw new Error("Save draft returned incomplete data");
  }
  return {
    sk: data.sk,
    id: data.id,
    createdAt: data.createdAt,
    title: data.title,
  };
}

export async function getMeditationDraft(sk: string): Promise<{
  sk: string;
  id: string;
  createdAt: string | null;
  title: string | null;
  meditationStyle: string | null;
  draftState: unknown;
}> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const q = new URLSearchParams({ sk });
  const res = await medimadeFetch(`${base}/library/meditations/draft?${q.toString()}`, {
    headers: medimadeApiAuthHeaders(),
  });
  const data = (await res.json()) as {
    sk?: string;
    id?: string;
    createdAt?: string | null;
    title?: string | null;
    meditationStyle?: string | null;
    draftState?: unknown;
    error?: string;
    detail?: string;
  };
  if (!res.ok) {
    const msg = data.detail ?? data.error ?? res.statusText;
    throw new Error(msg);
  }
  if (!data.sk || !data.id) {
    throw new Error("Load draft returned incomplete data");
  }
  return {
    sk: data.sk,
    id: data.id,
    createdAt: data.createdAt ?? null,
    title: data.title ?? null,
    meditationStyle: data.meditationStyle ?? null,
    draftState: data.draftState,
  };
}

/** Lists `meditations/*.mp3` in the media bucket merged with DynamoDB library metadata. */
export async function listLibraryMeditations(opts?: {
  community?: boolean;
  /** Admin: list the Consciously house account library. */
  asHouse?: boolean;
}): Promise<LibraryMeditationItem[]> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const qs = (() => {
    const p = new URLSearchParams();
    if (opts?.community) {
      p.set("community", "1");
      if (!getMedimadeSessionJwt()) {
        const listenerId = getOrCreateMixListenerId();
        if (listenerId) p.set("listenerId", listenerId);
      }
    }
    if (opts?.asHouse) p.set("as", "consciously");
    const s = p.toString();
    return s ? `?${s}` : "";
  })();
  const res = await medimadeFetch(`${base}/library/meditations${qs}`, {
    headers: medimadeApiAuthHeaders(),
  });
  const data = (await res.json()) as {
    items?: LibraryMeditationItem[];
    error?: string;
    detail?: string;
  };
  if (!res.ok) {
    const msg = data.detail ?? data.error ?? res.statusText;
    throw new Error(msg);
  }
  return data.items ?? [];
}

export async function patchMeditationRating(
  sk: string,
  rating: number | null,
): Promise<void> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/library/meditations/rating`, {
    method: "PATCH",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({ sk, rating }),
  });
  const data = (await res.json()) as { error?: string; detail?: string };
  if (!res.ok) {
    const msg = data.detail ?? data.error ?? res.statusText;
    throw new Error(msg);
  }
}

export async function patchMeditationFavourite(
  sk: string,
  favourite: boolean,
): Promise<void> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/library/meditations/favourite`, {
    method: "PATCH",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({ sk, favourite }),
  });
  const data = (await res.json()) as { error?: string; detail?: string };
  if (!res.ok) {
    const msg = data.detail ?? data.error ?? res.statusText;
    throw new Error(msg);
  }
}

export async function patchMeditationBackgroundMix(
  sk: string,
  mix: {
    backgroundNatureKey: string;
    backgroundMusicKey: string;
    backgroundDrumsKey: string;
    backgroundNoiseKey: string;
    backgroundNatureGain: number;
    backgroundMusicGain: number;
    backgroundDrumsGain: number;
    backgroundNoiseGain: number;
    voiceFxDial?: number;
  },
  opts?: { community?: boolean; s3Key?: string },
): Promise<void> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const listenerId = getOrCreateMixListenerId();
  const res = await medimadeFetch(`${base}/library/meditations/mix`, {
    method: "PATCH",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({
      sk,
      ...mix,
      ...(opts?.community ? { community: true, s3Key: opts.s3Key ?? "" } : {}),
      ...(listenerId ? { listenerId } : {}),
      ...(sessionTokenForBody() ? { sessionToken: sessionTokenForBody() } : {}),
    }),
  });
  const data = (await res.json()) as { error?: string; detail?: string };
  if (!res.ok) {
    const msg = data.detail ?? data.error ?? res.statusText;
    throw new Error(msg);
  }
}

export async function patchMeditationPublic(
  sk: string,
  isPublic: boolean,
): Promise<void> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/library/meditations/public`, {
    method: "PATCH",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({
      sk,
      isPublic,
      ...(sessionTokenForBody() ? { sessionToken: sessionTokenForBody() } : {}),
    }),
  });
  const data = (await res.json()) as { error?: string; detail?: string };
  if (!res.ok) {
    const msg = data.detail ?? data.error ?? res.statusText;
    throw new Error(msg);
  }
}

export type PatchMeditationShareInput = {
  sk: string;
  action: "create" | "update" | "revoke";
  kind?: "meditation" | "story";
  title?: string;
  description?: string;
  shownAs?: string;
  showBrief?: boolean;
  brief?: string | null;
  listed?: boolean;
  isExample?: boolean;
  /** Admin: share under the Consciously house account. */
  asHouse?: boolean;
};

export type PatchMeditationShareResult = {
  shareToken: string | null;
  slug: string | null;
  url: string | null;
  listenShare: ListenShareSnapshot | null;
};

/** Create, update, or revoke a Listen share (distinct from Community publish). */
export async function patchMeditationShare(
  input: PatchMeditationShareInput | string,
  legacyAction?: "create" | "revoke",
): Promise<PatchMeditationShareResult> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const body: Record<string, unknown> =
    typeof input === "string"
      ? { sk: input, action: legacyAction ?? "create" }
      : { ...input };
  if (sessionTokenForBody()) body.sessionToken = sessionTokenForBody();
  const res = await medimadeFetch(`${base}/library/meditations/share`, {
    method: "PATCH",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify(body),
  });
  const data = (await res.json()) as {
    error?: string;
    detail?: string;
    shareToken?: string | null;
    slug?: string | null;
    url?: string | null;
    listenShare?: ListenShareSnapshot | null;
  };
  if (!res.ok) {
    const msg = data.detail ?? data.error ?? res.statusText;
    throw new Error(msg);
  }
  const tok =
    typeof data.shareToken === "string" && data.shareToken.trim()
      ? data.shareToken.trim()
      : null;
  const slug =
    typeof data.slug === "string" && data.slug.trim()
      ? data.slug.trim()
      : null;
  const url =
    typeof data.url === "string" && data.url.trim() ? data.url.trim() : null;
  return {
    shareToken: tok,
    slug,
    url,
    listenShare: data.listenShare ?? null,
  };
}

export async function patchMeditationArchived(
  sk: string,
  archived: boolean,
): Promise<void> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/library/meditations/archive`, {
    method: "PATCH",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({ sk, archived }),
  });
  const data = (await res.json()) as { error?: string; detail?: string };
  if (!res.ok) {
    const msg = data.detail ?? data.error ?? res.statusText;
    throw new Error(msg);
  }
}

export async function patchMeditationTitle(
  sk: string,
  title: string,
): Promise<void> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/library/meditations/title`, {
    method: "PATCH",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({ sk, title }),
  });
  const data = (await res.json()) as { error?: string; detail?: string };
  if (!res.ok) {
    const msg = data.detail ?? data.error ?? res.statusText;
    throw new Error(msg);
  }
}

/** Localhost + libraryDevFlyout — regenerate cover or re-derive title/description. */
export async function patchMeditationDevRefresh(
  sk: string,
  action: "cover" | "metadata",
): Promise<{
  coverImageKey?: string | null;
  coverImageUrl?: string | null;
  title?: string;
  description?: string;
  meditationType?: string;
}> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("VITE_MEDIMADE_API_URL is not set");
  const res = await medimadeFetch(`${base}/library/meditations/dev-refresh`, {
    method: "PATCH",
    headers: medimadeJsonHeaders(),
    body: JSON.stringify({ sk, action }),
  });
  const data = (await res.json()) as {
    error?: string;
    detail?: string;
    coverImageKey?: string | null;
    coverImageUrl?: string | null;
    title?: string;
    description?: string;
    meditationType?: string;
  };
  if (!res.ok) {
    const msg = data.detail ?? data.error ?? res.statusText;
    throw new Error(msg);
  }
  return data;
}
