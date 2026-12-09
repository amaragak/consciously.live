/**
 * Overview hero chrome (consciously-heroes-fullbleed-all).
 *
 * Two separate jobs — do not conflate them:
 * 1) Status bar / theme-color: light text while the hero sits under the header
 *    (or while latched at page top — rubber-band must not flash cream).
 * 2) Scroll-root navy: ONLY while at page top, so top rubber-band is navy.
 *    Never leave the whole page navy just because a tall hero is still on screen
 *    (that painted navy under Affirmations / Foundations).
 *
 * Clearing root navy on scroll events caused a navy→cream→navy flash: WKWebView
 * rubber-band / fling settle briefly reports scrollTop above 0. Turn navy on
 * immediately at top; only clear after scroll has ended and we're still away.
 */

import { useEffect, type RefObject } from "react";
import { holdNativeDarkSurface } from "@/lib/native/native-bridge";

/** Standard overview hero navy (consciously-heroes-fullbleed-all). */
export const OVERVIEW_HERO_NAVY = "#1E232E";
const CREAM = "#F8F1E4";
/** Enter top-navy when scrollTop is at/near 0. */
const AT_TOP_ENTER_PX = 1;
/** Confirmed away from top (after scroll ends) before clearing navy. */
const AT_TOP_LEAVE_PX = 48;
/** Fallback when `scrollend` is missing. */
const CLEAR_DEBOUNCE_MS = 160;

function ensureThemeMeta(): HTMLMetaElement {
  let meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement("meta");
    meta.setAttribute("name", "theme-color");
    document.head.appendChild(meta);
  }
  return meta as HTMLMetaElement;
}

function creamThemeColor(): string {
  const scheme =
    document.documentElement.getAttribute("data-color-scheme") ||
    (document.documentElement.classList.contains("dark") ? "dark" : "hybrid");
  if (scheme === "dark") return OVERVIEW_HERO_NAVY;
  return CREAM;
}

function headerHeightPx(): number {
  return (
    parseFloat(
      getComputedStyle(document.documentElement)
        .getPropertyValue("--app-header-h")
        .trim(),
    ) || 0
  );
}

/**
 * Status bar follows the hero; scroll-root navy only at the top of the page.
 */
