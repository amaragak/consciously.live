import { useEffect, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { AppChrome } from "@/components/app-chrome";
import { DailyAffirmationsWarmup } from "@/components/plan/daily-affirmations-card";
import { IdeateCloudProvider } from "@/components/plan/ideate-cloud-provider";
import { LibraryPlayerProvider } from "@/components/library-player-provider";
import { OnboardingGate } from "@/components/onboarding/onboarding-gate";
import { useScrollToTopOnNavigate } from "@/hooks/use-scroll-to-top-on-navigate";
import {
  bootMedimadeAuthGate,
  ensureMedimadeSession,
  getMedimadeSessionEmail,
  getMedimadeSessionJwt,
  isDemoGuestAccountEmail,
  isMedimadeAccessJwtUsable,
  isMedimadeSessionActive,
} from "@/lib/auth-session";
import { loginAsMedimadeGuest } from "@/lib/medimade-api";
import { installGuestSessionWatcher } from "@/lib/shared-guest";
import { markNativeAppReady } from "@/lib/native/native-bridge";
import { MvpFlagsProvider } from "@/lib/mvp-flags";
import { LoggedOutShell } from "./logged-out-shell";

/** One automatic guest sign-in per page load — never loop on failure. */
let autoGuestAttempted = false;

/**
 * Logged-out visitors land in the shared guest account. A remembered real
 * (non-guest) email means someone's session lapsed — show Log in for them.
 */
async function tryAutoGuestSession(): Promise<boolean> {
  if (autoGuestAttempted) return false;
  autoGuestAttempted = true;
  const remembered = getMedimadeSessionEmail();
  if (remembered && !isDemoGuestAccountEmail(remembered)) return false;
  try {
    await loginAsMedimadeGuest();
    return isMedimadeAccessJwtUsable(getMedimadeSessionJwt());
  } catch {
    return false;
  }
}

function settleFromStickySession(): "in" | "out" {
  if (isMedimadeAccessJwtUsable(getMedimadeSessionJwt())) return "in";
  // Offline / unreachable API may leave an expired JWT but ACTIVE sticky.
  if (isMedimadeSessionActive()) return "in";
  return "out";
}

/**
 * Pure SPA auth gate — no SSR/hydration tricks.
 * A known session paints the app at once. A refresh can wait, but that wait is
 * blank: the home page is not a list, so it does not get list cards.
 * The wait cannot sit forever if the session call never returns.
 * Offline with a remembered session opens the app (banner), not login.
 */
export function AppShell() {
  const location = useLocation();
  const [authState, setAuthState] = useState<"pending" | "in" | "out">(() => {
    const boot = bootMedimadeAuthGate();
    // Signed out opens the guest account — don't flash Log in first.
    if (boot === "out" && !autoGuestAttempted) return "pending";
    return boot;
  });
  /* Was: useState(() => bootMedimadeAuthGate()) */
  /** Native sign-in still has a step to show after the session exists. */
  const [nativeAuthHold, setNativeAuthHold] = useState(false);
  /* Nested pages open at the top; tab overviews keep restore. */
  useScrollToTopOnNavigate();

  useEffect(() => {
    if (authState === "in") markNativeAppReady({ signedIn: true });
  }, [authState]);

  useEffect(() => {
    // Carries guest drafts into a real account after sign-up.
    installGuestSessionWatcher();
  }, []);

  useEffect(() => {
    let cancelled = false;
    const settle = (next: "in" | "out") => {
      if (!cancelled) setAuthState(next);
    };
    const giveUp = window.setTimeout(() => {
      settle(settleFromStickySession());
    }, 8_000);
    void (async () => {
      try {
        const valid = await ensureMedimadeSession();
        if (valid) {
          settle("in");
        } else {
          // Signed out: open the shared guest account instead of Log in.
          // Failure falls back to LoggedOutShell (explicit /login still works).
          const guest = await tryAutoGuestSession();
          settle(guest ? "in" : "out");
        }
        /* Was: settle(valid ? "in" : "out"); */
      } catch {
        settle(settleFromStickySession());
      } finally {
        window.clearTimeout(giveUp);
      }
    })();
    return () => {
      cancelled = true;
      window.clearTimeout(giveUp);
    };
  }, []);

  useEffect(() => {
    const sync = () => {
      void ensureMedimadeSession().then((valid) => {
        setAuthState(valid ? "in" : settleFromStickySession());
      });
    };
    window.addEventListener("medimade-session-changed", sync);
    return () => window.removeEventListener("medimade-session-changed", sync);
  }, []);

  if (authState === "pending") {
    // Native keeps its launch screen up. Web stays blank for a refresh —
    // not a stack of list cards in place of the home page.
    return null;
  }

  if (authState === "out" || (__NATIVE_BUILD__ && nativeAuthHold)) {
    return <LoggedOutShell onNativeAuthHoldChange={setNativeAuthHold} />;
  }

  void location;

  return (
    <MvpFlagsProvider>
      <LibraryPlayerProvider>
        <IdeateCloudProvider>
          <DailyAffirmationsWarmup />
          <OnboardingGate>
            <AppChrome>
              <Outlet />
            </AppChrome>
          </OnboardingGate>
        </IdeateCloudProvider>
      </LibraryPlayerProvider>
    </MvpFlagsProvider>
  );
}
