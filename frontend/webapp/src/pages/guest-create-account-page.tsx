/**
 * Guest Create account / subscribe screen (consciously-guest-subscribe mockup-3).
 * Full screen, no bottom nav. Apple / Google / email → startSubscription stub →
 * onboarding + guest draft restore.
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Check } from "lucide-react";
import { setAppMobileSubpage } from "@/lib/app-mobile-subpage";
import {
  postAuthDestination,
  rememberAuthNext,
  safeAuthNext,
} from "@/lib/app-routes";
import {
  ASSUMED_COGNITO_AUTH_CONFIG,
  fetchCognitoAuthConfig,
  getCachedCognitoAuthConfig,
  type CognitoAuthConfig,
} from "@/lib/medimade-api";
import { isAppleCancel, signInWithAppleWeb } from "@/lib/apple-web-sign-in";
import { mountGoogleWebButton } from "@/lib/google-web-sign-in";
import { marketingHref } from "@/lib/origins";
import { MONTHLY_PRICE_DISPLAY } from "@/lib/shared-guest";
import {
  markSubscriptionPending,
  startSubscription,
} from "@/lib/start-subscription";
import { getMedimadeSessionEmail, getMedimadeSessionUserId } from "@/lib/auth-session";

const INCLUDED = [
  "Meditations made from your goals",
  "Your story and affirmations, narrated",
  "Vision board pictures with you in them",
  "Journal, Heal, Focus and Chat",
] as const;

function AppleMark() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="size-[18px]" fill="currentColor">
      <path d="M16.7 12.6c0-2.1 1.7-3.1 1.8-3.2-1-1.4-2.5-1.6-3-1.7-1.3-.1-2.5.8-3.1.8-.6 0-1.6-.7-2.7-.7-1.4 0-2.7.8-3.4 2.1-1.5 2.5-.4 6.3 1 8.4.7 1 1.5 2.1 2.6 2.1 1 0 1.5-.7 2.8-.7s1.7.7 2.8.7c1.1 0 1.9-1 2.6-2 .8-1.1 1.1-2.2 1.1-2.3-.1 0-2.1-.8-2.1-3.3ZM14.6 6.3c.6-.7 1-1.7.9-2.7-0.9.1-1.9.6-2.5 1.3-.6.6-1.1 1.6-1 2.6 1 .1 1.9-.5 2.6-1.2Z" />
    </svg>
  );
}

function GoogleMark() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="size-[18px]" xmlns="http://www.w3.org/2000/svg">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.55-5.17 3.55-8.65Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.96-1.07 7.95-2.91l-3.88-3c-1.08.72-2.47 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.96H1.27v3.09C3.25 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.28A7.2 7.2 0 0 1 4.89 12c0-.79.14-1.56.38-2.28V6.63H1.27A12 12 0 0 0 0 12c0 1.94.46 3.78 1.27 5.37l4-3.09Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.76 0 3.34.6 4.59 1.79l3.44-3.44C17.95 1.14 15.23 0 12 0 7.31 0 3.25 2.7 1.27 6.63l4 3.09C6.22 6.86 8.87 4.75 12 4.75Z"
      />
    </svg>
  );
}

export default function GuestCreateAccountPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const next = safeAuthNext(searchParams.get("next") ?? "/", "/");
  const googleHost = useRef<HTMLDivElement>(null);
  const [cognitoConfig, setCognitoConfig] = useState<CognitoAuthConfig>(
    () => getCachedCognitoAuthConfig() ?? ASSUMED_COGNITO_AUTH_CONFIG,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useLayoutEffect(() => {
    rememberAuthNext(next);
    setAppMobileSubpage({
      parent: "Guest account",
      title: "Create account",
      onBack: () => {
        // Keep any guest draft; return to where they came from.
        if (typeof window !== "undefined" && window.history.length > 1) {
          navigate(-1);
        } else {
          navigate("/", { replace: true });
        }
      },
    });
    return () => setAppMobileSubpage(null);
  }, [navigate, next]);

  useEffect(() => {
    let cancelled = false;
    void fetchCognitoAuthConfig()
      .then((cfg) => {
        if (!cancelled) setCognitoConfig(cfg);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const goAfterAuth = useCallback(
    async (needsProfileName: boolean) => {
      await startSubscription({
        userId: getMedimadeSessionUserId(),
        email: getMedimadeSessionEmail(),
      });
      rememberAuthNext(next);
      if (needsProfileName) {
        navigate(
          `/auth/complete-profile?next=${encodeURIComponent(next || "/")}`,
          { replace: true },
        );
        return;
      }
      const dest = postAuthDestination(next);
      const path = dest.startsWith("/") ? dest : `/${dest}`;
      navigate(path, { replace: true });
    },
    [navigate, next],
  );

  async function continueWithApple() {
    const servicesId = cognitoConfig.socialClients?.appleServicesId;
    if (!servicesId) {
      setError("Apple sign-in isn’t set up yet.");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      rememberAuthNext(next);
      const session = await signInWithAppleWeb(servicesId);
      await goAfterAuth(session.needsProfileName);
    } catch (err) {
      setBusy(false);
      if (!isAppleCancel(err)) {
        setError(err instanceof Error ? err.message : "Could not sign in with Apple");
      }
    }
  }

  const googleClientId = cognitoConfig.socialClients?.googleWebClientId ?? null;

  useEffect(() => {
    const host = googleHost.current;
    if (!host || !googleClientId) return;
    let cancelled = false;
    void mountGoogleWebButton(host, googleClientId, {
      onStart: () => {
        if (cancelled) return;
        setError(null);
        setBusy(true);
        rememberAuthNext(next);
      },
      onSession: (session) => {
        if (!cancelled) void goAfterAuth(session.needsProfileName);
      },
      onError: (err) => {
        if (cancelled) return;
        setBusy(false);
        setError(err instanceof Error ? err.message : "Could not sign in with Google");
      },
    }).catch(() => undefined);
    return () => {
      cancelled = true;
      host.replaceChildren();
    };
  }, [googleClientId, goAfterAuth, next]);

  function continueWithEmail() {
    rememberAuthNext(next);
    // Email sign-up is the existing Continue / Create account login flow.
    // Flag so startSubscription runs once the real session lands.
    markSubscriptionPending();
    const href =
      next && next !== "/"
        ? `/login?mode=signup&next=${encodeURIComponent(next)}`
        : "/login?mode=signup";
    navigate(href);
  }

  const btnBase =
    "inline-flex h-[50px] w-full cursor-pointer items-center justify-center gap-2.5 rounded-full text-[15px] font-semibold transition-opacity disabled:cursor-not-allowed disabled:opacity-50";

  return (
    <div className="flex min-h-0 flex-1 flex-col px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3">
      <div className="mx-auto w-full max-w-md flex-1">
        <div className="rounded-[18px] border border-border bg-card p-[18px]">
          <div className="flex flex-col gap-2.5">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-[11px] font-semibold uppercase tracking-[1.4px] text-accent-link">
                Consciously · Monthly
              </span>
              <span className="shrink-0 text-[15px] font-semibold text-foreground">
                {MONTHLY_PRICE_DISPLAY}
                <span className="font-normal text-muted"> / month</span>
              </span>
            </div>
            <h1 className="font-display text-[23px] font-normal leading-tight text-foreground">
              Everything, made for your life
            </h1>
            <ul className="mt-1 flex flex-col gap-2.5">
              {INCLUDED.map((line) => (
                <li key={line} className="flex items-start gap-2.5">
                  <Check
                    className="mt-0.5 size-[18px] shrink-0 text-accent-link"
                    strokeWidth={2.4}
                    aria-hidden
                  />
                  <span className="text-[14.5px] leading-snug text-foreground">
                    {line}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      <div className="mx-auto mt-auto flex w-full max-w-md flex-col gap-2.5 pt-8">
        {error ? (
          <p className="text-center text-[13px] text-destructive" role="alert">
            {error}
          </p>
        ) : null}
        <button
          type="button"
          disabled={busy}
          onClick={() => void continueWithApple()}
          className={`${btnBase} bg-[#1a1a1a] text-white hover:opacity-90`}
        >
          <AppleMark />
          Continue with Apple
        </button>
        <div className="relative">
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (!googleClientId) setError("Google sign-in isn’t set up yet.");
            }}
            className={`${btnBase} border border-border bg-card text-foreground hover:bg-background`}
          >
            <GoogleMark />
            Continue with Google
          </button>
          {/* GIS invisible overlay (same pattern as login). */}
          <div
            ref={googleHost}
            className="absolute inset-0 overflow-hidden opacity-0"
            aria-hidden
          />
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={continueWithEmail}
          className={`${btnBase} border border-border bg-card text-foreground hover:bg-background`}
        >
          Continue with email
        </button>
        <p className="mt-1 text-center text-[12px] leading-snug text-muted/70">
          Billed monthly until you cancel. Cancel any time in Settings.
          <br />
          <a
            href={marketingHref("/terms")}
            target="_blank"
            rel="noreferrer"
            className="underline underline-offset-2"
          >
            Terms
          </a>
          {" · "}
          <a
            href={marketingHref("/privacy")}
            target="_blank"
            rel="noreferrer"
            className="underline underline-offset-2"
          >
            Privacy
          </a>
        </p>
      </div>
    </div>
  );
}
