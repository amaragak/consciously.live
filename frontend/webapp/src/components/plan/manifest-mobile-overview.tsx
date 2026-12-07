/**
 * Mobile Manifest overview (consciously-manifest-hero-order):
 * manifesto+story hero, vision board, stacked life areas.
 * Was: expandable manifesto + separate story + life-areas swipe.
 */

import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Pencil, Timer } from "lucide-react";
import { CoverImage } from "@/components/cover-image";
import type { LifeAreaCardGoal } from "@/components/plan/life-area-card";
import {
  ManifestHeroStoryBlock,
  type ManifestStoryCardModel,
} from "@/components/plan/manifest-overview-story-card";
import {
  LIGHT_ACCENT_TEXT,
  MANIFESTO_EYEBROW_CLASS,
} from "@/components/plan/manifesto-section";
import { VisionBoardEmptyPreview } from "@/components/plan/vision-board-empty-preview";
import { SelectChevron } from "@/components/select-chevron";
import {
  loadManifestVisionBoardCollapsed,
  saveManifestVisionBoardCollapsed,
} from "@/lib/manifest-vision-board-collapse";
import { useOverviewHeroChrome } from "@/hooks/use-overview-hero-chrome";
import {
  /* Was: lifeAreaCardGradient — light pastel fills (consciously-lifeareas-dark-palette). */
  lifeAreaColorToken,
  type LifeAreaColorId,
} from "@/lib/ideate-life-area-colors";
import { lifeAreaIconComponent } from "@/lib/life-area-icons";
import {
  boardVisionItems,
  visionPickOrder,
  type VisionBoardItem,
} from "@/lib/ideate-vision-board";
import { queueTrackerFocus } from "@/lib/focus-ideate-link";
import { doingItemsAcrossLifeAreas } from "@/lib/life-area-doing";
import { nextFocusStep } from "@/lib/next-focus-step";
import { loadIdeateStore } from "@/lib/plan-ideate-store";
import { subscribeIdeateCloud } from "@/lib/ideate-cloud";
import { Link as SpaLink, useRouter } from "@/lib/spa-nav";
import type { PlanDream } from "@/lib/plan-dreams";

const OUTLINE_PILL =
  "inline-flex h-[34px] shrink-0 items-center gap-1 rounded-full border border-border bg-card pl-3.5 pr-2 text-[13px] font-semibold text-foreground";

function SwipeHintRow({
  className,
  children,
}: {
  className: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [overflows, setOverflows] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () => setOverflows(el.scrollWidth > el.clientWidth + 1);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    const mo = new MutationObserver(check);
    mo.observe(el, { childList: true, subtree: true });
    return () => {
      ro.disconnect();
      mo.disconnect();
    };
  }, []);

  return (
    <>
      <div
        ref={ref}
        className={`${className} [scrollbar-width:none] [&::-webkit-scrollbar]:hidden`}
      >
        {children}
      </div>
      {overflows ? (
        <p className="mt-2 flex items-center gap-1 text-[11.5px] text-muted">
          Swipe for more
          <SelectChevron direction="right" />
        </p>
      ) : null}
    </>
  );
}

/**
 * Navy hero: manifesto + story (consciously-manifest-hero-order).
 * Full-bleed under status / top bar (consciously-manifest-hero-fullbleed).
 */
