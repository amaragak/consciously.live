/**
 * Kind-aware continuum check-in (consciously-heal-deeper + setup-update-v4).
 */

import {
  continuumIndexToScore,
  scoreToContinuumIndex,
} from "@/lib/heal-deeper";
import {
  checkInLabelsForKind,
  type HealSetupKind,
} from "@/lib/heal-setup-kinds";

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
      <input
        type="range"
        min={0}
        max={4}
        step={1}
        value={index}
        aria-label={title || "How it feels"}
        onChange={(e) => onChange(continuumIndexToScore(Number(e.target.value)))}
        className="mt-4 w-full accent-[#C8A46A]"
      />
      <div
        className={`mt-1 flex justify-between gap-3 text-[11px] ${
          dark ? "text-[rgb(243_237_226_/_0.5)]" : "text-muted"
        }`}
      >
        <span className="max-w-[45%]">{labels.left}</span>
        <span className="max-w-[45%] text-right">{labels.right}</span>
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
}: {
  before: number | null;
  after: number | null;
  onChange: (score: number) => void;
  setupKind?: HealSetupKind;
}) {
  const labels = checkInLabelsForKind(setupKind);
  const labelFor = (score: number | null) => {
    if (score == null) return "—";
    const i = scoreToContinuumIndex(score);
    return labels.values[i] ?? "—";
  };
  const beforeLabel = labelFor(before);
  const afterLabel = labelFor(after);
  return (
    <section className="rounded-2xl bg-[#1E232E] p-4 text-[#F3EDE2] shadow-[0_2px_10px_rgb(15_27_45_/_0.06)]">
      <h2 className="text-xs font-semibold uppercase tracking-[1.6px] text-[rgb(243_237_226_/_0.55)]">
        How does it feel now?
      </h2>
      <p className="mt-2 text-sm text-[rgb(243_237_226_/_0.7)]">
        Before: {beforeLabel} → Now: {afterLabel}
      </p>
      <div className="mt-3">
        <HealFeelSlider
          score={after}
          onChange={onChange}
          title=""
          dark
          setupKind={setupKind}
        />
      </div>
    </section>
  );
}
