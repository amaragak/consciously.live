/**
 * Overview hero chrome (consciously-heroes-fullbleed-all).
 *
 * Two separate jobs — do not conflate them:
 * 1) Status bar / theme-color: light text while the hero sits under the header.
 * 2) Scroll-root navy: ONLY while scrollTop is ~0, so top rubber-band is navy.
 *    Never leave the whole page navy just because a tall hero is still on screen
 *    (that painted navy under Affirmations / Foundations).
 */

import { useEffect, type RefObject } from "react";
import { holdNativeDarkSurface } from "@/lib/native/native-bridge";

/** Standard overview hero navy (consciously-heroes-fullbleed-all). */
export const OVERVIEW_HERO_NAVY = "#1E232E";
const CREAM = "#F8F1E4";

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
      } else {
        delete document.documentElement.dataset.overviewHeroNavy;
        delete document.documentElement.dataset.manifestHeroNavy;
      }
    };

    const sync = () => {
      const rect = el.getBoundingClientRect();
      const headerH = headerHeightPx();
      const heroUnderHeader =
        rect.bottom > headerH && rect.top < window.innerHeight;
      setStatusOnHero(heroUnderHeader);

      // Was: set navy for the whole scroll root whenever heroUnderHeader —
      // tall manifesto+story kept navy under Affirmations. Only at page top.
      const atTop = (rootEl?.scrollTop ?? window.scrollY) <= 1;
      setRootNavy(atTop && heroUnderHeader);
    };

    sync();

    const io = new IntersectionObserver(() => sync(), {
      root: rootEl,
      threshold: [0, 0.01, 1],
    });
    io.observe(el);

    const onScroll = () => sync();
    const target: HTMLElement | Window = rootEl ?? window;
    target.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);

    return () => {
      io.disconnect();
      target.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      releaseDark?.();
      delete document.documentElement.dataset.overviewHeroNavy;
      delete document.documentElement.dataset.manifestHeroNavy;
      if (prevTheme) meta.setAttribute("content", prevTheme);
      else meta.setAttribute("content", creamThemeColor());
    };
  }, [heroRef, enabled]);
}

/** @deprecated Prefer useOverviewHeroChrome (consciously-heroes-fullbleed-all). */
export const useManifestHeroChrome = useOverviewHeroChrome;
