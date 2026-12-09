import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  getMedimadeSessionJwt,
  isMedimadeAccessJwtUsable,
  isMedimadeSessionActive,
} from "@/lib/auth-session";
import {
  clearIdeateCloudSessionCache,
  flushIdeatePendingNow,
  hydrateIdeateFromDeviceCache,
  pullIdeateStoreFromCloud,
  signedInIdeateMemoryHasContent,
  subscribeIdeateCloud,
} from "@/lib/ideate-cloud";
import { usePathname } from "@/lib/spa-nav";
import { installSyncFlushTriggers } from "@/lib/sync/sync-outbox";
import { subscribeAppOnline, isAppOffline } from "@/lib/app-online";

type IdeateCloudContextValue = {
  ready: boolean;
  signedIn: boolean;
  /** Bumps when local/cloud Ideate data changes — remount readers. */
  revision: number;
  refresh: () => void;
};

const IdeateCloudContext = createContext<IdeateCloudContextValue>({
  ready: false,
  signedIn: false,
  revision: 0,
  refresh: () => {},
});

export function useIdeateCloud(): IdeateCloudContextValue {
  return useContext(IdeateCloudContext);
}

/**
 * Ideate cloud needs a *usable* access JWT. A sticky/expired token still keeps
 * the shell signed-in for offline (device copy paints), but cannot fetch.
 */
function hasIdeateCloudSession(): boolean {
  return (
    isMedimadeSessionActive() &&
    isMedimadeAccessJwtUsable(getMedimadeSessionJwt())
  );
}

/**
 * Signed-in Manifest data: paint the IndexedDB copy immediately, then fetch
 * the cloud on app open, every screen change, foreground and back-online,
 * replacing the device copy. Pending writes flush when leaving a screen.
 */
export function IdeateCloudProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname() || "/";
  const [signedIn, setSignedIn] = useState(() => hasIdeateCloudSession());
  const [authEpoch, setAuthEpoch] = useState(0);
  const [ready, setReady] = useState(
    () => !isMedimadeSessionActive() || signedInIdeateMemoryHasContent(),
  );
  const [revision, setRevision] = useState(0);
  const bootedRef = useRef(false);

  const refresh = useCallback(() => setRevision((n) => n + 1), []);

  useEffect(() => subscribeIdeateCloud(refresh), [refresh]);

  useEffect(() => {
    installSyncFlushTriggers();
  }, []);

  useEffect(() => {
    const syncAuth = () => {
      const next = hasIdeateCloudSession();
      setSignedIn((prev) => {
        if (prev === next) return prev;
        clearIdeateCloudSessionCache();
        // Do NOT wipe Ideate here. Explicit Log out already calls
        // wipeIdeateDeviceData via clearMedimadeSession.
        setAuthEpoch((e) => e + 1);
        return next;
      });
    };
    void import("@/lib/auth-session").then((m) =>
      m.ensureMedimadeSession().finally(syncAuth),
    );
    window.addEventListener("medimade-session-changed", syncAuth);
    return () =>
      window.removeEventListener("medimade-session-changed", syncAuth);
  }, []);

  /** App open / session change: device copy first, then cloud. */
  useEffect(() => {
    let alive = true;
    void (async () => {
      if (!isMedimadeSessionActive()) {
        setSignedIn(false);
        setReady(true);
        setRevision((n) => n + 1);
        return;
      }
      const painted = await hydrateIdeateFromDeviceCache();
      if (!alive) return;
      if (painted) {
        setReady(true);
        setRevision((n) => n + 1);
      }

      const auth = await import("@/lib/auth-session");
      await auth.ensureMedimadeSession();
      if (
        isMedimadeSessionActive() &&
        !isMedimadeAccessJwtUsable(getMedimadeSessionJwt()) &&
        !isAppOffline()
      ) {
        await auth.ensureMedimadeSession({ force: true });
      }
      if (!alive) return;
      setSignedIn(hasIdeateCloudSession());

      const result = await pullIdeateStoreFromCloud();
      if (!alive) return;
      if (!result.applied && !signedInIdeateMemoryHasContent()) {
        console.warn("[ideate] no cloud or device copy yet", result);
      }
      bootedRef.current = true;
      setReady(true);
      setRevision((n) => n + 1);
    })();
    return () => {
      alive = false;
    };
  }, [authEpoch]);

  /** Every screen load: re-fetch. Leaving a screen: send pending edits now. */
  useEffect(() => {
    if (bootedRef.current && hasIdeateCloudSession()) {
      void pullIdeateStoreFromCloud();
    }
    return () => {
      void flushIdeatePendingNow();
    };
  }, [pathname]);

  /** Foreground and back-online: re-fetch. */
  useEffect(() => {
    const revalidate = () => {
      if (!bootedRef.current || !hasIdeateCloudSession()) return;
      if (document.visibilityState !== "visible" || isAppOffline()) return;
      void pullIdeateStoreFromCloud();
    };
    document.addEventListener("visibilitychange", revalidate);
    const unsub = subscribeAppOnline(revalidate);
    return () => {
      document.removeEventListener("visibilitychange", revalidate);
      unsub();
    };
  }, []);

  return (
    <IdeateCloudContext.Provider
      value={{ ready, signedIn, revision, refresh }}
    >
      {children}
    </IdeateCloudContext.Provider>
  );
}
