/**
 * Check in sheet for "Good feelings found again in"
 * (consciously-heal-check-in-sheet).
 */

import { useEffect, useState } from "react";
import { HEAL_PRIMARY, HealOverlay } from "@/components/heal/heal-bits";
import { BottomSheet } from "@/components/plan/raise-ceiling-panel";
import { useMinWidth } from "@/hooks/use-min-width";
import {
  qualityLabel,
  type HealFillItIdea,
  type HealItem,
  type HealQualityAnswer,
} from "@/lib/heal-store";

const ANSWER_OPTS: Array<{ id: HealQualityAnswer; label: string }> = [
  { id: "no", label: "No" },
  { id: "a_bit", label: "A bit" },
  { id: "yes", label: "Yes" },
];

export type HealFindingsCheckInMode = "check_in" | "tried";

export function entryPhraseForCheckIn(raw: string): string {
  const t = raw.trim().replace(/\.$/, "");
  if (!t) return t;
  return t.charAt(0).toLowerCase() + t.slice(1);
}

export function checkInQuestion(
  mode: HealFindingsCheckInMode,
  entryText: string,
): string {
  const entry = entryPhraseForCheckIn(entryText);
  if (mode === "tried") {
    return `Did you find any of these feelings again in ${entry}?`;
  }
  return `Lately, have you found these feelings again in ${entry}?`;
}

function HealAnswerSegment({
  value,
  onChange,
  ariaLabel,
}: {
  value: HealQualityAnswer | null;
  onChange: (next: HealQualityAnswer) => void;
  ariaLabel: string;
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className="flex w-full gap-0.5 rounded-full border border-border bg-card p-1 shadow-[0_2px_8px_rgba(15,27,45,0.04)]"
    >
      {ANSWER_OPTS.map((opt) => {
        const on = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(opt.id)}
            className={`min-w-0 flex-1 cursor-pointer rounded-full px-2 py-2 text-center text-[13px] font-semibold transition-colors ${
              on
                ? "bg-[#1E232E] text-[#F4F0E8]"
                : "text-foreground hover:bg-[rgb(15_27_45_/_0.04)]"
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export function HealFindingsCheckInSheet({
  open,
  item,
  idea,
  mode,
  onClose,
  onSave,
}: {
  open: boolean;
  item: HealItem;
  idea: HealFillItIdea | null;
  mode: HealFindingsCheckInMode;
  onClose: () => void;
  onSave: (payload: {
    answers: Record<string, HealQualityAnswer>;
    note: string;
  }) => void;
}) {
  const wide = useMinWidth(768);
  const [answers, setAnswers] = useState<
    Partial<Record<string, HealQualityAnswer>>
  >({});
  const [note, setNote] = useState("");

  useEffect(() => {
    if (!open) return;
    setAnswers({});
    setNote("");
  }, [open, idea?.id]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open || !idea) return null;

  const entryText =
    item.useOwnWords && idea.textOwn?.trim() ? idea.textOwn : idea.text;
  const question = checkInQuestion(mode, entryText);
  const answered = Object.values(answers).some((v) => v != null);
  const body = (
    <div className="flex flex-col gap-5 px-1 pb-2">
      <p className="text-[15px] leading-snug text-muted">{question}</p>
      {item.qualities.length ? (
        <ul className="space-y-4">
          {item.qualities.map((q) => (
            <li key={q.id} className="flex flex-col gap-2">
              <span className="text-[15px] font-medium text-foreground">
                {qualityLabel(item, q)}
              </span>
              <HealAnswerSegment
                value={answers[q.id] ?? null}
                ariaLabel={qualityLabel(item, q)}
                onChange={(next) =>
                  setAnswers((prev) => ({ ...prev, [q.id]: next }))
                }
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">No feelings on this item yet.</p>
      )}
      <label className="block">
        <span className="text-[13px] text-muted">
          Anything to add? (optional)
        </span>
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={3}
          className="mt-1.5 w-full resize-none rounded-xl border border-border bg-background px-3 py-2 text-[15px] outline-none focus:border-heal-accent"
        />
      </label>
    </div>
  );

  function save() {
    if (!answered) return;
    const next: Record<string, HealQualityAnswer> = {};
    for (const [id, value] of Object.entries(answers)) {
      if (value) next[id] = value;
    }
    onSave({ answers: next, note });
  }

  const saveBtn = (
    <button
      type="button"
      disabled={!answered}
      className={`${HEAL_PRIMARY} w-full disabled:cursor-not-allowed disabled:opacity-45`}
      onClick={save}
    >
      Save
    </button>
  );

  if (wide) {
    return (
      <HealOverlay title="Check in" onClose={onClose}>
        <div className="overflow-y-auto px-5 py-5 sm:px-6">
          <h2 className="font-display text-[22px] leading-snug text-foreground">
            Check in
          </h2>
          <div className="mt-4">{body}</div>
          <div className="mt-5">{saveBtn}</div>
        </div>
      </HealOverlay>
    );
  }

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Check in"
      top={100}
      footer={saveBtn}
    >
      {body}
    </BottomSheet>
  );
}
