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
  getMedimadeSessionJwt,
  isMedimadeAccessJwtUsable,
  isMedimadeSessionActive,
} from "@/lib/auth-session";
import { markNativeAppReady } from "@/lib/native/native-bridge";
import { MvpFlagsProvider } from "@/lib/mvp-flags";
import { LoggedOutShell } from "./logged-out-shell";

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
  const [authState, setAuthState] = useState<"pending" | "in" | "out">(() =>
    bootMedimadeAuthGate(),
  );
  /** Native sign-in still has a step to show after the session exists. */
  const [nativeAuthHold, setNativeAuthHold] = useState(false);
  /* Nested pages open at the top; tab overviews keep restore. */
  useScrollToTopOnNavigate();

  useEffect(() => {
    if (authState === "in") markNativeAppReady({ signedIn: true });
  }, [authState]);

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
        settle(valid ? "in" : "out");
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
