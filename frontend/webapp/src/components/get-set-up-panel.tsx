"use client";

import { useEffect, useMemo, useState } from "react";
import { Link } from "@/lib/spa-nav";
import { PRIMARY_ACCENT_FILL_STYLE } from "@/components/primary-create-button";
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
  skipGetSetUpItem,
  type GetSetUpDoneMap,
  type GetSetUpItemDef,
  type GetSetUpSnapshot,
} from "@/lib/get-set-up";
import { subscribeIdeateCloud } from "@/lib/ideate-cloud";
import {
  onboardingGapRows,
  type OnboardingGapRow,
} from "@/lib/onboarding-get-set-up";
import { ONBOARDING_CHANGED } from "@/lib/onboarding-state";

const PANEL =
  "rounded-[22px] border border-border bg-surface-card shadow-[0_2px_14px_rgba(15,27,45,0.05)]";
const MIST_BTN =
  "inline-flex h-[38px] shrink-0 items-center justify-center rounded-full border border-[#AFC2DC] px-5 text-[14px] font-semibold text-on-accent";
const OUTLINE_BTN =
  "inline-flex h-[38px] shrink-0 items-center justify-center rounded-full border border-border bg-surface-card px-4 text-[14px] font-semibold text-foreground";
const SKIP =
  "cursor-pointer text-[13px] text-[#8A8478] underline-offset-2 hover:underline";
/** Desktop tiles: border, no fill (desktop-navy-header-v2). */
const TILE =
  "flex min-w-0 flex-col gap-2.5 rounded-2xl border border-border bg-transparent p-4";
const TILE_GRID =
  "mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3";

/* Previous item icons + done chips — tiles are text-first; count covers completed.
const ICON_WRAP = "flex size-10 …";
function ItemIcon({ id }: { id: GetSetUpItemDef["id"] }) { … }
function TickMark() { … }
function capitaliseFirst(label: string): string { … }
*/

function ProgressHeader({ snapshot }: { snapshot: GetSetUpSnapshot }) {
  const pct = Math.round((snapshot.progress / GET_SET_UP_ITEMS.length) * 100);
  return (
    <div className="flex flex-col gap-2.5 md:flex-row md:items-center md:gap-4">
      <div className="flex items-baseline justify-between gap-3 md:contents">
        <h2 className="font-display text-[21px] font-normal text-foreground md:text-[24px]">
          Get set up
        </h2>
        <button
          type="button"
          onClick={() => hideGetSetUpForVisit()}
          className={`${SKIP} md:order-last md:ml-auto`}
        >
          Hide for now
        </button>
      </div>
      <span className="flex min-w-0 items-center gap-2.5">
        <span className="h-1.5 w-full max-w-[160px] overflow-hidden rounded-full bg-[#E6DDCB] md:w-40">
          <span
            className="block h-full rounded-full bg-[#C8A46A] transition-[width] duration-300"
            style={{ width: `${pct}%` }}
          />
        </span>
        <span className="shrink-0 text-[13px] font-semibold text-foreground">
          {snapshot.progress} of {GET_SET_UP_ITEMS.length}
          <span className="md:hidden"> done</span>
        </span>
      </span>
      {/* Completed chips — superseded by count-only header (navy-header-v2).
      {snapshot.chips.length > 0 ? (
        <div className="flex flex-wrap gap-1.5 md:flex-1">
          {snapshot.chips.map((chip) => (
            <span key={chip.id} className="…">{chip.label}</span>
          ))}
        </div>
      ) : null}
      */}
    </div>
  );
}

function ItemTile({
  item,
  primary,
}: {
  item: GetSetUpItemDef;
  primary: boolean;
}) {
  return (
    <div className={TILE}>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="text-[15.5px] font-semibold text-foreground">{item.title}</p>
        <p className="text-[13.5px] leading-snug text-muted">{item.body}</p>
      </div>
      <div className="mt-auto flex items-center gap-3">
        <Link
          href={item.href}
          className={primary ? MIST_BTN : OUTLINE_BTN}
          style={primary ? PRIMARY_ACCENT_FILL_STYLE : undefined}
        >
          {item.action}
        </Link>
        <button
          type="button"
          className={SKIP}
          onClick={() => skipGetSetUpItem(item.id)}
        >
          Skip
        </button>
      </div>
    </div>
  );
}

