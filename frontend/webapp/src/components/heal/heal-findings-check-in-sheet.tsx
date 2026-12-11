/**
 * Check in sheet for "Good feelings found again in"
 * (consciously-heal-check-in-sheet → check-in-sheet-fix).
 */

import { useEffect, useState } from "react";
import { HEAL_PRIMARY, HealOverlay } from "@/components/heal/heal-bits";
import { BottomSheet } from "@/components/plan/raise-ceiling-panel";
import { useMinWidth } from "@/hooks/use-min-width";
import {
  qualityLabel,
  type HealFillItIdea,
  type HealFindingEntry,
  type HealItem,
  type HealQualityAnswer,
} from "@/lib/heal-store";
import { guestWritingDone, isSharedGuestSession } from "@/lib/shared-guest";

const ANSWER_OPTS: Array<{ id: HealQualityAnswer; label: string }> = [
  { id: "no", label: "No" },
  { id: "a_bit", label: "A bit" },
  { id: "yes", label: "Yes" },
];

export type HealFindingsCheckInMode = "check_in" | "tried";

/** @deprecated Lowercasing removed — entry text stays as written (check-in-sheet-fix). */
export function entryPhraseForCheckIn(raw: string): string {
  return raw.trim();
}

export function checkInQuestion(mode: HealFindingsCheckInMode): string {
  if (mode === "tried") {
    return "Did you find any of these feelings in it?";
  }
  return "Lately, have you found these feelings in it?";
}

function entryPanelLabel(mode: HealFindingsCheckInMode, item: HealItem): string {
  if (mode === "tried") return "Things to try";
  return item.type === "pattern"
    ? "Times it went differently"
    : "Good feelings found again in";
}

/**
 * Soft-fill track + raised white selected segment (settings-style),
 * full-width equal thirds for No · A bit · Yes.
 */
export function HealAnswerSegment({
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
      className="flex w-full gap-0.5 rounded-full bg-background p-1"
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
                ? "bg-card text-foreground shadow-[0_1px_3px_rgb(15_27_45_/_0.12)]"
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
  finding,
  mode,
  onClose,
  onSave,
}: {
  open: boolean;
  item: HealItem;
  idea?: HealFillItIdea | null;
  /** Finding entry (consciously-heal-finding-again) — preferred over idea. */
  finding?: HealFindingEntry | null;
  mode: HealFindingsCheckInMode;
  onClose: () => void;
  onSave: (payload: {
    answers: Record<string, HealQualityAnswer>;
    note: string;
  }) => void;
}) {
  const wide = useMinWidth(768);
  const target = finding ?? idea ?? null;
  const [answers, setAnswers] = useState<
    Partial<Record<string, HealQualityAnswer>>
  >({});
  const [note, setNote] = useState("");

  useEffect(() => {
    if (!open) return;
    setAnswers({});
    setNote("");
  }, [open, target?.id]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open || !target) return null;

  // Exact wording as written — never change case (check-in-sheet-fix).
  const entryText = (
    item.useOwnWords && target.textOwn?.trim() ? target.textOwn : target.text
  ).trim();
  const question =
    item.type === "pattern" && mode === "check_in"
      ? "Lately, have you met it like this?"
      : checkInQuestion(mode);
  const answered = Object.values(answers).some((v) => v != null);

  const body = (
    <div className="flex flex-col gap-4 pb-1">
      <div className="rounded-xl bg-background px-3.5 py-3">
        <p className="text-[12px] text-muted">
          {item.type === "pattern"
            ? "Meeting it differently"
            : "Finding the feelings again"}
          {/* Was: entryPanelLabel(mode, item) */}
        </p>
        <p className="mt-1 text-[15px] font-semibold leading-snug text-foreground">
          {entryText}
        </p>
      </div>

      <p className="text-[14px] leading-snug text-muted">{question}</p>

      {item.qualities.length ? (
        <ul>
          {item.qualities.map((q) => (
            <li
              key={q.id}
              className="border-b border-border py-3.5 first:pt-0"
            >
              <span className="block text-[15px] font-medium text-foreground">
                {qualityLabel(item, q)}
              </span>
              <div className="mt-2">
                <HealAnswerSegment
                  value={answers[q.id] ?? null}
                  ariaLabel={qualityLabel(item, q)}
                  onChange={(next) =>
                    setAnswers((prev) => ({ ...prev, [q.id]: next }))
                  }
                />
              </div>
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
        <input
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className="mt-1.5 w-full rounded-xl border border-border bg-card px-3 py-2.5 text-[15px] text-foreground outline-none placeholder:text-muted focus:border-heal-accent"
        />
      </label>
    </div>
  );

  function save() {
    if (!answered) return;
    // Guest: keep answers on device only; Save opens "Keep this check-in".
    if (isSharedGuestSession()) {
      guestWritingDone("keep_checkin");
      return;
    }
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
        <div className="flex max-h-[min(92dvh,760px)] flex-col overflow-hidden">
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-5 sm:px-6">
            <h2 className="text-[17px] font-semibold text-foreground">
              Check in
            </h2>
            <div className="mt-4">{body}</div>
          </div>
          <div className="border-t border-border px-5 py-4 sm:px-6">
            {saveBtn}
          </div>
        </div>
      </HealOverlay>
    );
  }

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Check in"
      titleStyle="plain"
      heightMode="fit"
      /* Unused when heightMode=fit; kept for BottomSheet API. */
      top={148}
      footer={saveBtn}
    >
      <div className="px-[18px]">{body}</div>
    </BottomSheet>
  );
}
