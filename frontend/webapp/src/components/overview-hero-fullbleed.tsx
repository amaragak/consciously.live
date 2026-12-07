/**
 * Full-bleed overview hero shell (consciously-heroes-fullbleed-all).
 * Same treatment as Manifest: under status / top bar on mobile, content-column
 * flush on desktop, navy overscroll, paisley + top linear fade.
 */

import { useRef, type ReactNode } from "react";
import {
  OVERVIEW_HERO_NAVY,
  useOverviewHeroChrome,
} from "@/hooks/use-overview-hero-chrome";

export { OVERVIEW_HERO_NAVY };

export function OverviewHeroFullBleed({
  children,
  className,
  contentClassName,
  "aria-label": ariaLabel,
}: {
  children: ReactNode;
  className?: string;
  contentClassName?: string;
  "aria-label"?: string;
}) {
  const heroRef = useRef<HTMLElement>(null);
  useOverviewHeroChrome(heroRef);

  return (
    <section
      ref={heroRef}
      data-overview-hero-fullbleed
      aria-label={ariaLabel}
      /* overflow-x-clip so the upward navy extender paints into rubber-band
         (consciously-manifest-hero-fullbleed-fix). Was: overflow-hidden. */
      className={[
        "relative -mt-[var(--app-header-h)] w-full overflow-x-clip overflow-y-visible rounded-none bg-[var(--overview-hero-navy,#1E232E)] text-white md:mt-0",
        className ?? "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {/* Navy (+ paisley) well above the hero for WKWebView / Safari overscroll. */}
      <div
        className="pointer-events-none absolute inset-x-0 bottom-full h-[150vh] bg-[var(--overview-hero-navy,#1E232E)]"
        aria-hidden
      />
      <div
        className="navy-paisley-plate pointer-events-none absolute inset-x-0 bottom-0"
        style={{ top: "-150vh" }}
        aria-hidden
      />
      {/* Linear fade: solid navy at top → transparent (consciously-heroes-fullbleed-all). */}
      <div className="overview-hero-paisley-fade pointer-events-none absolute inset-0 z-[1]" aria-hidden />
      {/* Was: +2rem below header (fullbleed). Fix: ~half → one section gap (+1rem). */}
      <div
        className={[
          "relative z-[2] mx-auto w-full max-w-6xl px-4 pb-4 pt-[calc(var(--app-header-h)+1rem)] sm:px-6 md:px-7 md:pb-6 md:pt-6",
          contentClassName ?? "",
        ]
          .filter(Boolean)
          .join(" ")}
      >
        {children}
      </div>
    </section>
  );
}

/** Cream page sheet below a full-bleed hero (bottom overscroll stays cream). */
export function OverviewHeroCreamSheet({
  children,
  className,
  contentClassName,
}: {
  children: ReactNode;
  className?: string;
  contentClassName?: string;
}) {
  return (
    <div
      className={["relative flex w-full flex-col bg-background", className ?? ""]
        .filter(Boolean)
        .join(" ")}
    >
      {/* Was: absolute top-full h-[100vh] cream extender — expanded scrollHeight.
          Was: min-h-[100dvh] — dead cream gap when more page content follows
          (e.g. Manifest affirmations). Tab-aware pb keeps last cream items clear. */}
      <div
        className={[
          "relative z-[1] mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 pt-4 pb-[calc(var(--app-mobile-tab-h,5.5rem)+1.5rem)] sm:px-6 sm:pb-10 md:pb-10",
          contentClassName ?? "",
        ]
          .filter(Boolean)
          .join(" ")}
      >
        {children}
      </div>
    </div>
  );
}
