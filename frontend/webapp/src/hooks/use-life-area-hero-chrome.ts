/**
 * Life area page chrome (consciously-lifearea-fade-handoff).
 *
 * 1) Status bar / theme-color: light for the whole visit — the colour cap keeps
 *    area colour behind the status bar and top bar.
 * 2) Scroll-root paint: ONLY while scrollTop is ~0 (top rubber-band). Bottom
 *    overscroll stays cream.
 *
 * Was: toggle status from hero intersection; was: Heal chrome painting the
 * whole scroll-root while a sticky band stayed on screen (bottom brown creep).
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
 * @param anchorRef — any element on the life area page (for finding the scroll root)
 * @param heroColor — area dark colour
 */
export function useLifeAreaHeroChrome(
  anchorRef: RefObject<HTMLElement | null>,
  heroColor: string,
  enabled = true,
): void {
  useEffect(() => {
    if (!enabled) return;
    const el = anchorRef.current;
    if (!el) return;

    const meta = ensureThemeMeta();
    const prevTheme = meta.getAttribute("content");
    const releaseDark = holdNativeDarkSurface();
    let rootPaint = false;

    meta.setAttribute("content", heroColor);

    const scrollRoot =
      el.closest("[data-app-scroll-root]") ??
      document.querySelector("[data-app-scroll-root]");
    const rootEl = scrollRoot instanceof HTMLElement ? scrollRoot : null;

    const applyRootColor = (color: string) => {
      document.documentElement.style.setProperty(
        "--heal-item-hero-overscroll",
        color,
      );
    };

    const setRootPaint = (on: boolean) => {
      if (on === rootPaint) {
        if (on) applyRootColor(heroColor);
        return;
      }
      rootPaint = on;
      if (on) {
        applyRootColor(heroColor);
        document.documentElement.dataset.healItemHero = "1";
      } else {
        delete document.documentElement.dataset.healItemHero;
        document.documentElement.style.removeProperty(
          "--heal-item-hero-overscroll",
        );
      }
    };

    /* Top sentinel lives in the page markup ([data-life-area-top-sentinel]). */
    const sentinel =
      (el.matches?.("[data-life-area-top-sentinel]") ? el : null) ??
      el.querySelector("[data-life-area-top-sentinel]") ??
      rootEl?.querySelector("[data-life-area-top-sentinel]");
    if (!(sentinel instanceof Element)) {
      setRootPaint(true);
      return () => {
        releaseDark();
        delete document.documentElement.dataset.healItemHero;
        document.documentElement.style.removeProperty(
          "--heal-item-hero-overscroll",
        );
        if (prevTheme) meta.setAttribute("content", prevTheme);
        else meta.setAttribute("content", creamThemeColor());
      };
    }

    const io = new IntersectionObserver(
      ([entry]) => {
        setRootPaint(Boolean(entry?.isIntersecting));
      },
      { root: rootEl, threshold: [0, 1] },
    );
    io.observe(sentinel);
    setRootPaint(true);

    return () => {
      io.disconnect();
      releaseDark();
      delete document.documentElement.dataset.healItemHero;
      document.documentElement.style.removeProperty(
        "--heal-item-hero-overscroll",
      );
      if (prevTheme) meta.setAttribute("content", prevTheme);
      else meta.setAttribute("content", creamThemeColor());
    };
  }, [anchorRef, enabled, heroColor]);
}
