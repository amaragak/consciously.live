"use client";

import { usePathname } from "@/lib/spa-nav";
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { AppFooter } from "@/components/app-footer";
import { shouldShowAppFooter, shouldUseDocumentScroll } from "@/lib/app-footer-visibility";
import { isMarketingHeroRoute } from "@/lib/marketing-hero-routes";

function usePatternTileHeight(
  contentRef: React.RefObject<HTMLDivElement | null>,
  enabled: boolean,
) {
  const [heightPx, setHeightPx] = useState(0);

  useLayoutEffect(() => {
    if (!enabled) {
      setHeightPx(0);
      return;
    }

    const el = contentRef.current;
    if (!el) return;

    const measure = () => {
      setHeightPx(Math.max(el.scrollHeight, el.offsetHeight));
    };

    measure();

    const ro = new ResizeObserver(measure);
    ro.observe(el);

    const mo = new MutationObserver(measure);
    mo.observe(el, {
      childList: true,
      subtree: true,
      attributes: true,
      characterData: true,
    });

    return () => {
      ro.disconnect();
      mo.disconnect();
    };
  }, [contentRef, enabled]);

  return heightPx;
}

export function MainShell({
  children,
  layout = "default",
}: {
  children: ReactNode;
  /** Signed-in app: flush-left content column + right-only pattern gutter. */
  layout?: "default" | "app";
}) {
  const pathname = usePathname() || "/";
  const isHeroPage =
    layout !== "app" && isMarketingHeroRoute(pathname);
  const showFooter = shouldShowAppFooter(pathname, layout);
  const documentScroll = shouldUseDocumentScroll(pathname, layout);
  const contentRef = useRef<HTMLDivElement>(null);
  const patternTileActive = !isHeroPage;
  const tileHeightPx = usePatternTileHeight(contentRef, patternTileActive);

  /* Navy must not carry across routes (consciously-navy-background-fix).
     Clears leftover overview/rubber-band inline paint + dataset flags. */
  useLayoutEffect(() => {
    const root = document.querySelector<HTMLElement>("[data-app-scroll-root]");
    if (root?.style.backgroundColor) root.style.backgroundColor = "";
    if (!document.querySelector("[data-overview-hero-fullbleed]")) {
      delete document.documentElement.dataset.overviewHeroNavy;
      delete document.documentElement.dataset.manifestHeroNavy;
    }
  }, [pathname]);

  /**
   * Document scroll: content grows with the page.
   * Immersive fill: full-height workspaces with their own internal overflow
   * (create / journal / chat / focus).
   * The floating library strip is fixed overlay only — never pad <main> for it
   * (that was stretching the page background under the strip).
   * Focus uses the same signed-in page pattern fade as dashboard / journal / etc.
   */

  return (
    <main
      className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden overflow-y-auto overscroll-y-contain bg-background max-md:pt-[var(--app-header-h)]"
      data-page-kind={isHeroPage ? "hero" : "standard"}
      data-app-layout={layout === "app" ? "signed-in" : undefined}
      data-app-scroll-root=""
    >
      {patternTileActive && tileHeightPx > 0 ? (
        <div
          className="page-pattern-tile"
          aria-hidden
          style={{ height: `${tileHeightPx}px` }}
        />
      ) : null}
      <div
        ref={contentRef}
        className={
          documentScroll
            ? "relative z-[1] flex w-full min-h-full min-w-0 max-w-full flex-col"
            : "relative z-[1] flex min-h-0 min-w-0 w-full max-w-full flex-1 flex-col"
        }
      >
        {children}
        {showFooter ? <AppFooter /> : null}
        {/*
          In-flow clearance so the last page item can scroll fully above the
          floating tab bar. Padding on <main> is not reliably scrollable with
          flex + overflow children (manifest / life-area), especially on WKWebView.
        */}
        {layout === "app" ? (
          <div
            aria-hidden
            data-app-mobile-tab-clearance=""
            className="pointer-events-none w-full shrink-0 md:hidden"
            style={{
              height:
                "calc(var(--app-mobile-tab-h, 0px) + var(--app-mobile-mini-player-h, 0px))",
            }}
          />
        ) : null}
      </div>
    </main>
  );
}
