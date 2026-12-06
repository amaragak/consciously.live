/**
 * "Your mood slider" — demo + five editable labels
 * (consciously-heal-setup-choice-form).
 */

import { Pencil } from "lucide-react";
import { useState } from "react";
import { HEAL_OUTLINE, HEAL_PRIMARY } from "@/components/heal/heal-bits";
import { HealMoodHoldSlider } from "@/components/heal/heal-feel-slider";
import { continuumIndexToScore } from "@/lib/heal-deeper";
import {
  checkInLabelsFromEnds,
  checkInLabelsForItem,
} from "@/lib/heal-setup-kinds";
import type { HealItem } from "@/lib/heal-store";

export type MoodSliderLabels = {
  left: string;
  right: string;
  mids: [string, string, string];
};

export function moodSliderLabelsFromItem(
  item: Pick<
    HealItem,
    "type" | "sensitive" | "checkInLeft" | "checkInRight" | "checkInMids"
  >,
): MoodSliderLabels {
  const labels = checkInLabelsForItem(item);
  return {
    left: labels.left,
    right: labels.right,
    mids: [labels.values[1], labels.values[2], labels.values[3]],
  };
}

export function HealMoodSliderCard({
  labels,
  onChangeLabels,
  eyebrow = "Your mood slider",
}: {
  labels: MoodSliderLabels;
  /** Persist edited labels (Check it over / Details). */
  onChangeLabels: (next: MoodSliderLabels) => void;
  eyebrow?: string;
}) {
  const [demoScore, setDemoScore] = useState<number | null>(
    continuumIndexToScore(2),
  );
  const [editing, setEditing] = useState(false);
  const [draftLeft, setDraftLeft] = useState(labels.left);
  const [draftRight, setDraftRight] = useState(labels.right);
  const [draftMids, setDraftMids] = useState<[string, string, string]>(
    labels.mids,
  );

  const values = checkInLabelsFromEnds(
    labels.left,
    labels.right,
    labels.mids,
  ).values;

  function startEdit() {
    setDraftLeft(labels.left);
    setDraftRight(labels.right);
    setDraftMids([...labels.mids] as [string, string, string]);
    setEditing(true);
  }

  function saveEdit() {
    const next: MoodSliderLabels = {
      left: draftLeft.trim() || labels.left,
      right: draftRight.trim() || labels.right,
      mids: [
        draftMids[0].trim() || labels.mids[0],
        draftMids[1].trim() || labels.mids[1],
        draftMids[2].trim() || labels.mids[2],
      ],
    };
    onChangeLabels(next);
    setEditing(false);
  }

  return (
    <section className="rounded-2xl border border-border bg-card px-4 py-4 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
      <h2 className="text-xs font-semibold uppercase tracking-[1.6px] text-accent-strong">
        {eyebrow}
      </h2>
      <p className="mt-1.5 text-[13px] leading-snug text-muted">
        On the item&apos;s page you move this slider whenever how you feel about
        it shifts. Try it: hold a position to see what it means.
      </p>
      <div className="mt-4">
        <HealMoodHoldSlider
          score={demoScore}
          onCommit={setDemoScore}
          dark={false}
          question=""
          item={{
            type: "regret",
            sensitive: false,
            checkInLeft: labels.left,
            checkInRight: labels.right,
            checkInMids: labels.mids,
          }}
        />
      </div>
      <div className="mt-4 border-t border-border/70 pt-3">
        <div className="flex items-start justify-between gap-2">
          <p className="text-[13px] font-semibold text-foreground">
            What each position means
          </p>
          {!editing ? (
            <button
              type="button"
              onClick={startEdit}
              aria-label="Edit slider labels"
              className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#C8A46A] hover:bg-[rgb(200_164_106_/_0.12)]"
            >
              <Pencil className="size-3.5" strokeWidth={2} aria-hidden />
            </button>
          ) : null}
        </div>
        {editing ? (
          <div className="mt-2 space-y-2">
            {(
              [
                [draftLeft, setDraftLeft, "1 — left end"],
                [
                  draftMids[0],
                  (v: string) =>
                    setDraftMids([v, draftMids[1], draftMids[2]]),
                  "2",
                ],
                [
                  draftMids[1],
                  (v: string) =>
                    setDraftMids([draftMids[0], v, draftMids[2]]),
                  "3",
                ],
                [
                  draftMids[2],
                  (v: string) =>
                    setDraftMids([draftMids[0], draftMids[1], v]),
                  "4",
                ],
                [draftRight, setDraftRight, "5 — right end"],
              ] as Array<[string, (v: string) => void, string]>
            ).map(([val, setVal, ph], i) => (
              <input
                key={ph}
                value={val}
                onChange={(e) => setVal(e.target.value)}
                placeholder={ph}
                className="w-full rounded-xl border border-border bg-background px-3 py-2 text-[15px] outline-none"
                autoFocus={i === 0}
              />
            ))}
            <div className="flex flex-wrap gap-2 pt-1">
              <button type="button" className={HEAL_PRIMARY} onClick={saveEdit}>
                Save
              </button>
              <button
                type="button"
                className={HEAL_OUTLINE}
                onClick={() => setEditing(false)}
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <ol className="mt-2 space-y-1.5">
            {values.map((label, i) => (
              <li
                key={i}
                className="flex gap-2 text-[14px] leading-snug text-foreground"
              >
                <span className="w-4 shrink-0 tabular-nums text-muted">
                  {i + 1}
                </span>
                <span className="min-w-0">{label}</span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}
