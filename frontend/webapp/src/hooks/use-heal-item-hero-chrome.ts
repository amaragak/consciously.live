/**
 * Heal item hero full-bleed chrome (consciously-heal-item-hero-fullbleed).
 * Light status-bar / theme-color in the item's dark colour while the hero is
 * on screen; cream after. Overscroll uses the same colour via CSS var.
 */

import { useEffect, type RefObject } from "react";
import { holdNativeDarkSurface } from "@/lib/native/native-bridge";

const CREAM = "#F8F1E4";
const DARK_FALLBACK = "#1E232E";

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
  if (scheme === "dark") return DARK_FALLBACK;
  return CREAM;
}

/**
 * While `heroRef` intersects the scrollport, hold light status-bar content
 * and the item colour as theme-color / overscroll. Updates live when
 * `heroColor` changes (swatch pick).
 */
export function useHealItemHeroChrome(
  heroRef: RefObject<HTMLElement | null>,
  heroColor: string,
  enabled = true,
): void {
  useEffect(() => {
    if (!enabled) return;
    const el = heroRef.current;
    if (!el) return;

    const meta = ensureThemeMeta();
    const prevTheme = meta.getAttribute("content");
    let releaseDark: (() => void) | null = null;
    let on = false;

    const applyColor = (color: string) => {
      meta.setAttribute("content", color);
      document.documentElement.style.setProperty(
        "--heal-item-hero-overscroll",
        color,
      );
    };

    const setOn = (next: boolean) => {
      if (next === on) {
        if (next) applyColor(heroColor);
        return;
      }
      on = next;
      if (next) {
        applyColor(heroColor);
        document.documentElement.dataset.healItemHero = "1";
        if (!releaseDark) releaseDark = holdNativeDarkSurface();
      } else {
        meta.setAttribute("content", creamThemeColor());
        delete document.documentElement.dataset.healItemHero;
        document.documentElement.style.removeProperty(
          "--heal-item-hero-overscroll",
        );
        releaseDark?.();
        releaseDark = null;
      }
    };

    const scrollRoot =
      el.closest("[data-app-scroll-root]") ??
      document.querySelector("[data-app-scroll-root]");

    const sync = () => {
      const rect = el.getBoundingClientRect();
      // Match overview: clear once hero is past the floating header, so
      // cream below the item hero isn't painted over a leftover navy root.
      const headerH =
        parseFloat(
          getComputedStyle(document.documentElement)
            .getPropertyValue("--app-header-h")
            .trim(),
        ) || 0;
      setOn(rect.bottom > headerH && rect.top < window.innerHeight);
    };

    sync();

    const io = new IntersectionObserver(() => sync(), {
      root: scrollRoot instanceof Element ? scrollRoot : null,
      threshold: [0, 0.01, 1],
    });
    io.observe(el);

    const onScroll = () => sync();
    const rootEl = scrollRoot instanceof Element ? scrollRoot : window;
    rootEl.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);

    return () => {
      io.disconnect();
      rootEl.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      releaseDark?.();
      delete document.documentElement.dataset.healItemHero;
      document.documentElement.style.removeProperty(
        "--heal-item-hero-overscroll",
      );
      if (prevTheme) meta.setAttribute("content", prevTheme);
      else meta.setAttribute("content", creamThemeColor());
    };
  }, [heroRef, enabled, heroColor]);
}
