/**
 * Life area header (consciously-headers-name-in-topbar).
 * Structure / sticky / observer copied from reference-header-name-in-topbar.html:
 * the whole hero (name included) fades as it slides under the top bar; a
 * 14px strip of colour stays, tabs stick under it. Name lives in the top bar.
 *
 * Was: consciously-lifearea-header-reference-v2 (sticky name — commented below).
 * Was: consciously-lifearea-sticky-name / fade-handoff / no-scroll-collapse
 * (superseded — comment blocks below).
 */

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { Sparkles } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useLifeAreaHeroChrome } from "@/hooks/use-life-area-hero-chrome";
import { LifeAreaHeroColourEditButtons } from "@/components/plan/life-area-hero-colour-edit";
import {
  LifeAreaPageTabs,
  type LifeAreaPageTabOption,
} from "@/components/plan/life-area-page-tabs";
import { LifeAreaColorPicker } from "@/components/plan/life-area-color-picker";
import { LifeAreaIconPicker } from "@/components/plan/life-area-icon-picker";
/* Was: activeOverviewGoal — Goal block in hero (consciously-manifest-positive-moment-goals).
import { activeOverviewGoal } from "@/components/plan/life-area/kit";
import { lifeAreaTrackerItemHref } from "@/lib/entity-href";
import { newGoalHref } from "@/lib/life-area-summary";
import { loadIdeateStore } from "@/lib/plan-ideate-store";
*/
import { PlanLifeAreaVisionSections } from "@/components/plan/plan-life-area-reflect-sections";
import {
  healItemHeroBase,
  healItemHeroGradient,
} from "@/lib/heal-item-colors";
import {
  isLifeAreaColorId,
  type LifeAreaColorId,
} from "@/lib/ideate-life-area-colors";
import {
  boardVisionItems,
  loadIdeateVisionBoardStore,
} from "@/lib/ideate-vision-board";
import {
  isLifeAreaIconId,
  type LifeAreaIconId,
} from "@/lib/life-area-icons";
import { loadHealStore, pruneObstacleLinks, saveHealStore } from "@/lib/heal-store";
import { HEAL_SETUP_GOLD } from "@/lib/heal-setup-kinds";
import { suggestObstacleLabels } from "@/lib/obstacle-labels";
import type { PlanDream } from "@/lib/plan-dreams";
import { visionPicturesForLifeArea } from "@/lib/story-slideshow";
import { useIdeateCloud } from "@/components/plan/ideate-cloud-provider";

/** Reference `--band`: the slim strip of colour left under the top bar. */
const BAND_PX = 8;
/* Was: 44 — strip that held the sticky name (consciously-lifearea-header-reference-v2). */

/**
 * Sticky `top` is measured from inside the scroll root's padding, and on
 * phones that padding is already the top bar's height (main-shell
 * `max-md:pt-[var(--app-header-h)]`). So sticky offsets use `--stick-cap`
 * (cap minus that padding), not `--cap`. Desktop: top bar is outside the
 * scroller, nothing overlaps.
 */
const STICK_CAP_CLASS = "[--stick-cap:2px] md:[--stick-cap:0px]";

type Props<T extends string> = {
  dream: PlanDream;
  onPatch: (partial: Partial<PlanDream>) => void;
  tab: T;
  isOverview: boolean;
  tabOptions: ReadonlyArray<LifeAreaPageTabOption<T>>;
  onSelectTab: (id: T) => void;
};

function keepObstacleLinks(dreamId: string, labels: string[]) {
  const current = loadHealStore();
  const next = pruneObstacleLinks(current, dreamId, labels);
  if (next !== current) saveHealStore(next);
}

