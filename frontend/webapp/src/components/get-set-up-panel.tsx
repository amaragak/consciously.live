"use client";

import { Plus } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "@/lib/spa-nav";
import { SelectChevron } from "@/components/select-chevron";
import { LifeYouWantSheet } from "@/components/onboarding/life-you-want-sheet";
import { subscribeAffirmations } from "@/lib/daily-affirmations";
import {
  buildGetSetUpSnapshot,
  detectGetSetUpDoneSync,
  detectHasMeditation,
  GET_SET_UP_CHANGED,
  GET_SET_UP_ITEMS,
  clearGetSetUpVisitHide,
  hideGetSetUpForVisit,
  initialGetSetUpDoneMap,
  type GetSetUpDoneMap,
  type GetSetUpItemDef,
  type GetSetUpSnapshot,
} from "@/lib/get-set-up";
import { subscribeIdeateCloud } from "@/lib/ideate-cloud";
import {
  onboardingGapRows,
  type OnboardingGapRow,
} from "@/lib/onboarding-get-set-up";
import {
  ONBOARDING_CHANGED,
  type OnboardingMode,
  type OnboardingStep,
} from "@/lib/onboarding-state";

/*
Was: multi-tile Get set up card (consciously-home-dashboard → one next-step row).
*/

const SKIP =
  "cursor-pointer text-[13px] text-[#8A8478] underline-offset-2 hover:underline";

type NextRow =
  | { kind: "onboarding"; row: OnboardingGapRow }
  | { kind: "item"; item: GetSetUpItemDef };

function parseOnboardingHref(href: string): {
  step?: OnboardingStep;
  mode?: OnboardingMode;
} {
  try {
    const q = new URL(href, "https://consciously.local").searchParams;
    const step = q.get("step") as OnboardingStep | null;
    const mode = q.get("mode") as OnboardingMode | null;
    return {
      ...(step ? { step } : {}),
      ...(mode ? { mode } : {}),
    };
  } catch {
    return {};
  }
}

