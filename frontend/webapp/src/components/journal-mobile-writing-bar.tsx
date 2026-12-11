"use client";

import { guestWritingDone } from "@/lib/shared-guest";
import {
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import {
  APP_MOBILE_TAB_BAR_GAP_PX,
  APP_MOBILE_TAB_BAR_H_PX,
  APP_MOBILE_TAB_PILL_INSET_PX,
  readMobileTabPillBottomOffsetPx,
  setAppMobileTabBarState,
} from "@/lib/app-mobile-tab-bar";
import {
  NATIVE_KEYBOARD_EVENT,
  hideSoftwareKeyboard,
  isNativeApp,
  isNativeKeyboardOpen,
  type NativeKeyboardDetail,
} from "@/lib/native/native-bridge";

type Props = {
  children: ReactNode;
  /**
   * When true (journal entry with Keyboard.resize native), the pill docks to
   * the bottom of the resized web view — do not also lift by keyboard height.
   */
  nativeResize?: boolean;
  /** Notify parent when the software keyboard is open (caret scroll, etc.). */
  onKeyboardOpenChange?: (open: boolean) => void;
  /** Optional strip docked just above the pill (e.g. "From your theme … · Back"). */
  aboveBar?: ReactNode;
  /**
   * Optional strip docked under the writing pill (e.g. Create Back/Next).
   * Hidden while the keyboard is open so formatting stays closest to the keys.
   */
  belowBar?: ReactNode;
};

function readViewportKeyboardOpen(): boolean {
  if (typeof window === "undefined") return false;
  if (isNativeApp() && isNativeKeyboardOpen()) return true;
  const vv = window.visualViewport;
  if (!vv) return false;
  const occluded = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
  return occluded > 80;
}

/**
 * Floating writing tools pill — same slot as the tab bar. Stays visible above
 * the keyboard. While the keyboard is open, adds a Done control beside Prompts.
 */
export function JournalMobileWritingBar({
  children,
  nativeResize = false,
  onKeyboardOpenChange,
  aboveBar,
  belowBar,
}: Props) {
  const [bottomPx, setBottomPx] = useState(readMobileTabPillBottomOffsetPx());
  const [keyboardOpen, setKeyboardOpen] = useState(readViewportKeyboardOpen);
  const showBelowBar = Boolean(belowBar) && !keyboardOpen;
  const belowLiftPx = showBelowBar
    ? APP_MOBILE_TAB_BAR_H_PX + APP_MOBILE_TAB_BAR_GAP_PX
    : 0;

  useEffect(() => {
    onKeyboardOpenChange?.(keyboardOpen);
  }, [keyboardOpen, onKeyboardOpenChange]);

  useEffect(() => {
    // offsetPx: 0 — do not reserve solid main padding behind the pill; the
    // entry card scrolls underneath with only a soft fade (see veil below).
    const dockBottom = () => {
      const bottomOffsetPx = readMobileTabPillBottomOffsetPx();
      setBottomPx(bottomOffsetPx);
      setAppMobileTabBarState({
        visible: true,
        offsetPx: 0,
        bottomOffsetPx,
      });
    };

    const sync = () => {
      const vv = window.visualViewport;
      const occluded =
        vv != null
          ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop)
          : 0;
      const open =
        (isNativeApp() && isNativeKeyboardOpen()) || occluded > 80;
      setKeyboardOpen(open);

      // Native resize / Android adjustResize: web view already ends above the
      // keyboard — keep the pill at the viewport bottom.
      if (nativeResize && isNativeApp()) {
        dockBottom();
        return;
      }

      if (occluded > 80) {
        const bottom = Math.max(8, occluded + 8);
        setBottomPx(bottom);
        setAppMobileTabBarState({
          visible: true,
          offsetPx: 0,
          bottomOffsetPx: bottom,
        });
        return;
      }
      if (isNativeApp() && isNativeKeyboardOpen()) {
        /* native event handler sets bottom from keyboard height when overlaying */
        return;
      }
      dockBottom();
    };

    sync();
    const vv = window.visualViewport;
    vv?.addEventListener("resize", sync);
    vv?.addEventListener("scroll", sync);
    window.addEventListener("resize", sync);

    const onNative = (e: Event) => {
      const detail = (e as CustomEvent<NativeKeyboardDetail>).detail;
      setKeyboardOpen(detail.open);
      if (nativeResize && isNativeApp()) {
        dockBottom();
        return;
      }
      if (detail.open) {
        const h = detail.heightPx ?? 0;
        setBottomPx(Math.max(8, h + 8));
        setAppMobileTabBarState({
          visible: true,
          offsetPx: 0,
          bottomOffsetPx: Math.max(8, h + 8),
        });
      } else {
        sync();
      }
    };
    if (isNativeApp()) {
      window.addEventListener(NATIVE_KEYBOARD_EVENT, onNative);
    }

    return () => {
      vv?.removeEventListener("resize", sync);
      vv?.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
      window.removeEventListener(NATIVE_KEYBOARD_EVENT, onNative);
      setAppMobileTabBarState({
        visible: false,
        offsetPx: 0,
        bottomOffsetPx: 0,
      });
    };
  }, [nativeResize]);

  const writingBottomPx = bottomPx + belowLiftPx;
  const chrome = (
    <>
      {/*
        Previous soft fade behind the writing pill — removed so page content
        shows around it (consciously-mobile-header-subtabs-v2).
      */}
      {aboveBar ? (
        <div
          className="fixed z-[120] md:hidden"
          style={{
            left: APP_MOBILE_TAB_PILL_INSET_PX,
            right: APP_MOBILE_TAB_PILL_INSET_PX,
            bottom: writingBottomPx + APP_MOBILE_TAB_BAR_H_PX + APP_MOBILE_TAB_BAR_GAP_PX,
          }}
        >
          {aboveBar}
        </div>
      ) : null}
      <div
        className="fixed z-[120] border border-border bg-card shadow-[0_10px_28px_-12px_rgb(0_0_0_/_0.35)] md:hidden"
        style={{
          left: APP_MOBILE_TAB_PILL_INSET_PX,
          right: APP_MOBILE_TAB_PILL_INSET_PX,
          bottom: writingBottomPx,
          height: APP_MOBILE_TAB_BAR_H_PX,
          borderRadius: 9999,
        }}
        role="toolbar"
        aria-label="Writing tools"
      >
        <div className="flex h-full w-full items-center gap-1 px-2">
          {children}
          {keyboardOpen ? (
            <button
              type="button"
              aria-label="Done"
              title="Done"
              className="inline-flex h-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border px-3 text-[13px] font-semibold text-foreground transition-colors hover:border-accent/40"
              onMouseDown={(e) => {
                // Keep caret/selection in the editor; don't steal focus first.
                e.preventDefault();
              }}
              onClick={() => {
                hideSoftwareKeyboard();
                // Shared guest: Done opens "Keep this entry" (draft stays local).
                guestWritingDone("keep_entry");
              }}
            >
              Done
            </button>
          ) : null}
        </div>
      </div>
      {showBelowBar ? (
        <div
          className="fixed z-[120] md:hidden"
          style={{
            left: APP_MOBILE_TAB_PILL_INSET_PX,
            right: APP_MOBILE_TAB_PILL_INSET_PX,
            bottom: bottomPx,
            height: APP_MOBILE_TAB_BAR_H_PX,
          }}
        >
          {belowBar}
        </div>
      ) : null}
    </>
  );

  return typeof document !== "undefined"
    ? createPortal(chrome, document.body)
    : chrome;
}
