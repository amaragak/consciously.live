/**
 * App vs marketing route helpers — auth gating and post-login redirects.
 */

import {
  appHref,
  isSpaAppPath,
  spaPathForAppPath,
} from "@/lib/app-origins";

const AUTH_NEXT_STORAGE_KEY = "mm_auth_next_v1";

/** Same-origin path only (no protocol-relative URLs). */
export function safeAuthNext(raw: string | null | undefined, fallback = "/"): string {
  if (!raw || typeof raw !== "string") return fallback;
  const t = raw.trim();
  if (!t.startsWith("/") || t.startsWith("//")) return fallback;
  // Block auth loops.
  if (
    t === "/login" ||
    t.startsWith("/login?") ||
    t.startsWith("/auth/")
  ) {
    return fallback;
  }
  return t;
}

export function rememberAuthNext(path: string): void {
  if (typeof window === "undefined") return;
  const next = safeAuthNext(path, "");
  if (!next) return;
  try {
    window.sessionStorage.setItem(AUTH_NEXT_STORAGE_KEY, next);
  } catch {
    /* */
  }
}

export function consumeAuthNext(fallback = "/"): string {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.sessionStorage.getItem(AUTH_NEXT_STORAGE_KEY);
    window.sessionStorage.removeItem(AUTH_NEXT_STORAGE_KEY);
    return safeAuthNext(raw, fallback);
  } catch {
    return fallback;
  }
}

export function peekAuthNext(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(AUTH_NEXT_STORAGE_KEY);
    const next = safeAuthNext(raw, "");
    return next || null;
  } catch {
    return null;
  }
}

type PrefixRule = {
  /** Path prefix that requires a signed-in session. */
  prefix: string;
  /** Marketing page to land on when gated. */
  marketing: string;
};

const PROTECTED_PREFIXES: PrefixRule[] = [
  { prefix: "/chat", marketing: "/chat" },
  { prefix: "/meditate/create", marketing: "/meditate" },
  { prefix: "/meditate/library", marketing: "/meditate" },
  { prefix: "/meditate/sounds", marketing: "/meditate" },
  { prefix: "/create", marketing: "/meditate" },
  { prefix: "/journal/entries", marketing: "/journal" },
  { prefix: "/journal/gratitudes", marketing: "/journal" },
  { prefix: "/journal/insights", marketing: "/journal" },
  { prefix: "/manifest/goal", marketing: "/manifest" },
  { prefix: "/manifest/vision-board", marketing: "/manifest" },
  { prefix: "/manifest/insights", marketing: "/manifest" },
  { prefix: "/manifest/story", marketing: "/manifest" },
  { prefix: "/manifest/poster", marketing: "/manifest" },
  { prefix: "/manifest/tracker", marketing: "/manifest" },
  { prefix: "/manifest/foundations", marketing: "/manifest" },
  { prefix: "/manifest/affirmations", marketing: "/manifest" },
  { prefix: "/manifest/words", marketing: "/manifest" },
  { prefix: "/manifest/questions", marketing: "/manifest" },
  { prefix: "/manifest/say-positively", marketing: "/manifest" },
  { prefix: "/ideate/my", marketing: "/manifest" },
  { prefix: "/ideate/goal", marketing: "/manifest" },
  { prefix: "/dream/my", marketing: "/manifest" },
  { prefix: "/dream/goal", marketing: "/manifest" },
  { prefix: "/plan/goal", marketing: "/manifest" },
  { prefix: "/plan/my", marketing: "/manifest" },
  { prefix: "/focus", marketing: "/focus" },
  { prefix: "/admin", marketing: "/" },
  { prefix: "/schedule", marketing: "/" },
  { prefix: "/analytics", marketing: "/" },
];

function matchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function isProtectedAppPath(pathname: string): boolean {
  const path = pathname.split("?")[0]?.split("#")[0] || pathname;
  // Exact Manifest home (not public `/manifest/guides`).
  if (path === "/manifest") return true;
  return PROTECTED_PREFIXES.some((r) => matchesPrefix(path, r.prefix));
}

