/**
 * Bottom offset for a fixed chat composer: native keyboard, or the mobile
 * tab / create-flow footer pill when the keyboard is closed.
 */

import { useEffect, useRef, useState } from "react";
import {
  APP_MOBILE_TAB_BAR_CHANGED,
  APP_MOBILE_TAB_BAR_GAP_PX,
  getAppMobileTabBarState,
  mobileTabContentClearancePx,
} from "@/lib/app-mobile-tab-bar";
import {
  NATIVE_KEYBOARD_EVENT,
  isNativeApp,
  isNativeKeyboardOpen,
  type NativeKeyboardDetail,
} from "@/lib/native/native-bridge";

export function useComposerDockBottom(enabled: boolean): number {
  const [bottom, setBottom] = useState(() =>
    enabled ? mobileTabContentClearancePx() : 0,
  );
  const nativeKbH = useRef(0);

  useEffect(() => {
    if (!enabled) {
      setBottom(0);
      return;
    }
    const sync = () => {
      const vv = window.visualViewport;
      const vvLift = vv
        ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop)
        : 0;
      // Overlay keyboard (KeyboardResize.None): trust native open/height only.
      // vvLift often sticks after dismiss and left a cream gap above the tab bar.
      const keyboardLift = isNativeApp()
        ? isNativeKeyboardOpen()
          ? nativeKbH.current
          : 0
        : vvLift;
      if (keyboardLift > 48) {
        setBottom(keyboardLift + APP_MOBILE_TAB_BAR_GAP_PX);
        return;
      }
      const tab = getAppMobileTabBarState();
      // offsetPx is already mobileTabContentClearancePx() (includes GAP once).
      // Don't add GAP again — that left a wasted cream strip above the tab pill.
      setBottom(
        tab.visible ? tab.offsetPx : mobileTabContentClearancePx(),
      );
    };
    sync();
    const onNativeKb = (e: Event) => {
      const detail = (e as CustomEvent<NativeKeyboardDetail>).detail;
      nativeKbH.current = detail.open ? detail.heightPx || 0 : 0;
      if (!detail.open) nativeKbH.current = 0;
      sync();
    };
    window.addEventListener(APP_MOBILE_TAB_BAR_CHANGED, sync);
    window.addEventListener(NATIVE_KEYBOARD_EVENT, onNativeKb);
    window.visualViewport?.addEventListener("resize", sync);
    window.visualViewport?.addEventListener("scroll", sync);
    window.addEventListener("resize", sync);
    return () => {
      window.removeEventListener(APP_MOBILE_TAB_BAR_CHANGED, sync);
      window.removeEventListener(NATIVE_KEYBOARD_EVENT, onNativeKb);
      window.visualViewport?.removeEventListener("resize", sync);
      window.visualViewport?.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
    };
  }, [enabled]);

  return bottom;
}
