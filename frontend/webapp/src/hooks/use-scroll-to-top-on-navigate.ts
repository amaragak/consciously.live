/**
 * After a route change into a nested page, put the shell scroll back at the top.
 * Tab overviews keep {@link useTabScrollRestore} instead.
 */

import { useLayoutEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import {
  isTabScrollRestorePath,
  scrollAppToTop,
} from "@/lib/tab-scroll";

export function useScrollToTopOnNavigate(): void {
  const { pathname } = useLocation();
  const prevPath = useRef<string | null>(null);

  useLayoutEffect(() => {
    const prev = prevPath.current;
    prevPath.current = pathname;
    /* First paint — leave as-is (restore / cold load). */
    if (prev == null) return;
    if (prev === pathname) return;
    if (isTabScrollRestorePath(pathname)) return;
    scrollAppToTop();
  }, [pathname]);
}
