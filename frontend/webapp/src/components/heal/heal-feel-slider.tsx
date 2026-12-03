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
  checkInLabelsForKind,
  CARRYING_CHECKIN_LABELS,
  HEAL_SETUP_GOLD,
  type HealSetupKind,
} from "@/lib/heal-setup-kinds";
import type { HealType } from "@/lib/heal-store";
import { useCallback, useRef } from "react";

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
  showStillRight,
  onCommit,
  onConfirmStillRight,
  healType,
  setupKind,
  sensitive = false,
  dark = true,
  question,
}: {
  score: number | null;
  /** "Set today" / "Set 28 Nov" — omit before first value. */
  setDateLabel?: string | null;
  showStillRight?: boolean;
  onCommit: (score: number) => void;
  onConfirmStillRight?: () => void;
  healType?: HealType;
  setupKind?: HealSetupKind;
  sensitive?: boolean;
  dark?: boolean;
  question?: string;
}) {
  const labels = sensitive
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

  return (
    <div>
      {q || setDateLabel ? (
        <div className="flex items-baseline justify-between gap-2">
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
            <p className={`shrink-0 text-[12px] ${mute}`}>{setDateLabel}</p>
          ) : null}
        </div>
      ) : null}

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
            ? String(continuumIndexToScore(index))
            : "Not set yet"
        }
        className="relative mt-4 h-7 w-full cursor-pointer touch-none select-none outline-none"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          commitFromX(e.clientX);
        }}
        onPointerMove={(e) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
          commitFromX(e.clientX);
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
        {/* Thumb */}
        <span
          className="pointer-events-none absolute top-1/2 size-[18px] -translate-x-1/2 -translate-y-1/2 rounded-full"
          style={{
            left: `${thumbPct}%`,
            backgroundColor: hasValue ? GOLD : THUMB_EMPTY,
            boxShadow: hasValue
              ? "0 1px 4px rgb(0 0 0 / 0.35)"
              : "0 1px 3px rgb(0 0 0 / 0.2)",
          }}
          aria-hidden
        />
      </div>

      <div className={`mt-1 flex justify-between gap-3 text-[11px] ${mute}`}>
        <span className="max-w-[45%]">{labels.left}</span>
        <span className="max-w-[45%] text-right">{labels.right}</span>
      </div>
      {showStillRight && onConfirmStillRight ? (
        <div className="mt-3 flex items-center justify-between gap-3">
          <p
            className={`text-[13px] ${
              dark ? "text-[rgb(243_237_226_/_0.7)]" : "text-muted"
            }`}
          >
            Still right?
          </p>
          <button
            type="button"
            onClick={onConfirmStillRight}
            className={`cursor-pointer rounded-full px-3.5 py-1.5 text-[13px] font-semibold ${
              dark
                ? "bg-[rgb(243_237_226_/_0.12)] text-[#F3EDE2] ring-1 ring-[rgb(243_237_226_/_0.28)]"
                : "bg-[rgb(15_27_45_/_0.06)] text-foreground"
            }`}
          >
            Yes
          </button>
        </div>
      ) : null}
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