export function ManifestMobileHero({
  statement,
  loading,
  editing,
  draft,
  onDraft,
  onBeginEdit,
  onBeginWrite,
  onCancelEdit,
  onSaveEdit,
  storyModel,
}: {
  statement: string;
  loading: boolean;
  editing: boolean;
  draft: string;
  onDraft: (value: string) => void;
  onBeginEdit: () => void;
  onBeginWrite: () => void;
  onCancelEdit: () => void;
  onSaveEdit: () => void;
  storyModel: ManifestStoryCardModel;
}) {
  const has = Boolean(statement.trim());
  const body = statement.trim();
  const heroRef = useRef<HTMLElement>(null);
  useOverviewHeroChrome(heroRef);

  return (
    <section
      ref={heroRef}
      data-manifest-hero-fullbleed
      data-overview-hero-fullbleed
      aria-label="My manifesto"
      /* overflow visible so the upward navy extender paints into rubber-band
         (consciously-manifest-hero-fullbleed-fix). Was: overflow-hidden.
         Navy token #1E232E (consciously-heroes-fullbleed-all). Was: #0F1B2D. */
      className="relative -mt-[var(--app-header-h)] w-full overflow-x-clip overflow-y-visible rounded-none bg-[var(--overview-hero-navy,#1E232E)] text-white"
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
      {/* Linear paisley fade from solid navy at top (consciously-heroes-fullbleed-all). */}
      <div className="overview-hero-paisley-fade pointer-events-none absolute inset-0 z-[1]" aria-hidden />
      {/* Was: +2rem below header (fullbleed). Fix: ~half → one section gap (+1rem). */}
      <div className="relative z-[2] mx-auto flex w-full max-w-6xl flex-col gap-3.5 px-4 pb-4 pt-[calc(var(--app-header-h)+1rem)]">
        <div className="flex items-center justify-between gap-3">
          <span className={`${MANIFESTO_EYEBROW_CLASS} ${LIGHT_ACCENT_TEXT}`}>
            My manifesto
          </span>
          {!editing ? (
            <button
              type="button"
              aria-label="Edit"
              onClick={has ? onBeginEdit : onBeginWrite}
              className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full border border-[rgb(243_237_226_/_0.28)] bg-[rgb(243_237_226_/_0.12)] text-[#F3EDE2]"
            >
              <Pencil className="size-3.5" strokeWidth={2} aria-hidden />
            </button>
          ) : null}
          {/* Was: More ⌄ expand (consciously-manifest-hero-order → Edit pencil). */}
        </div>

        {editing ? (
          <form
            className="flex flex-col gap-2.5"
            onSubmit={(e) => {
              e.preventDefault();
              onSaveEdit();
            }}
          >
            <textarea
              autoFocus
              rows={4}
              value={draft}
              onChange={(e) => onDraft(e.target.value)}
              className="w-full resize-none rounded-xl border border-white/35 bg-black/35 px-3 py-2.5 text-[18px] font-semibold leading-[1.35] text-white outline-none"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onCancelEdit}
                className="inline-flex h-10 flex-1 cursor-pointer items-center justify-center rounded-full text-sm font-medium text-white/70"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!draft.trim()}
                className="inline-flex h-10 flex-1 cursor-pointer items-center justify-center rounded-full border border-white bg-black text-sm font-semibold text-white disabled:opacity-40"
              >
                Save
              </button>
            </div>
          </form>
        ) : loading && !has ? (
          <div className="flex flex-col gap-2" aria-hidden>
            <span className="mm-skeleton block h-5 w-[94%] rounded-sm bg-white/15" />
            <span className="mm-skeleton block h-5 w-[72%] rounded-sm bg-white/15" />
          </div>
        ) : has ? (
          /* Was: italic serif display + More expand / poster CTAs. */
          <p className="text-[20px] font-semibold leading-[1.3] text-white">
            {body}
          </p>
        ) : (
          <div className="flex flex-col gap-2.5">
            <p className="text-[18px] font-semibold leading-[1.35] text-white/60">
              Write the one sentence you want to live by.
            </p>
            {!loading ? (
              <button
                type="button"
                onClick={onBeginWrite}
                className="accent-fill-gradient inline-flex h-10 w-full cursor-pointer items-center justify-center rounded-full text-sm font-semibold text-on-accent"
              >
                Write your statement
              </button>
            ) : null}
          </div>
        )}

        {!editing ? (
          <>
            <div className="h-px w-full bg-white/20" aria-hidden />
            <ManifestHeroStoryBlock model={storyModel} />
          </>
        ) : null}
      </div>
    </section>
  );
}

