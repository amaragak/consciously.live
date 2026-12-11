/**
 * Mobile Manifest overview (consciously-manifest-hero-order):
 * manifesto+story hero, vision board, stacked life areas.
 * Was: expandable manifesto + separate story + life-areas swipe.
 */

import { guestBlocks } from "@/lib/shared-guest";
import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Pencil, Plus, Timer } from "lucide-react";
import { CoverImage } from "@/components/cover-image";
import type { LifeAreaCardGoal } from "@/components/plan/life-area-card";
import { ManifestHeroPins } from "@/components/manifest-hero-pins";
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
  positiveSuggestion,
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
  positiveSuggestion?: ReactNode;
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
        {!editing && positiveSuggestion ? positiveSuggestion : null}

        {!editing ? (
          <>
            <div className="h-px w-full bg-white/20" aria-hidden />
            <ManifestHeroStoryBlock model={storyModel} />
            <ManifestHeroPins />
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

  function srcFor(item: VisionBoardItem): string | null {
    return (
      (typeof item.imageUrl === "string" && item.imageUrl.trim()) ||
      urls[item.id] ||
      null
    );
  }

  const thumbs = show.slice(0, 3);
  const pictureLabel =
    show.length === 1 ? "1 picture" : `${show.length} pictures`;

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
        <div
          className="rounded-2xl border border-border bg-card p-3 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]"
          aria-hidden
        >
          <div className="grid grid-cols-3 gap-1.5">
            {[0, 1, 2].map((i) => (
              <div key={i} className="mm-skeleton aspect-square rounded-[10px]" />
            ))}
          </div>
          <div className="mt-3 h-4 w-40 rounded-full bg-border" />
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
            <span className="block text-[13px] text-muted">{pictureLabel}</span>
          </span>
          <SelectChevron direction="right" className="shrink-0" />
        </SpaLink>
      ) : (
        /* Was: mosaic SwipeHintRow with large feature tile + empty placeholders
           (consciously-affirmations-narrate-v3 → equal third tiles in one card). */
        <SpaLink
          href="/manifest/vision-board"
          className="flex w-full flex-col rounded-2xl border border-border bg-card p-3 text-left shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]"
        >
          <span className="grid grid-cols-3 gap-1.5">
            {thumbs.map((item) => {
              const src = srcFor(item);
              return (
                <span
                  key={item.id}
                  className="relative aspect-square overflow-hidden rounded-[10px]"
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
          <span className="mt-3 flex items-center gap-2 border-t border-border pt-3">
            <span className="min-w-0 flex-1 text-[14px] font-semibold text-foreground">
              Open vision board
            </span>
            <span className="shrink-0 text-[13px] text-muted">{pictureLabel}</span>
            <SelectChevron direction="right" className="shrink-0" />
          </span>
        </SpaLink>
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
  const doingTitle = area.goal?.doing?.title?.trim() || "";
  const goalTitle = area.goal?.title?.trim() || "";
  const line = doingTitle || goalTitle;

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
        {/* Was: Goal: … / No goal yet (consciously-manifest-positive-moment-goals → Doing). */}
        {line ? (
          <p className="mt-1 truncate text-[13px]">
            <span className="font-semibold text-foreground">Doing:</span>{" "}
            <span className="text-muted">{line}</span>
          </p>
        ) : (
          <p className="mt-1 text-[13px] text-muted">
            No goals yet ·{" "}
            <SpaLink
              href={area.setGoalHref}
              className="relative z-10 font-semibold text-accent-link underline-offset-2 hover:underline"
            >
              + New goal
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
  maxAreas = 4,
}: {
  areas: ManifestMobileLifeArea[];
  loading?: boolean;
  onAdd: () => void;
  /** Soft product cap (consciously-home-dashboard). */
  maxAreas?: number;
}) {
  const atCap = areas.length >= maxAreas;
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
          onClick={() => {
            if (guestBlocks("generic")) return;
            onAdd();
          }}
          className="flex w-full flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-border px-4 py-8 text-center text-[14px] font-semibold text-accent-link"
        >
          <span
            className="inline-flex size-10 items-center justify-center rounded-full bg-accent-soft text-accent-link"
            aria-hidden
          >
            <Plus className="size-5" strokeWidth={2.2} />
          </span>
          Add a life area
        </button>
      ) : (
        /* Was: horizontal SwipeHintRow of compact LifeAreaCards. */
        <ul className="flex flex-col gap-2.5">
          {areas.map((a) => (
            <li key={a.dream.id}>
              <ManifestLifeAreaOverviewRow area={a} />
            </li>
          ))}
          <li>
            {atCap ? (
              <p className="px-1 py-2 text-center text-[13px] text-muted">
                You can have up to {maxAreas} life areas
              </p>
            ) : (
              <button
                type="button"
                onClick={() => {
            if (guestBlocks("generic")) return;
            onAdd();
          }}
                className="flex min-h-[56px] w-full cursor-pointer flex-row items-center justify-center gap-2 rounded-2xl border-[1.5px] border-dashed border-border bg-transparent text-accent-link"
              >
                <Plus aria-hidden className="size-5" strokeWidth={1.5} />
                <span className="text-[13px] font-semibold">Add life area</span>
              </button>
            )}
          </li>
        </ul>
      )}
    </section>
  );
}
