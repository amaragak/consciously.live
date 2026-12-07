/**
 * Shared Heal item hero full-bleed shell (consciously-heal-item-hero-fullbleed).
 * Used by the standard item page and the sensitive / carrying page so both
 * get the same treatment (item colour, overscroll, status-bar chrome).
 *
 * Sticky colour strip under the top bar (consciously-headers-name-in-topbar).
 * Was: IntersectionObserver row fades under the bar — dropped.
 */

import {
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
/* Was: useHealItemHeroChrome — painted the scroll root while the hero was on
   screen; a sticky strip is always on screen, so bottom overscroll went dark. */
import { useLifeAreaHeroChrome } from "@/hooks/use-life-area-hero-chrome";
import {
  healItemHeroBase,
  healItemHeroGradient,
} from "@/lib/heal-item-colors";

/**
 * Sticky `top` is measured from inside the scroll root's padding (phones:
 * top bar height), so sticky offsets use `--stick-cap`, not the cap.
 */
const STICK_CAP_CLASS = "[--stick-cap:2px] md:[--stick-cap:0px]";

/** Slim strip of item colour left under the top bar once the hero has scrolled away. */
const BAND_PX = 8;

export function HealItemHeroFullBleed({
  colorId,
  eyebrow,
  title,
  children,
  contentClassName,
  "aria-label": ariaLabel,
}: {
  colorId: string | null | undefined;
  eyebrow: ReactNode;
  title: ReactNode;
  children: ReactNode;
  /** Replaces the default max-w-6xl (e.g. max-w-lg on carrying). */
  contentClassName?: string;
  "aria-label"?: string;
}) {
  const heroBase = healItemHeroBase(colorId);
  const heroGradient = healItemHeroGradient(colorId);
  const anchorRef = useRef<HTMLDivElement>(null);
  const heroRef = useRef<HTMLElement>(null);
  const [heroH, setHeroH] = useState(360);
  useLifeAreaHeroChrome(anchorRef, heroBase);

  const maxW = contentClassName ?? "max-w-6xl";
  const padX = "px-4 sm:px-6";
  const heroBg: CSSProperties = {
    backgroundColor: heroBase,
    backgroundImage: heroGradient,
  };

  useLayoutEffect(() => {
    const hero = heroRef.current;
    if (!hero) return;
    const measure = () => {
      if (hero.offsetHeight > 0) setHeroH(hero.offsetHeight);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(hero);
    return () => ro.disconnect();
  }, []);

  return (
    <>
      <div
        ref={anchorRef}
        data-life-area-top-sentinel
        aria-hidden
        className="pointer-events-none absolute left-0 top-0 h-px w-px opacity-0"
      />

      {/* Colour cap behind the status bar + top bar */}
      <div
        aria-hidden
        className="pointer-events-none fixed inset-x-0 top-0 z-[120] h-[calc(var(--app-header-h)+2px)] lg:left-[var(--app-sidebar-w,200px)]"
        style={heroBg}
      />

      <section
        ref={heroRef}
        data-heal-item-hero-fullbleed
        aria-label={ariaLabel}
        /* Was: inset rounded-[18px] card (consciously-heal-item-hero-flat).
           Was: overflow-x-clip relative block with children in one padded column. */
        className={`relative z-[3] -mt-[var(--app-header-h)] w-full overflow-x-clip overflow-y-visible rounded-none pt-[calc(var(--app-header-h)+1rem)] text-[#F3EDE2] md:mt-0 md:pt-6 ${STICK_CAP_CLASS}`}
        style={{
          position: "sticky",
          top: "calc(var(--stick-cap) + var(--band) - var(--hero-h))",
          ["--band" as string]: `${BAND_PX}px`,
          ["--hero-h" as string]: `${heroH}px`,
          ...heroBg,
        }}
      >
        <div
          className="pointer-events-none absolute inset-x-0 bottom-full h-[150vh]"
          style={{ backgroundColor: heroBase }}
          aria-hidden
        />

        <div className={`relative z-[1] ${padX}`}>
          <div className={`mx-auto w-full ${maxW}`}>{eyebrow}</div>
        </div>

        <h1
          className={`${padX} box-border w-full pb-1 pt-1.5 font-display text-[26px] leading-[1.1] lg:text-[32px]`}
        >
          <span className={`mx-auto block w-full ${maxW}`}>{title}</span>
        </h1>

        <div className={`relative z-[1] ${padX} pb-5 md:pb-6`}>
          <div className={`mx-auto w-full ${maxW}`}>{children}</div>
        </div>
      </section>
    </>
  );
}

/** Cream sheet under a Heal item full-bleed hero (bottom overscroll stays cream). */
export function HealItemHeroCreamSheet({
  children,
  contentClassName,
}: {
  children: ReactNode;
  contentClassName?: string;
}) {
  return (
    <div className="relative flex w-full flex-col bg-background">
      {/* Was: absolute top-full h-[100vh] cream extender — expanded scrollHeight.
          Was: min-h-[100dvh] — dead cream gap on short item pages. */}
      <div
        className={[
          "relative z-[1] mx-auto flex w-full flex-col gap-4 px-4 pt-4 pb-28 sm:px-6 sm:pb-10",
          contentClassName ?? "max-w-6xl",
        ].join(" ")}
      >
        {children}
      </div>
    </div>
  );
}
