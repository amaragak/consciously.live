/**
 * Bad day → good day continuum check-in (consciously-heal-deeper).
 */

import {
  continuumIndexToScore,
  HEAL_FEEL_OPTIONS,
  scoreToContinuumIndex,
  scoreToFeelLabel,
  type HealFeelLabel,
} from "@/lib/heal-deeper";

export function HealFeelSlider({
  score,
  onChange,
  title = "Right now it feels",
  dark = true,
}: {
  score: number | null;
  onChange: (score: number) => void;
  title?: string;
  dark?: boolean;
}) {
  const index = score == null ? 3 : scoreToContinuumIndex(score);
  const label: HealFeelLabel =
    score == null ? "Mostly good" : scoreToFeelLabel(score);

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
      <p className={`${title ? "mt-3" : ""} font-display text-[22px] leading-none`}>{label}</p>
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
        className={`mt-1 flex justify-between text-[11px] ${
          dark ? "text-[rgb(243_237_226_/_0.5)]" : "text-muted"
        }`}
      >
        <span>Bad day</span>
        <span>Good day</span>
      </div>
    </section>
  );
}

export function HealFeelBeforeAfter({
  before,
  after,
  onChange,
}: {
  before: number | null;
  after: number | null;
  onChange: (score: number) => void;
}) {
  const beforeLabel = before != null ? scoreToFeelLabel(before) : "—";
  const afterLabel = after != null ? scoreToFeelLabel(after) : "—";
  return (
    <section className="rounded-2xl bg-[#1E232E] p-4 text-[#F3EDE2] shadow-[0_2px_10px_rgb(15_27_45_/_0.06)]">
      <h2 className="text-xs font-semibold uppercase tracking-[1.6px] text-[rgb(243_237_226_/_0.55)]">
        How does it feel now?
      </h2>
      <p className="mt-2 text-sm text-[rgb(243_237_226_/_0.7)]">
        Before: {beforeLabel} → Now: {afterLabel}
      </p>
      <div className="mt-3">
        <HealFeelSlider score={after} onChange={onChange} title="" dark />
      </div>
    </section>
  );
}