/** Vision board header + horizontal mosaic swipe. */
export function ManifestMobileVisionBoard({
  items,
  urls,
  loading,
  lifeAreas = [],
}: {
  items: VisionBoardItem[];
  urls: Record<string, string>;
  loading?: boolean;
  /** First three used for empty mosaic preview (manifest-order-focus-vb). */
  lifeAreas?: Array<{ id: string; title: string }>;
}) {
  const ordered = visionPickOrder(boardVisionItems(items));
  const show = ordered;
  const large = show[0];
  const rest = show.slice(1);
  const extra = Math.max(0, show.length - 5);
  const empty = !loading && show.length === 0;
  const [collapsed, setCollapsed] = useState(() =>
    loadManifestVisionBoardCollapsed(),
  );

  function toggleCollapsed() {
    setCollapsed((v) => {
      const next = !v;
      saveManifestVisionBoardCollapsed(next);
      return next;
    });
  }

  function tileHref(id: string) {
    return `/manifest/vision-board?select=${encodeURIComponent(id)}#vision-tile-${id}`;
  }

  function srcFor(item: VisionBoardItem): string | null {
    return (
      (typeof item.imageUrl === "string" && item.imageUrl.trim()) ||
      urls[item.id] ||
      null
    );
  }

  const thumbs = show.slice(0, 3);

  return (
    <section aria-label="Your vision board" className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[11px] font-semibold uppercase tracking-[1.6px] text-[#8A6424]">
          Your vision board
        </h2>
        {/* Was: Open pill when non-empty (consciously-custom-rules-vb-collapse → collapse). */}
        {!empty ? (
          <button
            type="button"
            aria-label={collapsed ? "Expand vision board" : "Collapse vision board"}
            aria-expanded={!collapsed}
            onClick={toggleCollapsed}
            className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full border border-border bg-card text-foreground"
          >
            <SelectChevron open={!collapsed} />
          </button>
        ) : null}
      </div>

      {loading ? (
        <div className="flex gap-1.5" aria-hidden>
          <div className="mm-skeleton h-[148px] w-[148px] shrink-0 rounded-[10px]" />
          <div className="grid h-[148px] w-[148px] shrink-0 grid-cols-2 grid-rows-2 gap-1.5">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="mm-skeleton rounded-[10px]" />
            ))}
          </div>
        </div>
      ) : empty ? (
        /* Was: dashed "Start your vision board" placeholder. */
        <VisionBoardEmptyPreview areas={lifeAreas} />
      ) : collapsed ? (
        <SpaLink
          href="/manifest/vision-board"
          className="flex w-full items-center gap-3 rounded-2xl border border-border bg-card px-3.5 py-3 text-left shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]"
        >
          <span className="flex shrink-0 gap-1" aria-hidden>
            {thumbs.map((item) => {
              const src = srcFor(item);
              return (
                <span
                  key={item.id}
                  className="relative size-11 overflow-hidden rounded-[10px]"
                  style={{ background: item.color || "var(--accent-soft)" }}
                >
                  {src ? (
                    <CoverImage
                      src={src}
                      className="absolute inset-0 h-full w-full"
                    />
                  ) : null}
                </span>
              );
            })}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[14px] font-semibold text-foreground">
              Open your vision board
            </span>
            <span className="block text-[13px] text-muted">
              {show.length === 1 ? "1 picture" : `${show.length} pictures`}
            </span>
          </span>
          <SelectChevron direction="right" className="shrink-0" />
        </SpaLink>
      ) : (
        <SwipeHintRow className="-mx-4 flex gap-1.5 overflow-x-auto px-4">
          {large ? (
            <SpaLink
              href={tileHref(large.id)}
              className="relative h-[148px] w-[148px] shrink-0 overflow-hidden rounded-[10px]"
              style={{ background: large.color || "var(--accent-soft)" }}
            >
              {srcFor(large) ? (
                <CoverImage
                  src={srcFor(large)!}
                  className="absolute inset-0 h-full w-full"
                />
              ) : null}
            </SpaLink>
          ) : null}
          {Array.from({ length: Math.ceil(rest.length / 2) }).map((_, col) => {
            const a = rest[col * 2];
            const b = rest[col * 2 + 1];
            const lastOfFirstFour = col === 1;
            return (
              <div
                key={col}
                className="grid h-[148px] w-[72px] shrink-0 grid-rows-2 gap-1.5"
              >
                {[a, b].map((item, row) => {
                  if (!item) {
                    return (
                      <div
                        key={`empty-${col}-${row}`}
                        className="rounded-[10px] bg-accent-soft"
                        aria-hidden
                      />
                    );
                  }
                  const showPlus =
                    lastOfFirstFour && row === 1 && extra > 0;
                  return (
                    <SpaLink
                      key={item.id}
                      href={tileHref(item.id)}
                      className="relative overflow-hidden rounded-[10px]"
                      style={{
                        background: item.color || "var(--accent-soft)",
                      }}
                    >
                      {srcFor(item) ? (
                        <CoverImage
                          src={srcFor(item)!}
                          className="absolute inset-0 h-full w-full"
                        />
                      ) : null}
                      {showPlus ? (
                        <span className="absolute inset-0 flex items-center justify-center bg-black/45 text-[15px] font-semibold text-white">
                          +{extra}
                        </span>
                      ) : null}
                    </SpaLink>
                  );
                })}
              </div>
            );
          })}
        </SwipeHintRow>
      )}
    </section>
  );
}

