/**
 * Shared mobile status-bar fill (scroll-driven) — COMMENTED OUT.
 * Reverted: status bar / safe area stays fully transparent at all times
 * (consciously-home-dashboard / home-sections band + follow-up scroll fill).
 */

/*
import { useEffect } from "react";
import { usePathname } from "@/lib/spa-nav";

const OVERVIEW_HERO_NAVY = "#1E232E";

function pageBackground(): string {
  const raw = getComputedStyle(document.documentElement)
    .getPropertyValue("--background")
    .trim();
  return raw || "#F8F1E4";
}

function safeAreaTopPx(): number {
  const probe = document.createElement("div");
  probe.style.cssText =
    "position:fixed;visibility:hidden;height:env(safe-area-inset-top,0px)";
  document.body.appendChild(probe);
  const h = probe.getBoundingClientRect().height;
  probe.remove();
  return h || 0;
}

function heroFillUnderStatusBar(safeTop: number): string | null {
  const overview = document.querySelector<HTMLElement>(
    "[data-overview-hero-fullbleed]",
  );
  if (overview) {
    const rect = overview.getBoundingClientRect();
    if (rect.bottom > safeTop && rect.top < window.innerHeight) {
      return OVERVIEW_HERO_NAVY;
    }
  }

  const lifeCap = document.querySelector<HTMLElement>(
    "[data-life-area-colour-cap]",
  );
  if (lifeCap) {
    const rect = lifeCap.getBoundingClientRect();
    if (rect.bottom > safeTop) {
      const bg = getComputedStyle(lifeCap).backgroundColor;
      if (bg && bg !== "rgba(0, 0, 0, 0)" && bg !== "transparent") return bg;
    }
  }

  const heal =
    document.documentElement.style
      .getPropertyValue("--heal-item-hero-overscroll")
      .trim() ||
    getComputedStyle(document.documentElement)
      .getPropertyValue("--heal-item-hero-overscroll")
      .trim();
  if (heal && document.documentElement.dataset.healItemHero === "1") {
    return heal;
  }

  return null;
}

export function useAppStatusBarScrollFill(enabled = true): void {
  const pathname = usePathname();

  useEffect(() => {
    if (!enabled) return;
    if (typeof window === "undefined") return;

    const root = () =>
      document.querySelector<HTMLElement>("[data-app-scroll-root]");

    const sync = () => {
      const el = root();
      const scrollTop = el?.scrollTop ?? window.scrollY ?? 0;
      const needsFill = scrollTop > 1;
      const safeTop = Math.max(safeAreaTopPx(), 1);
      const heroColor = heroFillUnderStatusBar(safeTop);
      const fill = heroColor ?? pageBackground();

      document.documentElement.style.setProperty(
        "--app-status-bar-fill",
        fill,
      );
      document.documentElement.style.setProperty(
        "--app-status-bar-fill-opacity",
        needsFill ? "1" : "0",
      );
    };

    sync();
    const raf = window.requestAnimationFrame(sync);

    const onScroll = () => sync();
    const scrollEl = root();
    const target: HTMLElement | Window = scrollEl ?? window;
    target.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);

    return () => {
      window.cancelAnimationFrame(raf);
      target.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      document.documentElement.style.removeProperty("--app-status-bar-fill");
      document.documentElement.style.removeProperty(
        "--app-status-bar-fill-opacity",
      );
    };
  }, [enabled, pathname]);
}
*/

export {};
