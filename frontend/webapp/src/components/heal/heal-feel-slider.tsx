/**
 * Kind-aware mood slider that holds its value (consciously-heal-mood-slider).
 * Track / dots / gold thumb: consciously-heal-details-slider.
 */

import {
  continuumIndexToScore,
  scoreToContinuumIndex,
} from "@/lib/heal-deeper";
import {
  checkInLabelsForHealType,
  checkInLabelsForItem,
  checkInLabelsForKind,
  CARRYING_CHECKIN_LABELS,
  HEAL_SETUP_GOLD,
  type HealSetupKind,
} from "@/lib/heal-setup-kinds";
import {
  moodSliderHeadHollow,
  type HealItem,
  type HealType,
} from "@/lib/heal-store";
import { useCallback, useRef, useState } from "react";

const GOLD = HEAL_SETUP_GOLD;
const TRACK_DIM = "rgb(243 237 226 / 0.22)";
const THUMB_EMPTY = "rgb(243 237 226 / 0.55)";

function indexFromClientX(
  clientX: number,
  el: HTMLElement,
): number {
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0) return 2;
  const t = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
  return Math.round(t * 4);
}

/** Compact hero / post-exercise slider: snap 1–5, save on release. */
export function HealMoodHoldSlider({
  score,
  setDateLabel,
  lastSetAt,
  showStillRight,
  onCommit,
  onConfirmStillRight,
  healType,
  setupKind,
  item,
  sensitive = false,
  dark = true,
  question,
  /** Hero scroll: question / track as separate fade rows (last-moment). */
  fadeRows = false,
  /** Class on the first fade row when `fadeRows` (e.g. top border under feelings). */
  fadeRowClassName = "",
}: {
  score: number | null;
  /** "Set today" / "Set 28 Nov" — omit before first value. */
  setDateLabel?: string | null;
  /** ISO of last slider set — hollow head after 3 days (simplify-checkins). */
  lastSetAt?: string | null;
  showStillRight?: boolean;
  onCommit: (score: number) => void;
  onConfirmStillRight?: () => void;
  healType?: HealType;
  setupKind?: HealSetupKind;
  /** Prefer item so custom slider ends apply (consciously-heal-edit-checkins). */
  item?: Pick<
    HealItem,
    "type" | "sensitive" | "checkInLeft" | "checkInRight" | "checkInMids"
  >;
  sensitive?: boolean;
  dark?: boolean;
  question?: string;
  fadeRows?: boolean;
  fadeRowClassName?: string;
}) {
  // showStillRight / onConfirmStillRight kept for call-site compat; UI removed.
  void showStillRight;
  void onConfirmStillRight;
  const labels = item
    ? checkInLabelsForItem(item)
    : sensitive
      ? CARRYING_CHECKIN_LABELS
      : healType != null
        ? checkInLabelsForHealType(healType)
        : checkInLabelsForKind(setupKind ?? "other");
  const q =
    question ??
    (sensitive
      ? "How are you doing with this?"
      : "How do you feel about this today?");
  /* Was (carrying): "How heavy is it today?" */
  const hasValue = score != null;
  const index = hasValue ? scoreToContinuumIndex(score) : 2;
  const mute = dark ? "text-[rgb(243_237_226_/_0.5)]" : "text-muted";
  const trackRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const showBubble = dragging || hoverIndex != null;
  const bubbleIndex = dragging ? index : (hoverIndex ?? index);
  const bubbleLabel = labels.values[bubbleIndex] ?? "";

  const commitFromX = useCallback(
    (clientX: number) => {
      const el = trackRef.current;
      if (!el) return;
      onCommit(continuumIndexToScore(indexFromClientX(clientX, el)));
    },
    [onCommit],
  );

  /* Was: native <input type="range"> with accent / thick system track. */

  const fillPct = hasValue ? (index / 4) * 100 : 0;
  const thumbPct = hasValue ? (index / 4) * 100 : 50;
  const hollowHead =
    hasValue && moodSliderHeadHollow(lastSetAt ?? null);
  const bubblePct = (bubbleIndex / 4) * 100;

  const header =
    q || setDateLabel ? (
      <div className="flex min-w-0 items-baseline justify-between gap-2">
        {q ? (
          <p
            className={`min-w-0 flex-1 text-[13px] leading-snug ${
              dark ? "text-[rgb(243_237_226_/_0.85)]" : "text-foreground"
            }`}
          >
            {q}
          </p>
        ) : (
          <span />
        )}
        {setDateLabel ? (
          <p className={`max-w-[40%] shrink-0 truncate text-[12px] ${mute}`}>
            {setDateLabel}
          </p>
        ) : null}
      </div>
    ) : null;

  const track = (
    <>
      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-label={q || "How it feels"}
        aria-valuemin={1}
        aria-valuemax={5}
        aria-valuenow={hasValue ? continuumIndexToScore(index) : undefined}
        aria-valuetext={
          hasValue
            ? labels.values[index] ?? String(continuumIndexToScore(index))
            : "Not set yet"
        }
        className={`relative h-7 w-full max-w-full cursor-pointer touch-none select-none outline-none ${
          fadeRows || header ? "mt-4" : ""
        }`}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          setDragging(true);
          commitFromX(e.clientX);
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            commitFromX(e.clientX);
            return;
          }
          /* Desktop hover bubble over a position. */
          if (e.pointerType === "mouse") {
            setHoverIndex(indexFromClientX(e.clientX, e.currentTarget));
          }
        }}
        onPointerUp={() => setDragging(false)}
        onPointerCancel={() => setDragging(false)}
        onPointerLeave={() => {
          if (!dragging) setHoverIndex(null);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
            e.preventDefault();
            onCommit(continuumIndexToScore(Math.max(0, index - 1)));
          } else if (e.key === "ArrowRight" || e.key === "ArrowUp") {
            e.preventDefault();
            onCommit(continuumIndexToScore(Math.min(4, index + 1)));
          } else if (e.key === "Home") {
            e.preventDefault();
            onCommit(continuumIndexToScore(0));
          } else if (e.key === "End") {
            e.preventDefault();
            onCommit(continuumIndexToScore(4));
          }
        }}
      >
        {showBubble && bubbleLabel ? (
          <span
            className="pointer-events-none absolute bottom-[calc(100%+8px)] z-10 max-w-[min(100%,11rem)] -translate-x-1/2 truncate rounded-full border border-border bg-card px-2.5 py-1 text-center text-[11px] font-semibold leading-tight text-foreground shadow-[0_2px_10px_rgb(15_27_45_/_0.12)]"
            style={{ left: `${bubblePct}%` }}
          >
            {bubbleLabel}
          </span>
        ) : null}
        {/* Thin quiet track */}
        <div
          className="pointer-events-none absolute left-0 right-0 top-1/2 h-[2px] -translate-y-1/2 rounded-full"
          style={{ backgroundColor: dark ? TRACK_DIM : "rgb(15 27 45 / 0.14)" }}
          aria-hidden
        />
        {/* Gold fill to thumb */}
        {hasValue ? (
          <div
            className="pointer-events-none absolute left-0 top-1/2 h-[2px] -translate-y-1/2 rounded-full"
            style={{
              width: `${fillPct}%`,
              backgroundColor: GOLD,
            }}
            aria-hidden
          />
        ) : null}
        {/* Five snap dots */}
        <div
          className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2"
          aria-hidden
        >
          {[0, 1, 2, 3, 4].map((i) => {
            const lit = hasValue && i <= index;
            return (
              <span
                key={i}
                className="absolute size-[7px] -translate-x-1/2 -translate-y-1/2 rounded-full"
                style={{
                  left: `${(i / 4) * 100}%`,
                  top: "50%",
                  backgroundColor: lit
                    ? GOLD
                    : dark
                      ? "rgb(243 237 226 / 0.35)"
                      : "rgb(15 27 45 / 0.22)",
                }}
              />
            );
          })}
        </div>
        {/* Thumb — hollow after 3 days (simplify-checkins); track fill stays. */}
        <span
          className="pointer-events-none absolute top-1/2 size-[18px] -translate-x-1/2 -translate-y-1/2 rounded-full"
          style={{
            left: `${thumbPct}%`,
            backgroundColor:
              hasValue && !hollowHead ? GOLD : THUMB_EMPTY,
            boxShadow:
              hasValue && !hollowHead
                ? "0 1px 4px rgb(0 0 0 / 0.35)"
                : "0 1px 3px rgb(0 0 0 / 0.2)",
            border:
              hollowHead && hasValue
                ? `1.5px solid ${GOLD}`
                : undefined,
          }}
          aria-hidden
        />
      </div>

      <div
        className={`mt-1 flex min-w-0 justify-between gap-3 text-[11px] ${mute}`}
      >
        <span className="min-w-0 max-w-[45%] truncate">{labels.left}</span>
        <span className="min-w-0 max-w-[45%] truncate text-right">
          {labels.right}
        </span>
      </div>
      {/* Was: "Still right?" / Yes after 14 days (mood-slider).
          Removed — value holds with no confirmation (no-stale-journal-links-v2). */}
    </>
  );

  if (fadeRows) {
    const firstClass = ["min-w-0 w-full max-w-full", fadeRowClassName]
      .filter(Boolean)
      .join(" ");
    return (
      <>
        {header ? (
          <div className={firstClass}>{header}</div>
        ) : (
          <div className={firstClass}>{track}</div>
        )}
        {header ? <div className="min-w-0 w-full max-w-full">{track}</div> : null}
      </>
    );
  }

  return (
    <div className="min-w-0 w-full max-w-full">
      {header}
      {track}
    </div>
  );
}

