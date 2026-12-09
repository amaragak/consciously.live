/**
 * Shared app toast — card (not pill), above tab bar / docked chrome.
 */

import { Check, CloudOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  dismissAppToast,
  subscribeAppToast,
  type AppToastNotice,
} from "@/lib/app-toast";

const DISMISS_MS = 4000;
const DISMISS_WITH_ACTION_MS = 6000;
const DISMISS_OFFLINE_MS = 3000;

export function AppToastHost() {
  const [notice, setNotice] = useState<AppToastNotice | null>(null);
  const [visible, setVisible] = useState(false);
  const touchY = useRef<number | null>(null);

  useEffect(() => subscribeAppToast(setNotice), []);

  useEffect(() => {
    if (!notice) {
      setVisible(false);
      return;
    }
    setVisible(false);
    const show = window.requestAnimationFrame(() => setVisible(true));
    const ms =
      notice.durationMs ??
      (notice.variant === "offline"
        ? DISMISS_OFFLINE_MS
        : notice.action
          ? DISMISS_WITH_ACTION_MS
          : DISMISS_MS);
    const t = window.setTimeout(() => dismissAppToast(), ms);
    return () => {
      window.cancelAnimationFrame(show);
      window.clearTimeout(t);
    };
  }, [notice?.id]);

  if (!notice) return null;

  const offline = notice.variant === "offline";

  return (
    <div
      role="status"
      aria-live="polite"
      className={`pointer-events-auto fixed inset-x-4 z-[300] transition-[transform,opacity] duration-300 ease-out md:inset-x-auto md:left-1/2 md:w-max md:max-w-md md:-translate-x-1/2 ${
        visible ? "translate-y-0 opacity-100" : "translate-y-3 opacity-0"
      }`}
      style={{
        bottom:
          "calc(var(--app-mobile-tab-h, 0px) + var(--app-mobile-mini-player-h, 0px) + var(--app-toast-dock-extra, 0px) + 12px)",
      }}
      onTouchStart={(e) => {
        touchY.current = e.touches[0]?.clientY ?? null;
      }}
      onTouchEnd={(e) => {
        const start = touchY.current;
        touchY.current = null;
        if (start == null) return;
        const end = e.changedTouches[0]?.clientY;
        if (end != null && end - start > 40) dismissAppToast();
      }}
    >
      <div className="flex w-full items-start gap-3 rounded-2xl bg-[var(--nav-sidebar,#1E232E)] px-4 py-3 text-left text-white shadow-[0_10px_28px_-12px_rgb(0_0_0_/_0.45)]">
        <span
          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center ${
            offline
              ? "text-[color:var(--nav-foreground,#F3EDE2)]"
              : "rounded-full bg-success/20 text-success"
          }`}
          aria-hidden
        >
          {offline ? (
            <CloudOff className="h-3.5 w-3.5" strokeWidth={2} />
          ) : (
            <Check className="h-3 w-3" strokeWidth={3} />
          )}
        </span>
        <p className="min-w-0 flex-1 text-[15px] leading-snug text-white/95">
          {notice.message}
        </p>
        {notice.action ? (
          <button
            type="button"
            className="shrink-0 self-center text-[15px] font-semibold text-[color:var(--gold,#C4A574)] hover:opacity-90"
            onClick={() => {
              const fn = notice.action?.onClick;
              dismissAppToast();
              fn?.();
            }}
          >
            {notice.action.label}
          </button>
        ) : null}
      </div>
    </div>
  );
}