function GapTile({
  row,
  primary,
}: {
  row: OnboardingGapRow;
  primary: boolean;
}) {
  return (
    <div className={TILE}>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="text-[15.5px] font-semibold text-foreground">{row.title}</p>
        <p className="text-[13.5px] leading-snug text-muted">{row.body}</p>
      </div>
      <div className="mt-auto flex items-center gap-3">
        <Link
          href={row.href}
          className={primary ? MIST_BTN : OUTLINE_BTN}
          style={primary ? PRIMARY_ACCENT_FILL_STYLE : undefined}
        >
          {row.action}
        </Link>
      </div>
    </div>
  );
}

/** Talk it through — navy tile with mist CTA (first in the grid). */
function VoiceTile({ row }: { row: OnboardingGapRow }) {
  return (
    <div className="relative flex min-w-0 flex-col gap-2.5 overflow-hidden rounded-2xl bg-[#1E232E] p-4 text-[#F7F1E6]">
      <span className="navy-paisley-plate" aria-hidden />
      <div className="relative z-[1] flex min-w-0 flex-1 flex-col gap-1">
        <p className="text-[15.5px] font-semibold">{row.title}</p>
        <p className="text-[13.5px] leading-snug text-[#D8D0C2]">{row.body}</p>
      </div>
      <div className="relative z-[1] mt-auto flex items-center gap-3">
        <Link
          href={row.href}
          className={MIST_BTN}
          style={PRIMARY_ACCENT_FILL_STYLE}
        >
          {row.action}
        </Link>
      </div>
    </div>
  );
}

/* Previous row + card layouts — replaced by tile grid (navy-header-v2).
function ItemCard({ item, primary }: { item: GetSetUpItemDef; primary: boolean }) { … }
function ItemRow({ item, primary }: { item: GetSetUpItemDef; primary: boolean }) { … }
function OnboardingGapRowView({ row, primary }: { row: OnboardingGapRow; primary: boolean }) { … }
*/

export function GetSetUpPanel() {
  /* Sync local detections on first paint — avoid emptyDoneMap → all-rows flash. */
  const [done, setDone] = useState<GetSetUpDoneMap>(() => initialGetSetUpDoneMap());
  const [tick, setTick] = useState(0);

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
    // tick forces rebuild after skip / hide
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [done, tick],
  );

  const onboardingRows = useMemo(() => onboardingGapRows(), [tick]);

  if (!snapshot && onboardingRows.length === 0) return null;

  if (snapshot?.hiddenThisVisit) {
    return (
      <div
        data-dash-reveal
        className={`${PANEL} flex items-center justify-between gap-3 px-5 py-3`}
      >
        <p className="min-w-0 truncate text-[14px] text-muted">
          Get set up · {snapshot.progress} of {GET_SET_UP_ITEMS.length} ·{" "}
          {snapshot.remaining.length} left
        </p>
        <Link
          href={
            onboardingRows[0]?.href ??
            snapshot.remaining[0]?.href ??
            "/"
          }
          className="shrink-0 text-[13px] font-semibold text-accent-link"
          onClick={() => clearGetSetUpVisitHide()}
        >
          Continue
        </Link>
      </div>
    );
  }

  const remaining = snapshot?.remaining ?? [];
  const voiceRow = onboardingRows.find((r) => r.kind === "voice");
  const gapRows = onboardingRows.filter((r) => r.kind === "row");
  const hasTiles = Boolean(voiceRow) || gapRows.length > 0 || remaining.length > 0;

  return (
    <section
      data-dash-reveal
      aria-label="Get set up"
      className={`${PANEL} px-4 py-4 md:px-[22px] md:py-5`}
    >
      {snapshot ? (
        <ProgressHeader snapshot={snapshot} />
      ) : (
        <h2 className="font-display text-[21px] font-normal text-foreground md:text-[24px]">
          Get set up
        </h2>
      )}
      {hasTiles ? (
        <div className={TILE_GRID}>
          {voiceRow ? <VoiceTile row={voiceRow} /> : null}
          {gapRows.map((row, index) => (
            <GapTile
              key={row.id}
              row={row}
              primary={!voiceRow && index === 0 && remaining.length === 0}
            />
          ))}
          {remaining.map((item, index) => (
            <ItemTile
              key={item.id}
              item={item}
              primary={!voiceRow && gapRows.length === 0 && index === 0}
            />
          ))}
        </div>
      ) : null}
    </section>
  );
}