export function useOverviewHeroChrome(
  heroRef: RefObject<HTMLElement | null>,
  enabled = true,
): void {
  useEffect(() => {
    if (!enabled) return;
    const el = heroRef.current;
    if (!el) return;

    const meta = ensureThemeMeta();
    const prevTheme = meta.getAttribute("content");
    let releaseDark: (() => void) | null = null;
    let statusOnHero = false;
    let rootNavy = false;

    const scrollRoot =
      el.closest("[data-app-scroll-root]") ??
      document.querySelector("[data-app-scroll-root]");
    const rootEl = scrollRoot instanceof HTMLElement ? scrollRoot : null;

    const readScrollTop = () => rootEl?.scrollTop ?? window.scrollY ?? 0;

    let atTopLatched = readScrollTop() <= AT_TOP_ENTER_PX;
    let clearTimer: ReturnType<typeof setTimeout> | null = null;

    const setStatusOnHero = (on: boolean) => {
      if (on === statusOnHero) return;
      statusOnHero = on;
      if (on) {
        meta.setAttribute("content", OVERVIEW_HERO_NAVY);
        if (!releaseDark) releaseDark = holdNativeDarkSurface();
      } else {
        meta.setAttribute("content", creamThemeColor());
        releaseDark?.();
        releaseDark = null;
      }
    };

    const setRootNavy = (on: boolean) => {
      if (on === rootNavy) return;
      rootNavy = on;
      if (on) {
        document.documentElement.dataset.overviewHeroNavy = "1";
        document.documentElement.dataset.manifestHeroNavy = "1";
        /* Was: inline rootEl.style.backgroundColor = navy (rubber-band flash
           workaround). Survived navigation because cleanup never cleared it —
           Library / detail opened navy (consciously-navy-background-fix).
        if (rootEl) rootEl.style.backgroundColor = OVERVIEW_HERO_NAVY;
        */
      } else {
        delete document.documentElement.dataset.overviewHeroNavy;
        delete document.documentElement.dataset.manifestHeroNavy;
        /* if (rootEl) rootEl.style.backgroundColor = ""; */
      }
    };

    const cancelClear = () => {
      if (clearTimer != null) {
        clearTimeout(clearTimer);
        clearTimer = null;
      }
    };

    const applyLatched = (heroUnderHeader: boolean) => {
      // Root navy: scroll latch only — hero geometry flickered cream during
      // rubber-band even when scrollTop stayed ~0.
      setRootNavy(atTopLatched);
      // Status/theme: stay navy while latched at top so the safe-area strip
      // does not flash cream mid-bounce.
      setStatusOnHero(atTopLatched || heroUnderHeader);
    };

    const heroUnderHeaderNow = () => {
      const rect = el.getBoundingClientRect();
      const headerH = headerHeightPx();
      return rect.bottom > headerH && rect.top < window.innerHeight;
    };

    const latchOnIfAtTop = () => {
      if (readScrollTop() <= AT_TOP_ENTER_PX) {
        cancelClear();
        atTopLatched = true;
        applyLatched(heroUnderHeaderNow());
      }
    };

    const commitClearIfAway = () => {
      clearTimer = null;
      if (readScrollTop() > AT_TOP_LEAVE_PX) {
        atTopLatched = false;
      } else {
        atTopLatched = true;
      }
      applyLatched(heroUnderHeaderNow());
    };

    const scheduleClearCheck = () => {
      cancelClear();
      clearTimer = setTimeout(commitClearIfAway, CLEAR_DEBOUNCE_MS);
    };

    const syncHeroOnly = () => {
      applyLatched(heroUnderHeaderNow());
    };

    const onScroll = () => {
      // Turn navy on immediately when we hit the top; never clear mid-scroll
      // (rubber-band settle spikes scrollTop and was flashing cream).
      if (readScrollTop() <= AT_TOP_ENTER_PX) {
        latchOnIfAtTop();
        return;
      }
      if (atTopLatched && readScrollTop() > AT_TOP_LEAVE_PX) {
        scheduleClearCheck();
      }
      // Still update status from hero while away from top.
      if (!atTopLatched) setStatusOnHero(heroUnderHeaderNow());
    };

    const onScrollEnd = () => {
      cancelClear();
      commitClearIfAway();
    };

    latchOnIfAtTop();
    applyLatched(heroUnderHeaderNow());

    const io = new IntersectionObserver(() => syncHeroOnly(), {
      root: rootEl,
      threshold: [0, 0.01, 1],
    });
    io.observe(el);

    const target: HTMLElement | Window = rootEl ?? window;
    target.addEventListener("scroll", onScroll, { passive: true });
    target.addEventListener("scrollend", onScrollEnd as EventListener, {
      passive: true,
    } as AddEventListenerOptions);
    window.addEventListener("resize", syncHeroOnly);

    return () => {
      cancelClear();
      io.disconnect();
      target.removeEventListener("scroll", onScroll);
      target.removeEventListener("scrollend", onScrollEnd as EventListener);
      window.removeEventListener("resize", syncHeroOnly);
      releaseDark?.();
      delete document.documentElement.dataset.overviewHeroNavy;
      delete document.documentElement.dataset.manifestHeroNavy;
      /* Clear any leftover inline navy from the commented-out workaround. */
      if (rootEl) rootEl.style.backgroundColor = "";
      if (prevTheme) meta.setAttribute("content", prevTheme);
      else meta.setAttribute("content", creamThemeColor());
    };
  }, [heroRef, enabled]);
}

/** @deprecated Prefer useOverviewHeroChrome (consciously-heroes-fullbleed-all). */
export const useManifestHeroChrome = useOverviewHeroChrome;