/** @deprecated Prefer HealMoodHoldSlider — kept for older call sites. */
export function HealFeelSlider({
  score,
  onChange,
  title = "Today",
  dark = true,
  setupKind = "other",
  streakDays = 0,
}: {
  score: number | null;
  onChange: (score: number) => void;
  title?: string;
  dark?: boolean;
  setupKind?: HealSetupKind;
  /** Consecutive check-in days; shown when ≥ 2. */
  streakDays?: number;
}) {
  const labels = checkInLabelsForKind(setupKind);
  const index = score == null ? 3 : scoreToContinuumIndex(score);
  const valueLabel = labels.values[index] ?? labels.values[2]!;

  return (
    <section
      className={`rounded-2xl p-4 shadow-[0_2px_10px_rgb(15_27_45_/_0.06)] ${
        dark
          ? "bg-[#1E232E] text-[#F3EDE2]"
          : "border border-border bg-card text-foreground"
      }`}
    >
      {title ? (
        <h2
          className={`text-xs font-semibold uppercase tracking-[1.6px] ${
            dark ? "text-[rgb(243_237_226_/_0.55)]" : "text-heal-accent"
          }`}
        >
          {title}
        </h2>
      ) : null}
      <p className={`${title ? "mt-3" : ""} font-display text-[22px] leading-none`}>
        {valueLabel}
      </p>
      <div className="mt-3">
        <HealMoodHoldSlider
          score={score}
          onCommit={onChange}
          setupKind={setupKind}
          dark={dark}
          question=""
        />
      </div>
      {streakDays >= 2 ? (
        <p
          className={`mt-3 text-[12px] ${
            dark ? "text-[rgb(243_237_226_/_0.55)]" : "text-muted"
          }`}
        >
          Checked in {streakDays} days in a row. Takes a second.
        </p>
      ) : null}
    </section>
  );
}