export function GetSetUpPanel() {
  const [done, setDone] = useState<GetSetUpDoneMap>(() => initialGetSetUpDoneMap());
  const [tick, setTick] = useState(0);
  const [lifeWantOpen, setLifeWantOpen] = useState(false);
  const [lifeWantOpts, setLifeWantOpts] = useState<{
    step?: OnboardingStep;
    mode?: OnboardingMode;
  }>({});

  useEffect(() => {
    let cancelled = false;
    const refresh = () => {
      void detectHasMeditation().then((hasMeditation) => {
        if (cancelled) return;
        setDone(detectGetSetUpDoneSync(hasMeditation));
        setTick((n) => n + 1);
      });
      setDone((prev) => ({
        ...detectGetSetUpDoneSync(prev.meditation),
      }));
      setTick((n) => n + 1);
    };
    refresh();
    const unsubIdeate = subscribeIdeateCloud(refresh);
    const unsubAffirm = subscribeAffirmations(refresh);
    window.addEventListener(GET_SET_UP_CHANGED, refresh);
    window.addEventListener(ONBOARDING_CHANGED, refresh);
    window.addEventListener("medimade-session-changed", refresh);
    window.addEventListener("storage", refresh);
    return () => {
      cancelled = true;
      unsubIdeate();
      unsubAffirm();
      window.removeEventListener(GET_SET_UP_CHANGED, refresh);
      window.removeEventListener(ONBOARDING_CHANGED, refresh);
      window.removeEventListener("medimade-session-changed", refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);

  const snapshot = useMemo(
    () => buildGetSetUpSnapshot(done),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [done, tick],
  );

  const onboardingRows = useMemo(() => onboardingGapRows(), [tick]);

  function openLifeWant(href: string) {
    setLifeWantOpts(parseOnboardingHref(href));
    setLifeWantOpen(true);
  }

  function closeLifeWant() {
    setLifeWantOpen(false);
    setTick((n) => n + 1);
  }

  if (!snapshot && onboardingRows.length === 0) return null;

  if (snapshot?.hiddenThisVisit) {
    const continueHref =
      onboardingRows[0]?.href ?? snapshot.remaining[0]?.href ?? "/";
    const continueIsLifeWant = onboardingRows[0]?.id === "onboarding_start";
    return (
      <>
        <div
          data-dash-reveal
          className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]"
        >
          <p className="min-w-0 truncate text-[14px] text-muted">
            Get set up · {snapshot.progress} of {GET_SET_UP_ITEMS.length} ·{" "}
            {snapshot.remaining.length} left
          </p>
          {continueIsLifeWant ? (
            <button
              type="button"
              className="shrink-0 text-[13px] font-semibold text-accent-link"
              onClick={() => {
                clearGetSetUpVisitHide();
                openLifeWant(continueHref);
              }}
            >
              Continue
            </button>
          ) : (
            <Link
              href={continueHref}
              className="shrink-0 text-[13px] font-semibold text-accent-link"
              onClick={() => clearGetSetUpVisitHide()}
            >
              Continue
            </Link>
          )}
        </div>
        <LifeYouWantSheet
          open={lifeWantOpen}
          onClose={closeLifeWant}
          initialStep={lifeWantOpts.step}
          initialMode={lifeWantOpts.mode}
        />
      </>
    );
  }

  const next: NextRow | null = onboardingRows[0]
    ? { kind: "onboarding", row: onboardingRows[0]! }
    : snapshot?.remaining[0]
      ? { kind: "item", item: snapshot.remaining[0]! }
      : null;

  if (!next && !snapshot) return null;

  const href =
    next?.kind === "onboarding"
      ? next.row.href
      : next?.kind === "item"
        ? next.item.href
        : "/";
  const title =
    next?.kind === "onboarding"
      ? next.row.title
      : next?.kind === "item"
        ? next.item.title
        : "Get set up";
  const body =
    next?.kind === "onboarding"
      ? next.row.body
      : next?.kind === "item"
        ? next.item.body
        : "";
  const progress = snapshot?.progress ?? GET_SET_UP_ITEMS.length;
  const pct = Math.round((progress / GET_SET_UP_ITEMS.length) * 100);
  const openAsSheet =
    next?.kind === "onboarding" && next.row.id === "onboarding_start";

  const rowClass =
    "relative flex w-full flex-col gap-2.5 overflow-hidden rounded-2xl border border-border bg-card px-4 py-3.5 text-left shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]";

  const rowInner = (
    <>
      <span className="flex w-full items-center gap-3">
        <span
          className="relative z-[1] inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-link"
          aria-hidden
        >
          <Plus className="size-[18px]" strokeWidth={2.2} />
        </span>
        <span className="relative z-[1] min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-[1.6px] text-accent-link">
              Get set up · {progress} of {GET_SET_UP_ITEMS.length}
            </span>
            {snapshot ? (
              <button
                type="button"
                className={`${SKIP} ml-auto shrink-0`}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  hideGetSetUpForVisit();
                }}
              >
                Hide for now
              </button>
            ) : null}
          </span>
          <span className="mt-0.5 block text-[15px] font-semibold leading-tight text-foreground">
            {title}
          </span>
          {/* Was: truncate (consciously-home-sections-v2 → wrap to two lines). */}
          <span className="mt-0.5 line-clamp-2 block text-[13px] leading-snug text-muted">
            {body}
          </span>
        </span>
        <SelectChevron direction="right" className="relative z-[1] shrink-0" />
      </span>
      <span className="ml-[3.25rem] mr-8 block h-1.5 max-w-[160px] overflow-hidden rounded-full bg-[#E6DDCB]">
        <span
          className="block h-full rounded-full bg-[#C8A46A] transition-[width] duration-300"
          style={{ width: `${pct}%` }}
        />
      </span>
    </>
  );

  return (
    <>
      {openAsSheet ? (
        <button
          type="button"
          data-dash-reveal
          aria-label="Get set up"
          className={`${rowClass} cursor-pointer`}
          onClick={() => openLifeWant(href)}
        >
          {rowInner}
        </button>
      ) : (
        <Link
          href={href}
          data-dash-reveal
          aria-label="Get set up"
          className={rowClass}
        >
          {rowInner}
        </Link>
      )}
      <LifeYouWantSheet
        open={lifeWantOpen}
        onClose={closeLifeWant}
        initialStep={lifeWantOpts.step}
        initialMode={lifeWantOpts.mode}
      />
    </>
  );
}