/** Protected Manifest (and legacy ideate/dream/plan) routes — own their loading UI. */
const MANIFEST_APP_PREFIXES = [
  "/manifest/goal",
  "/manifest/vision-board",
  "/manifest/insights",
  "/ideate/my",
  "/ideate/goal",
  "/dream/my",
  "/dream/goal",
  "/plan/my",
  "/plan/goal",
] as const;

export function isManifestAppPath(pathname: string): boolean {
  const path = pathname.split("?")[0]?.split("#")[0] || pathname;
  if (path === "/manifest") return true;
  return MANIFEST_APP_PREFIXES.some((prefix) => matchesPrefix(path, prefix));
}

export function marketingFallbackForPath(pathname: string): string {
  const path = pathname.split("?")[0]?.split("#")[0] || pathname;
  if (path === "/manifest") return "/manifest";
  for (const r of PROTECTED_PREFIXES) {
    if (matchesPrefix(path, r.prefix)) return r.marketing;
  }
  return "/";
}

/**
 * Build marketing URL with sign-in overlay + return path.
 * e.g. /manifest?signin=1&next=%2Fmanifest%2Fmy
 */
export function marketingSignInUrl(
  pathname: string,
  search = "",
): string {
  const full = `${pathname}${search || ""}`;
  const marketing = marketingFallbackForPath(pathname);
  const params = new URLSearchParams();
  params.set("signin", "1");
  params.set("next", safeAuthNext(full, marketing));
  return `${marketing}?${params.toString()}`;
}

export function isPublicAuthPath(pathname: string): boolean {
  return (
    pathname === "/login" ||
    pathname.startsWith("/login/") ||
    pathname.startsWith("/auth/")
  );
}

/**
 * Marketing section roots → app destinations for signed-in users.
 * Exact path only (not nested routes). `/` is not listed — signed-in home
 * redirects to the SPA in `app/page.tsx` so the marketing landing stays public.
 */
const MARKETING_ROOT_APP_DESTINATIONS: Record<string, string> = {
  "/meditate": "__SPA__/meditate",
  "/journal": "__SPA__/journal",
  "/manifest": "__SPA__/manifest",
  "/ideate": "__SPA__/manifest",
  "/dream": "__SPA__/manifest",
  "/plan": "__SPA__/manifest",
  "/focus": "__SPA__/focus",
  "/chat": "__SPA__/chat",
};

/** Normalize pathname (no query/hash, no trailing slash except `/`). */
export function normalizeAppPathname(pathname: string): string {
  const path = pathname.split("?")[0]?.split("#")[0] || pathname;
  if (path.length > 1 && path.endsWith("/")) return path.slice(0, -1);
  return path || "/";
}

/**
 * If this marketing root should bounce signed-in users into the app, return
 * the destination. Otherwise null (`/` is handled in `app/page.tsx`).
 */
export function signedInDestinationForMarketingRoot(
  pathname: string,
): string | null {
  const path = normalizeAppPathname(pathname);
  const dest = MARKETING_ROOT_APP_DESTINATIONS[path];
  if (!dest) return null;
  if (dest.startsWith("__SPA__/")) {
    return appHref(`/${dest.slice("__SPA__/".length)}`);
  }
  return dest;
}

/**
 * After auth on the SPA: stay on this origin. Map legacy marketing roots to
 * app paths when needed.
 */
export function postAuthDestination(fallback = "/"): string {
  const next = consumeAuthNext(fallback);
  const path = normalizeAppPathname(next);

  if (path === "/") return "/";

  const fromRoot = signedInDestinationForMarketingRoot(path);
  if (fromRoot) {
    // Strip absolute app origin if the helper still returns one.
    if (fromRoot.startsWith("http")) {
      try {
        const u = new URL(fromRoot);
        return `${u.pathname}${u.search}` || "/";
      } catch {
        return "/";
      }
    }
    return fromRoot;
  }

  if (isSpaAppPath(next)) {
    return spaPathForAppPath(next);
  }
  return safeAuthNext(next, "/");
}