export function HealFeelBeforeAfter({
  before,
  after,
  onChange,
  setupKind = "other",
  healType,
  sensitive = false,
}: {
  before: number | null;
  after: number | null;
  onChange: (score: number) => void;
  setupKind?: HealSetupKind;
  healType?: HealType;
  sensitive?: boolean;
}) {
  const labels = sensitive
    ? CARRYING_CHECKIN_LABELS
    : healType != null
      ? checkInLabelsForHealType(healType)
      : checkInLabelsForKind(setupKind);
  const labelFor = (score: number | null) => {
    if (score == null) return "—";
    const i = scoreToContinuumIndex(score);
    return labels.values[i] ?? "—";
  };
  const held = after ?? before;
  return (
    <section className="rounded-2xl bg-[#1E232E] p-4 text-[#F3EDE2] shadow-[0_2px_10px_rgb(15_27_45_/_0.06)]">
      <h2 className="text-xs font-semibold uppercase tracking-[1.6px] text-[rgb(243_237_226_/_0.55)]">
        {sensitive ? "How heavy is it now?" : "How does it feel now?"}
      </h2>
      <p className="mt-2 text-sm text-[rgb(243_237_226_/_0.7)]">
        Before: {labelFor(before)}
        {after != null && after !== before
          ? ` → Now: ${labelFor(after)}`
          : null}
      </p>
      <div className="mt-3">
        <HealMoodHoldSlider
          score={held}
          onCommit={onChange}
          healType={healType}
          setupKind={setupKind}
          sensitive={sensitive}
          dark
          question="Move if it shifted — optional"
        />
      </div>
    </section>
  );
}