/** Doing Focus card for mobile (no Open Focus link). */
export function ManifestMobileNextStep() {
  const router = useRouter();
  const [step, setStep] = useState(() => nextFocusStep(loadIdeateStore()));

  useEffect(() => {
    const sync = () => setStep(nextFocusStep(loadIdeateStore()));
    sync();
    return subscribeIdeateCloud(sync);
  }, []);

  function start() {
    const store = loadIdeateStore();
    const doing = doingItemsAcrossLifeAreas(store);
    if (doing.length === 0) {
      router.push("/manifest/focus");
      return;
    }
    router.push(
      queueTrackerFocus(
        doing.map(({ item }) => ({
          id: item.id,
          title: item.title,
          lifeAreaId: item.lifeAreaId,
        })),
      ),
    );
  }

  return (
    <section
      aria-label="Doing"
      className="flex items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3.5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]"
    >
      <div className="min-w-0 flex-1">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[1.4px] text-accent-link">
          <Timer className="size-[13px]" strokeWidth={2} aria-hidden />
          {step ? "Doing" : "Focus"}
        </span>
        {step ? (
          <>
            <p className="mt-1 font-display text-[17px] leading-tight text-foreground">
              {step.stepTitle}
            </p>
            <p className="mt-0.5 text-[12px] text-muted">
              {step.lifeAreaTitle}
              {step.total > 1 ? ` · ${step.total} Doing` : ""}
            </p>
          </>
        ) : (
          <p className="mt-1 font-display text-[17px] leading-tight text-foreground">
            Start a focus session
          </p>
        )}
      </div>
      <button
        type="button"
        onClick={start}
        className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold accent-fill-gradient"
      >
        <Timer className="size-3.5" strokeWidth={2} aria-hidden />
        {step ? "Start 25 min" : "Start"}
      </button>
    </section>
  );
}

export type ManifestMobileLifeArea = {
  dream: PlanDream;
  href: string;
  snippet: string | null;
  activity: { text: string; quiet: boolean } | null;
  goal: LifeAreaCardGoal | null;
  setGoalHref: string;
  onFocus?: () => void;
  onMeditate?: () => void;
  creationIndex: number;
};

/** Stacked white life-area rows with deep colour circle
 * (consciously-lifeareas-dark-palette).
 * Was: light pastel gradient + paisley (consciously-manifest-hero-order).
 */
