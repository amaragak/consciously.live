/**
 * Edge-to-edge offline / back-online bar under the tab bar
 * (consciously-offline-mode).
 */

import { Check, CloudOff } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  getAppOnlinePhase,
  installAppOnlineListeners,
  subscribeAppOnline,
} from "@/lib/app-online";
import { APP_MOBILE_TAB_BAR_CHANGED } from "@/lib/app-mobile-tab-bar";

const ACTIVE_H_FALLBACK_PX = 36;

export function AppOfflineBar() {
  const [phase, setPhase] = useState(getAppOnlinePhase);
  const barRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    installAppOnlineListeners();
    return subscribeAppOnline(() => setPhase(getAppOnlinePhase()));
  }, []);

  useLayoutEffect(() => {
    const el = barRef.current;
    if (!el) {
      document.documentElement.style.setProperty(
        "--app-offline-bar-h-active",
        `${ACTIVE_H_FALLBACK_PX}px`,
      );
      return;
    }
    const apply = () => {
      const h = Math.max(ACTIVE_H_FALLBACK_PX, Math.round(el.offsetHeight));
      document.documentElement.style.setProperty(
        "--app-offline-bar-h-active",
        `${h}px`,
      );
      window.dispatchEvent(new CustomEvent(APP_MOBILE_TAB_BAR_CHANGED));
    };
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => ro.disconnect();
  }, [phase]);

  const show = phase === "offline" || phase === "back_online";
  const synced = phase === "back_online";

  return (
    <div
      ref={barRef}
      role="status"
      aria-live="polite"
      className={`fixed inset-x-0 bottom-0 z-[121] md:hidden ${
        show
          ? "translate-y-0 opacity-100"
          : "pointer-events-none translate-y-full opacity-0"
      }`}
      style={{
        transition:
          "transform 280ms cubic-bezier(0.32, 0.72, 0, 1), opacity 280ms cubic-bezier(0.32, 0.72, 0, 1), background-color 200ms ease",
        backgroundColor: synced
          ? "var(--success, #067647)"
          : "var(--nav, #1E232E)",
        paddingBottom: "env(safe-area-inset-bottom, 0px)",
      }}
      aria-hidden={!show}
    >
      <div className="flex h-9 items-center justify-center gap-2 px-4 text-[13px] font-semibold text-[color:var(--nav-foreground,#F3EDE2)]">
        {synced ? (
          <>
            <Check className="size-3.5" strokeWidth={2.6} aria-hidden />
            Back online · Synced
          </>
        ) : (
          <>
            <CloudOff className="size-3.5" strokeWidth={2} aria-hidden />
            You&apos;re offline
          </>
        )}
      </div>
    </div>
  );
}