export function LifeAreaHeroChrome<T extends string>({
  dream,
  onPatch,
  tab,
  isOverview,
  tabOptions,
  onSelectTab,
}: Props<T>) {
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const [editing, setEditing] = useState(false);
  const [heroH, setHeroH] = useState(320);
  const { revision } = useIdeateCloud();

  const obstacleWhenOpened = useRef("");
  const labelsTouched = useRef(false);
  const anchorRef = useRef<HTMLDivElement>(null);
  const heroRef = useRef<HTMLElement>(null);

  const heroBase = healItemHeroBase(dream.colorId);
  const heroGradient = healItemHeroGradient(dream.colorId);
  useLifeAreaHeroChrome(anchorRef, heroBase);

  /* Was: Goal from activeOverviewGoal (consciously-manifest-positive-moment-goals).
  const store = loadIdeateStore();
  const progress = activeOverviewGoal(store, dream);
  const goalTitle = progress?.goal?.title?.trim() || "";
  */
  const dreamText = dream.dreamText.trim() || dream.firstThought.trim();
  const moment = dream.visionText.trim();
  const name = dream.title.trim() || "Untitled";
  const momentHasPicture =
    visionPicturesForLifeArea(
      dream.id,
      boardVisionItems(loadIdeateVisionBoardStore().items),
    ).length > 0;
  void revision;

  function createMomentPictureHref() {
    const q = new URLSearchParams();
    q.set("create", "1");
    q.set("auto", "1");
    q.set("area", dream.id);
    if (moment) q.set("prompt", moment.slice(0, 500));
    return `/manifest/vision-board?${q.toString()}`;
  }

  /* Pack: --cap = safe-area + floating top bar + ~2px. */
  const cssVars = {
    ["--cap" as string]: "calc(var(--app-header-h) + 2px)",
    ["--band" as string]: `${BAND_PX}px`,
    ["--hero-h" as string]: `${heroH}px`,
  } satisfies CSSProperties;

  const heroBg: CSSProperties = {
    backgroundColor: heroBase,
    backgroundImage: heroGradient,
  };

  useLayoutEffect(() => {
    if (!isOverview) return;
    const hero = heroRef.current;
    if (!hero) return;
    const measure = () => {
      const h = Math.round(hero.offsetHeight);
      if (h > 0) setHeroH(h);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(hero);
    return () => ro.disconnect();
  }, [isOverview, dream.id, dreamText, moment, name, dream.colorId]);

  /* Was: IntersectionObserver row fades under the top bar
     (consciously-headers-name-in-topbar). Dropped — hero just scrolls away. */

  function openEditor() {
    obstacleWhenOpened.current = dream.obstacleText;
    labelsTouched.current = false;
    setEditing(true);
  }

  useEffect(() => {
    const edit = search.get("edit");
    if (edit !== "dream" && edit !== "moment" && edit !== "obstacle") return;
    openEditor();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  async function closeEditor() {
    setEditing(false);
    if (labelsTouched.current) return;
    if (dream.obstacleText.trim() === obstacleWhenOpened.current.trim()) return;
    const labelsNext = await suggestObstacleLabels(dream.obstacleText);
    onPatch({ obstacleLabels: labelsNext });
    keepObstacleLinks(dream.id, labelsNext);
  }

  const colorValue = isLifeAreaColorId(dream.colorId) ? dream.colorId : "mist";
  const iconValue = isLifeAreaIconId(dream.iconId) ? dream.iconId : "sparkles";

  const padX = "px-4 sm:px-6 md:px-8";

  return (
    <>
      <div
        ref={anchorRef}
        data-life-area-top-sentinel
        aria-hidden
        className="pointer-events-none absolute left-0 top-0 h-px w-px opacity-0"
        style={cssVars}
      />

      {/* 1. Colour cap behind status bar + top bar */}
      <div
        aria-hidden
        data-life-area-colour-cap
        className="pointer-events-none fixed inset-x-0 top-0 z-[120] h-[var(--cap)] lg:left-[var(--app-sidebar-w,200px)]"
        style={{ ...heroBg, ...cssVars }}
      />

      {isOverview ? (
        /* 2. Hero: sticky with negative top → sticks when only --band left */
        <header
          ref={heroRef}
          data-life-area-hero="full"
          aria-label="Life area"
          className={`relative z-[3] -mt-[var(--cap)] w-full pt-[calc(var(--cap)+14px)] text-[#F6F1E7] md:mt-0 md:pt-[14px] ${STICK_CAP_CLASS}`}
          style={{
            position: "sticky",
            top: "calc(var(--stick-cap) + var(--band) - var(--hero-h))",
            ...heroBg,
            ...cssVars,
          }}
        >
          <div
            className="pointer-events-none absolute inset-x-0 bottom-full h-[150vh]"
            style={{ backgroundColor: heroBase }}
            aria-hidden
          />

          <div
            className={`relative z-[1] flex items-center justify-between gap-2 pb-1.5 ${padX}`}
          >
            <p
              className="min-w-0 flex-1 text-[11px] font-semibold uppercase tracking-[1.4px]"
              style={{ color: HEAL_SETUP_GOLD }}
            >
              Life area
            </p>
            <LifeAreaHeroColourEditButtons
              colorId={dream.colorId}
              dreamId={dream.id}
              onEdit={openEditor}
              onColorChange={(id: LifeAreaColorId) =>
                onPatch({ colorId: id, cardColor: id })
              }
            />
          </div>

          <h1
            className={`${padX} box-border w-full pb-2 pt-1 font-display text-[26px] leading-[1.15] text-[#F6F1E7] lg:text-[27px]`}
          >
            <span className="mx-auto block w-full max-w-6xl">{name}</span>
          </h1>

          <p
            className={`${padX} pt-0.5 pb-3.5 text-[15px] leading-[1.5] text-[rgb(246_241_231_/_0.82)]`}
          >
            <span className="mx-auto block w-full max-w-6xl">
              {dreamText || "Nothing written yet"}
            </span>
          </p>

          {/* Was: Goal block (consciously-manifest-positive-moment-goals → THE MOMENT).
          <div className={`${padX} pb-[18px] pt-3`}>… Goal / Set one …</div>
          */}

          {moment ? (
            <>
              <div
                className="mx-4 h-px bg-[rgb(246_241_231_/_0.18)] sm:mx-6 md:mx-8"
                aria-hidden
              />
              <div className={`${padX} pb-[18px] pt-3`}>
                <div className="mx-auto w-full max-w-6xl">
                  <p
                    className="text-[11px] font-semibold uppercase tracking-[1.4px]"
                    style={{ color: "rgba(232,201,138,0.85)" }}
                  >
                    The moment
                  </p>
                  <p className="mt-0.5 line-clamp-2 text-[15px] leading-[1.45] text-[rgb(246_241_231_/_0.9)]">
                    {moment}
                  </p>
                  {!momentHasPicture ? (
                    <button
                      type="button"
                      onClick={() => navigate(createMomentPictureHref())}
                      className="mt-2.5 inline-flex h-[30px] cursor-pointer items-center gap-1.5 rounded-full border border-[rgb(246_241_231_/_0.25)] bg-[rgb(246_241_231_/_0.12)] px-3 text-[13px] font-semibold text-[#F6F1E7]"
                    >
                      <Sparkles className="size-3.5" strokeWidth={2} aria-hidden />
                      Picture this moment
                    </button>
                  ) : null}
                </div>
              </div>
            </>
          ) : null}

          {/* Was: stuck sentinel (data-life-area-stuck-sentinel) for the name shrink. */}
        </header>
      ) : (
        /* Other tabs: just the slim colour strip, then sticky tabs. */
        <div
          data-life-area-hero="slim"
          aria-hidden
          className={`${STICK_CAP_CLASS} sticky z-[3] w-full`}
          style={{
            top: "var(--stick-cap)",
            height: "var(--band)",
            ...heroBg,
            ...cssVars,
          }}
        />
        /* Was: name strip (h1 data-life-area-sticky-name, 22px, height --band)
           — consciously-lifearea-header-reference-v2. Name is in the top bar now. */
      )}

      {/* 4. Tabs: sticky right under the stuck strip */}
      <div
        className={`sticky z-[3] bg-background ${STICK_CAP_CLASS}`}
        style={{
          top: "calc(var(--stick-cap) + var(--band))",
          ...cssVars,
        }}
        data-life-area-page-tabs-sticky
      >
        <LifeAreaPageTabs
          options={tabOptions}
          value={tab}
          onChange={onSelectTab}
        />
      </div>

      {editing ? (
        <div className="fixed inset-0 z-[150] flex items-end justify-center bg-overlay/40 sm:items-center">
          <div className="max-h-[90vh] w-full overflow-y-auto rounded-t-2xl bg-background sm:max-w-3xl sm:rounded-2xl">
            <div className="flex justify-end px-4 pt-3">
              <button
                type="button"
                className="text-sm font-semibold text-accent-link"
                onClick={() => void closeEditor()}
              >
                Done
              </button>
            </div>
            <div className="flex flex-col gap-4 px-4 pb-4 sm:px-6">
              <div className="rounded-2xl border border-border bg-card px-4 py-3.5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
                <p className="text-[13px] font-semibold text-foreground">
                  Colour
                </p>
                <div className="mt-3">
                  <LifeAreaColorPicker
                    value={colorValue}
                    onChange={(id: LifeAreaColorId) =>
                      onPatch({ colorId: id, cardColor: id })
                    }
                  />
                </div>
              </div>
              <div className="rounded-2xl border border-border bg-card px-4 py-3.5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
                <p className="text-[13px] font-semibold text-foreground">Icon</p>
                <div className="mt-3">
                  <LifeAreaIconPicker
                    value={iconValue}
                    onChange={(id: LifeAreaIconId) => onPatch({ iconId: id })}
                  />
                </div>
              </div>
            </div>
            <PlanLifeAreaVisionSections
              dreamId={dream.id}
              dreamText={dream.dreamText}
              obstacleText={dream.obstacleText}
              visionText={dream.visionText}
              obstacleLabels={dream.obstacleLabels ?? []}
              healObstacleAnswers={dream.healObstacleAnswers ?? []}
              onLabelsChange={(next) => {
                labelsTouched.current = true;
                onPatch({ obstacleLabels: next });
                keepObstacleLinks(dream.id, next);
              }}
              onPatch={(p) => {
                const next: Partial<PlanDream> = { ...p };
                if (
                  p.dreamText != null &&
                  p.dreamText.trim() !== dream.dreamText.trim()
                ) {
                  next.dreamOriginal = null;
                  next.dreamRaisedFrom = null;
                }
                if (
                  p.visionText != null &&
                  p.visionText.trim() !== dream.visionText.trim()
                ) {
                  next.outcomeOriginal = null;
                  next.outcomeRaisedFrom = null;
                }
                onPatch(next);
              }}
            />
          </div>
        </div>
      ) : null}
    </>
  );
}

/** @deprecated Prefer LifeAreaHeroChrome. */
export function LifeAreaHeroPage({
  dream,
  onPatch,
  children,
}: {
  dream: PlanDream;
  onPatch: (partial: Partial<PlanDream>) => void;
  children: ReactNode;
}) {
  void dream;
  void onPatch;
  return <>{children}</>;
}

/*
 * Was: consciously-lifearea-sticky-name — single IO for eyebrow/dream/goal,
 * BAND 52, nested max-w wrappers, no divider fade, no stuck sentinel/font shrink.
 *
 * Was: consciously-lifearea-fade-handoff — dual name opacity handoff (forbidden).
 *
 * Was: consciously-lifearea-no-scroll-collapse — scroll-linked height collapse.
 */