export function ManifestLifeAreaOverviewRow({
  area,
}: {
  area: ManifestMobileLifeArea;
}) {
  const colorId = (area.dream.colorId ??
    (["mist", "sage", "blush", "lavender", "clay", "teal", "butter", "stone"][
      ((area.creationIndex % 8) + 8) % 8
    ] as LifeAreaColorId)) as LifeAreaColorId | string;
  const token = lifeAreaColorToken(colorId);
  const Icon = lifeAreaIconComponent(area.dream.iconId);
  const name = area.dream.title.trim() || "Untitled";
  const dream = area.snippet?.trim() || "Nothing written yet";
  const goalTitle = area.goal?.title?.trim() || "";

  return (
    <div className="relative flex w-full items-center gap-3 overflow-hidden rounded-2xl border border-border bg-card px-4 py-3.5 text-left shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
      {/* Was: style={{ background: lifeAreaCardGradient(colorId) }} + navy-paisley-plate. */}
      <span
        className="relative z-[1] inline-flex size-11 shrink-0 items-center justify-center rounded-full text-white"
        style={{ backgroundColor: token.deep }}
        aria-hidden
      >
        <Icon className="size-[18px]" strokeWidth={2} />
      </span>
      <div className="relative z-[1] min-w-0 flex-1">
        <p className="font-display text-[20px] font-normal leading-tight text-foreground">
          <SpaLink
            href={area.href}
            className="rounded-sm after:absolute after:inset-0 after:rounded-2xl after:content-['']"
          >
            {name}
          </SpaLink>
        </p>
        <p className="mt-0.5 truncate text-[14px] leading-snug text-[rgb(28_25_23_/_0.72)]">
          {dream}
        </p>
        {goalTitle ? (
          <p className="mt-1 truncate text-[13px]">
            <span className="font-semibold text-foreground">Goal:</span>{" "}
            <span className="text-muted">{goalTitle}</span>
          </p>
        ) : (
          <p className="mt-1 text-[13px] text-muted">
            No goal yet ·{" "}
            <SpaLink
              href={area.setGoalHref}
              className="relative z-10 font-semibold text-accent-link underline-offset-2 hover:underline"
            >
              Set one
            </SpaLink>
          </p>
        )}
      </div>
      <SelectChevron direction="right" className="relative z-[1] shrink-0" />
    </div>
  );
}

export function ManifestMobileLifeAreas({
  areas,
  loading,
  onAdd,
}: {
  areas: ManifestMobileLifeArea[];
  loading?: boolean;
  onAdd: () => void;
}) {
  return (
    <section
      id="life-areas"
      aria-labelledby="ideate-life-areas-heading-mobile"
      className="flex scroll-mt-20 flex-col gap-2.5"
    >
      <div className="flex items-center justify-between gap-3">
        <h2
          id="ideate-life-areas-heading-mobile"
          className="text-[11px] font-semibold uppercase tracking-[1.6px] text-[#8A6424]"
        >
          Your life areas
        </h2>
        <a href="#life-areas" className={OUTLINE_PILL}>
          All
          <SelectChevron direction="right" />
        </a>
      </div>

      {loading ? (
        <div className="flex flex-col gap-2.5" aria-hidden>
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="mm-skeleton h-[88px] w-full rounded-2xl"
            />
          ))}
        </div>
      ) : areas.length === 0 ? (
        <button
          type="button"
          onClick={onAdd}
          className="rounded-2xl border border-dashed border-border px-4 py-6 text-center text-[14px] font-semibold text-accent-link"
        >
          Add life area
        </button>
      ) : (
        /* Was: horizontal SwipeHintRow of compact LifeAreaCards. */
        <ul className="flex flex-col gap-2.5">
          {areas.map((a) => (
            <li key={a.dream.id}>
              <ManifestLifeAreaOverviewRow area={a} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
