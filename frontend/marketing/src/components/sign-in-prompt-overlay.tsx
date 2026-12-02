"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect } from "react";
import { appHref } from "@/lib/app-origins";
import { useAuthLoginHref } from "@/lib/auth-login-href";
import { rememberAuthNext, safeAuthNext } from "@/lib/app-routes";

type Props = {
  /** Called when the overlay should close without signing in. */
  onDismiss: () => void;
  /** Path to return to after sign-in. */
  nextPath: string;
};

/**
 * Marketing gate: send people to the SPA for sign-in / guest (no local session).
 */
function SignInPromptInner({ onDismiss, nextPath }: Props) {
  const next = safeAuthNext(nextPath, "/");
  const loginHref = useAuthLoginHref(
    `/login?mode=signup&next=${encodeURIComponent(next)}`,
  );
  const guestHref = appHref(`/login?guest=1&next=${encodeURIComponent(next)}`);

  useEffect(() => {
    rememberAuthNext(next);
  }, [next]);

  return (
    <div
      className="fixed inset-0 z-[200] flex items-end justify-center bg-black/40 p-4 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="signin-prompt-title"
    >
      <button
        type="button"
        className="absolute inset-0 cursor-default"
        aria-label="Dismiss"
        onClick={onDismiss}
      />
      <div className="relative z-[1] w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-xl">
        <h2
          id="signin-prompt-title"
          className="font-display text-2xl font-medium tracking-tight text-foreground"
        >
          Sign in to continue
        </h2>
        <p className="mt-2 text-sm text-muted">
          That page is for signed-in accounts. Sign in or continue as guest in
          the app.
        </p>
        <a
          href={loginHref}
          className="mt-6 flex w-full items-center justify-center rounded-xl accent-fill-gradient px-4 py-2.5 text-sm font-semibold text-on-accent transition-opacity hover:opacity-90"
        >
          Sign in
        </a>
        <a
          href={guestHref}
          className="mt-3 flex w-full cursor-pointer items-center justify-center rounded-xl border border-border bg-transparent px-4 py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-surface-2"
        >
          Continue as guest
        </a>
        <button
          type="button"
          onClick={onDismiss}
          className="mt-4 w-full text-center text-sm text-muted hover:text-foreground"
        >
          Stay on this page
        </button>
      </div>
    </div>
  );
}

/**
 * Overlay shown on marketing pages when redirected from a protected app URL
 * (`?signin=1&next=…`).
 */
export function SignInPromptOverlay({
  open,
  nextPath,
  onDismiss,
}: {
  open: boolean;
  nextPath: string;
  onDismiss: () => void;
}) {
  if (!open) return null;
  return (
    <Suspense fallback={null}>
      <SignInPromptInner nextPath={nextPath} onDismiss={onDismiss} />
    </Suspense>
  );
}

/** Hook-friendly reader for ?signin=1&next= from the URL. */
export function useSignInPromptQuery(): {
  wantsSignIn: boolean;
  nextPath: string;
  clearSignInQuery: () => void;
} {
  const router = useRouter();
  const searchParams = useSearchParams();
  const wantsSignIn = searchParams.get("signin") === "1";
  const nextPath = safeAuthNext(searchParams.get("next"), "/");

  function clearSignInQuery() {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    url.searchParams.delete("signin");
    url.searchParams.delete("next");
    const qs = url.searchParams.toString();
    router.replace(`${url.pathname}${qs ? `?${qs}` : ""}${url.hash}`);
  }

  return { wantsSignIn, nextPath, clearSignInQuery };
}
