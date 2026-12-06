/**
 * Unsent letter + Let it go exercise screens.
 * Unsent letter rebuilt: consciously-heal-unsent-letter.
 */

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  HEAL_OUTLINE,
  HEAL_PAGE,
  HEAL_PRIMARY,
  HEAL_EYEBROW,
} from "@/components/heal/heal-bits";
import { HealMoodHoldSlider } from "@/components/heal/heal-feel-slider";
import { CreateFlowFooterBar } from "@/components/create-flow-footer-bar";
// Was: CreateOneFlowStepper + MobileHeaderSubPill* (consciously-heal-unsent-letter).
// import { CreateOneFlowStepper } from "@/components/create-one-flow-stepper";
import { JournalRichEditor } from "@/components/journal-rich-editor";
// import {
//   MobileHeaderSubPillPortal,
//   MobileHeaderSubPillShell,
// } from "@/components/mobile-header-sub-pill";
import { SelectChevron } from "@/components/select-chevron";
import { PRIMARY_ACCENT_FILL_STYLE } from "@/components/primary-create-button";
import {
  HEAL_GUIDED_PRACTICES,
  practiceResultLabel,
  practiceSteps,
} from "@/lib/heal-deeper";
import {
  formatLetterToLabel,
  LETTER_TO_ELSE,
  LETTER_TO_YOURSELF,
  letterPreviewPlain,
  letterToOptions,
} from "@/lib/heal-letter-to";
import {
  healItemHeroBase,
  healItemHeroGradient,
} from "@/lib/heal-item-colors";
/* Was: healItemPaisleyUrl (consciously-heal-item-hero-flat → flat gradient). */
import {
  addHealCheckin,
  addHealEntry,
  addHealPracticeRun,
  clearHealPracticeDraft,
  confirmHealMood,
  deleteHealEntry,
  entriesForItem,
  formatHealDate,
  latestCheckin,
  loadHealStore,
  moodNeedsStillRight,
  moodSetDateLabel,
  patchHealEntry,
  practiceDraftFor,
  upsertHealPracticeDraft,
  type HealEntry,
  type HealGuidedPracticeId,
  type HealItem,
  type HealStoreV1,
} from "@/lib/heal-store";
import type { JournalPrompt } from "@/lib/journal-prompts";
import { getMedimadeApiBase } from "@/lib/medimade-api";
import { plainTextToTipTapHtml } from "@/components/journal-voice-clip-extension";

/** @deprecated Prefer CreateOneFlowStepper (consciously-heal-unsent-letter). */
export function HealExerciseStepStrip({
  steps,
  stepIndex,
}: {
  steps: string[];
  stepIndex: number;
}) {
  const current = Math.min(stepIndex, steps.length - 1);
  return (
    <div className="mb-4 rounded-2xl border border-border bg-card px-4 py-3">
      <div className="flex items-center justify-between gap-2">
        <p className="min-w-0 truncate text-[13px] font-semibold text-foreground">
          {steps[current]}
        </p>
        <p className="shrink-0 text-[12px] text-muted">
          step {current + 1} of {steps.length}
        </p>
      </div>
      <div className="mt-2 flex gap-1.5">
        {steps.map((label, i) => {
          const done = i < current;
          const on = i === current;
          return (
            <div
              key={label}
              className={`h-1.5 flex-1 rounded-full ${
                done || on ? "bg-[#1E232E]" : "bg-[rgb(15_27_45_/_0.12)]"
              }`}
              title={label}
            />
          );
        })}
      </div>
    </div>
  );
}

const LETTER_STUCK_PROMPTS: JournalPrompt[] = [
  {
    id: "letter-wish",
    bucket: "topic",
    template: "What do you wish you'd known?",
    text: "What do you wish you'd known?",
  },
  {
    id: "letter-sorry",
    bucket: "topic",
    template: "What are you sorry for?",
    text: "What are you sorry for?",
  },
  {
    id: "letter-know",
    bucket: "topic",
    template: "What do you want them to know?",
    text: "What do you want them to know?",
  },
  {
    id: "letter-help",
    bucket: "topic",
    template: "What would help you now?",
    text: "What would help you now?",
  },
];

/* Was: Create stepper steps (consciously-heal-unsent-letter → exercise-rows).
const UNSET_STEPS = [
  { id: "write", label: "Write it" },
  { id: "keep", label: "Keep or delete" },
] as const;
*/

function CreateBackNextControls({
  onBack,
  onNext,
  nextLabel,
  nextDisabled,
  className = "flex h-full w-full items-center gap-1",
}: {
  onBack: () => void;
  onNext: () => void;
  nextLabel: string;
  nextDisabled?: boolean;
  className?: string;
}) {
  return (
    <div className={className}>
      <button
        type="button"
        onClick={onBack}
        className="inline-flex h-11 shrink-0 cursor-pointer items-center gap-0.5 rounded-full px-2.5 text-[15px] font-semibold text-foreground"
      >
        <svg
          viewBox="0 0 24 24"
          className="h-4 w-4"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden
        >
          <path d="M15 18l-6-6 6-6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        Back
      </button>
      <button
        type="button"
        disabled={nextDisabled}
        onClick={onNext}
        style={PRIMARY_ACCENT_FILL_STYLE}
        className="inline-flex h-11 min-w-0 flex-1 cursor-pointer items-center justify-center rounded-full border-transparent px-3 text-[15px] font-semibold accent-fill-gradient text-on-accent disabled:cursor-not-allowed disabled:opacity-40"
      >
        {nextLabel}
      </button>
    </div>
  );
}

function CreateBackNextBar({
  onBack,
  onNext,
  nextLabel,
  nextDisabled,
}: {
  onBack: () => void;
  onNext: () => void;
  nextLabel: string;
  nextDisabled?: boolean;
}) {
  return (
    <CreateFlowFooterBar mobileFloating className="!pt-0 !pb-0">
      <CreateBackNextControls
        onBack={onBack}
        onNext={onNext}
        nextLabel={nextLabel}
        nextDisabled={nextDisabled}
      />
    </CreateFlowFooterBar>
  );
}

function LetterToSelect({
  value,
  customName,
  options,
  onChange,
  onCustomName,
}: {
  value: string;
  customName: string;
  options: string[];
  onChange: (next: string) => void;
  onCustomName: (name: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number; width: number } | null>(
    null,
  );
  const listId = useId();
  const display =
    value === LETTER_TO_ELSE
      ? customName.trim() || LETTER_TO_ELSE
      : value;

  useEffect(() => {
    if (!open || !btnRef.current) {
      setPos(null);
      return;
    }
    const r = btnRef.current.getBoundingClientRect();
    setPos({
      top: r.bottom + 6,
      left: Math.max(8, Math.min(r.left, window.innerWidth - 280)),
      width: Math.max(r.width, 240),
    });
  }, [open]);

  return (
    <div className="relative flex min-w-0 flex-1 items-center gap-2">
      <button
        ref={btnRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex min-w-0 max-w-full cursor-pointer items-center gap-1.5 rounded-full border border-border bg-background px-3 py-1.5 text-left text-[14px] font-semibold text-foreground"
      >
        <span className="min-w-0 truncate">{display}</span>
        <SelectChevron open={open} />
      </button>
      {value === LETTER_TO_ELSE ? (
        <input
          value={customName}
          onChange={(e) => onCustomName(e.target.value)}
          placeholder="Name"
          className="min-w-0 flex-1 rounded-xl border border-border bg-background px-3 py-1.5 text-[14px] outline-none"
          autoFocus
        />
      ) : null}
      {open && pos
        ? createPortal(
            <>
              <button
                type="button"
                aria-label="Close"
                className="fixed inset-0 z-[140] cursor-default"
                onClick={() => setOpen(false)}
              />
              <ul
                id={listId}
                role="listbox"
                className="fixed z-[141] max-h-72 overflow-auto rounded-xl border border-border bg-card py-1 shadow-lg"
                style={{ top: pos.top, left: pos.left, width: pos.width }}
              >
                {options.map((opt) => {
                  const on = opt === value;
                  return (
                    <li key={opt} role="option" aria-selected={on}>
                      <button
                        type="button"
                        className={`flex w-full cursor-pointer px-3 py-2.5 text-left text-[14px] font-semibold ${
                          opt === LETTER_TO_ELSE
                            ? "text-accent-strong"
                            : on
                              ? "bg-[rgb(15_27_45_/_0.06)] text-foreground"
                              : "text-foreground"
                        }`}
                        onClick={() => {
                          onChange(opt);
                          setOpen(false);
                        }}
                      >
                        {opt}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>,
            document.body,
          )
        : null}
    </div>
  );
}

function RadioChoice({
  selected,
  title,
  body,
  onSelect,
}: {
  selected: boolean;
  title: string;
  body: string;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={`flex w-full cursor-pointer items-start gap-3 rounded-2xl border px-4 py-4 text-left ${
        selected
          ? "border-accent bg-accent-soft"
          : "border-border bg-card"
      }`}
    >
      <span
        className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border-2 ${
          selected ? "border-[#C8A46A]" : "border-border"
        }`}
        aria-hidden
      >
        {selected ? (
          <span className="size-2.5 rounded-full bg-[#C8A46A]" />
        ) : null}
      </span>
      <span className="min-w-0">
        <span className="block text-[15px] font-semibold text-foreground">
          {title}
        </span>
        <span className="mt-0.5 block text-[13px] leading-snug text-muted">
          {body}
        </span>
      </span>
    </button>
  );
}

function htmlIsEmpty(html: string): boolean {
  return letterPreviewPlain(html).length === 0;
}

export function HealUnsentLetterView({
  item,
  store,
  onStore,
  onClose,
  editEntryId,
}: {
  item: HealItem;
  store: HealStoreV1;
  onStore: (next: HealStoreV1) => void;
  onClose: () => void;
  /** Re-open an existing letter in the editor. */
  editEntryId?: string | null;
}) {
  const practiceId: HealGuidedPracticeId = "unsent_letter";
  const editing = editEntryId
    ? store.entries.find((e) => e.id === editEntryId && e.kind === "letter")
    : null;
  const draft = practiceDraftFor(store, item.id, practiceId);
  const [step, setStep] = useState<"write" | "keep">(
    editing ? "write" : "write",
  );
  const [html, setHtml] = useState(() => {
    if (editing?.text) {
      return editing.text.includes("<")
        ? editing.text
        : plainTextToTipTapHtml(editing.text) || `<p>${editing.text}</p>`;
    }
    if (draft?.letterText) {
      return draft.letterText.includes("<")
        ? draft.letterText
        : plainTextToTipTapHtml(draft.letterText) ||
            `<p>${draft.letterText}</p>`;
    }
    return "<p></p>";
  });
  const toOptions = letterToOptions(item);
  const [to, setTo] = useState(
    editing?.letterTo?.trim() || LETTER_TO_YOURSELF,
  );
  const [customName, setCustomName] = useState(
    editing?.letterTo && !toOptions.includes(editing.letterTo)
      ? editing.letterTo
      : "",
  );
  const [keep, setKeep] = useState(true);
  const before = latestCheckin(store, item.id)?.score ?? null;
  const [afterScore, setAfterScore] = useState<number | null>(before);
  const lastChangeAt = latestCheckin(store, item.id)?.createdAt ?? null;
  const setDate = moodSetDateLabel(lastChangeAt);
  const stillRight = moodNeedsStillRight(store, item.id);
  const entryKey = editing?.id ?? `draft-${item.id}`;

  useEffect(() => {
    if (editing) return;
    onStore(
      upsertHealPracticeDraft(loadHealStore(), {
        itemId: item.id,
        practiceId,
        stepIndex: step === "write" ? 0 : 1,
        messages: [],
        letterText: html,
        answers: [],
      }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, html]);

  const resolvedTo =
    to === LETTER_TO_ELSE
      ? customName.trim() || LETTER_TO_ELSE
      : to;

  function finish() {
    let next = loadHealStore();
    if (afterScore != null && (before == null || afterScore !== before)) {
      next = addHealCheckin(next, item.id, afterScore, null);
    }
    const plain = letterPreviewPlain(html);
    if (editing) {
      if (!keep) {
        next = deleteHealEntry(next, editing.id);
      } else if (plain) {
        next = patchHealEntry(next, editing.id, {
          text: html,
          letterTo: resolvedTo,
        });
      }
    } else if (keep && plain) {
      next = addHealEntry(next, {
        itemId: item.id,
        kind: "letter",
        promptKey: "unsent_letter",
        text: html,
        letterTo: resolvedTo,
      }).store;
      next = addHealPracticeRun(next, {
        itemId: item.id,
        practiceId,
        resultText: plain,
        resultLabel: practiceResultLabel(practiceId),
        checkinBefore: before,
        checkinAfter:
          afterScore != null && afterScore !== before ? afterScore : before,
        messages: [],
      }).store;
    }
    next = clearHealPracticeDraft(next, item.id, practiceId);
    onStore(next);
    onClose();
  }

  /* Was: Who is it to? chips, Private never sent label, stacked prompt chips,
   * read-back step, HealExerciseStepStrip, in-page stepper + nested editor card. */

  const toSelect = (
    <div className="flex items-center gap-2">
      <span className="shrink-0 text-[14px] font-semibold text-muted">To</span>
      <LetterToSelect
        value={
          toOptions.includes(to) || to === LETTER_TO_ELSE ? to : LETTER_TO_ELSE
        }
        customName={customName}
        options={toOptions}
        onChange={(next) => {
          if (next === LETTER_TO_ELSE) {
            setTo(LETTER_TO_ELSE);
            return;
          }
          setTo(next);
          setCustomName("");
        }}
        onCustomName={(name) => {
          setCustomName(name);
          setTo(LETTER_TO_ELSE);
        }}
      />
    </div>
  );

  return (
    <div
      className={
        step === "write"
          ? "mx-auto flex min-h-0 w-full max-w-lg flex-1 flex-col px-4 pb-28 pt-1 sm:px-6"
          : `${HEAL_PAGE} pb-28`
      }
    >
      {/* Was: Create stepper under header (consciously-heal-unsent-letter).
          Dropped — two screens only, Next then Done (consciously-heal-exercise-rows).
      <MobileHeaderSubPillPortal>
        <MobileHeaderSubPillShell
          aria-label="Steps"
          className="!px-2 !pt-1.5 !pb-1"
        >
          <CreateOneFlowStepper
            step={step}
            steps={[...UNSET_STEPS]}
            onStepClick={(id) => {
              if (id === "write" || id === "keep") setStep(id);
            }}
          />
        </MobileHeaderSubPillShell>
      </MobileHeaderSubPillPortal>
      */}

      {step === "write" ? (
        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
          {/*
            Journal floating writing bar above Create Back/Next
            (formatting closest to the editor; nav docked under it).
          */}
          <JournalRichEditor
            entryId={entryKey}
            initialHtml={html}
            initialTitle=""
            entryDate={new Date().toISOString().slice(0, 10)}
            createdAt={editing?.createdAt ?? new Date().toISOString()}
            updatedAt={new Date().toISOString()}
            transcribeApiBase={getMedimadeApiBase()}
            placeholder="Private, never sent. Write whatever you want."
            onHtmlChange={setHtml}
            onTitleChange={() => {}}
            hideCreatedDate
            bodyOnly
            mobileCardLayout
            promptsButtonLabel="If you're stuck"
            fixedPrompts={LETTER_STUCK_PROMPTS}
            headerBefore={toSelect}
            writingBarBelow={
              <div className="h-full rounded-full border border-border bg-card shadow-[0_10px_28px_-12px_rgb(0_0_0_/_0.35)]">
                <CreateBackNextControls
                  onBack={onClose}
                  onNext={() => setStep("keep")}
                  nextLabel="Next"
                  nextDisabled={htmlIsEmpty(html)}
                  className="flex h-full w-full items-center gap-1 px-1"
                />
              </div>
            }
          />
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <p className="text-[15px] font-semibold text-foreground">
            What do you want to do with it?
          </p>
          <div
            role="radiogroup"
            aria-label="Keep or delete"
            className="flex flex-col gap-2.5"
          >
            <RadioChoice
              selected={keep}
              title="Keep it"
              body="Saved on this item under Exercises. Only you can open it."
              onSelect={() => setKeep(true)}
            />
            <RadioChoice
              selected={!keep}
              title="Delete it"
              body="Gone for good. Nothing is kept."
              onSelect={() => setKeep(false)}
            />
          </div>
          <section
            className="relative overflow-hidden rounded-[18px] p-5 text-[#F3EDE2] shadow-[0_8px_30px_rgb(15_27_45_/_0.16)]"
            style={{
              backgroundColor: healItemHeroBase(item.colorId),
              backgroundImage: healItemHeroGradient(item.colorId),
            }}
          >
            {/* Was: navy-paisley-plate + healItemPaisleyUrl
                (consciously-heal-item-hero-flat → flat colour gradient). */}
            <div className="relative">
              <HealMoodHoldSlider
                score={afterScore}
                setDateLabel={setDate}
                lastSetAt={lastChangeAt}
                showStillRight={stillRight}
                onCommit={setAfterScore}
                onConfirmStillRight={() =>
                  onStore(confirmHealMood(loadHealStore(), item.id))
                }
                healType={item.type}
                sensitive={item.sensitive}
                dark
              />
              <p className="mt-3 text-[12px] text-[rgb(243_237_226_/_0.55)]">
                Optional. Move it only if something&apos;s shifted.
              </p>
            </div>
          </section>
        </div>
      )}

      {step === "keep" ? (
        <CreateBackNextBar
          onBack={() => setStep("write")}
          onNext={() => finish()}
          nextLabel="Done"
        />
      ) : null}
    </div>
  );
}

export function HealLettersListPage({
  store,
  item,
  onStore,
  onWriteNew,
  onOpenLetter,
}: {
  store: HealStoreV1;
  item: HealItem;
  onStore: (next: HealStoreV1) => void;
  onWriteNew: () => void;
  onOpenLetter: (entryId: string) => void;
}) {
  void onStore;
  const letters = entriesForItem(store, item.id)
    .filter(
      (e) => e.kind === "letter" && e.promptKey !== "hard_day_letter",
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return (
    <div className="mx-auto flex w-full max-w-lg flex-col gap-4">
      <button type="button" className={`${HEAL_PRIMARY} h-12 w-full`} onClick={onWriteNew}>
        Write a new letter
      </button>
      <section className="rounded-2xl border border-border bg-card px-4 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
        <h2 className={`${HEAL_EYEBROW} px-1 pt-4`}>Your letters</h2>
        {letters.length ? (
          <ul>
            {letters.map((letter) => (
              <li key={letter.id}>
                <button
                  type="button"
                  onClick={() => onOpenLetter(letter.id)}
                  className="flex w-full cursor-pointer items-center gap-3 border-b border-border/70 py-3.5 text-left last:border-b-0"
                >
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-baseline gap-x-2">
                      <span className="text-[15px] font-semibold text-foreground">
                        To {formatLetterToLabel(letter.letterTo)}
                      </span>
                      <span className="text-[12px] text-muted">
                        {formatHealDate(letter.createdAt)}
                      </span>
                    </span>
                    <span className="mt-0.5 line-clamp-1 block text-[13px] text-muted">
                      {letterPreviewPlain(letter.text) || "—"}
                    </span>
                  </span>
                  <SelectChevron direction="right" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="py-4 text-[14px] text-muted">No letters kept yet.</p>
        )}
      </section>
      <p className="text-[13px] text-muted">
        Only you can open these. Open one to read, edit or delete it.
      </p>
    </div>
  );
}

export function HealLetterReadPage({
  letter,
  onEdit,
  onDelete,
}: {
  letter: HealEntry;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="mx-auto flex w-full max-w-lg flex-col gap-4">
      <p className="text-[13px] text-muted">
        To {formatLetterToLabel(letter.letterTo)} ·{" "}
        {formatHealDate(letter.createdAt)}
      </p>
      <div
        className="rounded-2xl border border-border bg-card px-5 py-5 text-[15px] leading-relaxed text-foreground shadow-[0_2px_10px_rgb(15_27_45_/_0.04)] [&_p]:my-2"
        dangerouslySetInnerHTML={{
          __html: letter.text.includes("<")
            ? letter.text
            : `<p>${letter.text.replace(/\n/g, "<br/>")}</p>`,
        }}
      />
      <div className="flex flex-wrap gap-2">
        <button type="button" className={HEAL_PRIMARY} onClick={onEdit}>
          Edit
        </button>
        <button type="button" className={HEAL_OUTLINE} onClick={onDelete}>
          Delete
        </button>
      </div>
    </div>
  );
}

export function unsentLetterStatusLine(
  store: HealStoreV1,
  itemId: string,
): string {
  const letters = entriesForItem(store, itemId).filter(
    (e) => e.kind === "letter" && e.promptKey !== "hard_day_letter",
  );
  if (!letters.length) return "Private, never sent";
  const latest = [...letters].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  )[0]!;
  const n = letters.length;
  const date = formatHealDate(latest.createdAt) || "";
  return `${n} letter${n === 1 ? "" : "s"} · last ${date}`;
}

const LET_IT_GO_PROMPTS = [
  "Take a breath. Notice the feeling about this, wherever you feel it.\n\nCould you let yourself notice it, just for a moment?",
  "Could you let that feeling be here, just as it is, for a moment?",
  "Could you let it go, even a little?",
  "How does it feel now, having done that?",
];

export function HealLetItGoView({
  item,
  store,
  onStore,
  onClose,
}: {
  item: HealItem;
  store: HealStoreV1;
  onStore: (next: HealStoreV1) => void;
  onClose: () => void;
}) {
  const practiceId: HealGuidedPracticeId = "let_it_go";
  const steps = practiceSteps(practiceId, { sensitive: item.sensitive });
  const draft = practiceDraftFor(store, item.id, practiceId);
  const [stepIndex, setStepIndex] = useState(draft?.stepIndex ?? 0);
  const [answers, setAnswers] = useState<string[]>(draft?.answers ?? []);
  const [done, setDone] = useState(false);
  const before = latestCheckin(store, item.id)?.score ?? null;
  const [afterScore, setAfterScore] = useState<number | null>(before);
  const def = HEAL_GUIDED_PRACTICES.find((p) => p.id === practiceId);

  useEffect(() => {
    if (done) return;
    onStore(
      upsertHealPracticeDraft(loadHealStore(), {
        itemId: item.id,
        practiceId,
        stepIndex,
        messages: [],
        letterText: null,
        answers,
      }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepIndex, answers, done]);

  function pick(answer: string) {
    const nextAnswers = [...answers];
    nextAnswers[stepIndex] = answer;
    setAnswers(nextAnswers);
    if (stepIndex >= steps.length - 1) {
      setDone(true);
      return;
    }
    setStepIndex(stepIndex + 1);
  }

  function finish() {
    let next = loadHealStore();
    if (afterScore != null && (before == null || afterScore !== before)) {
      next = addHealCheckin(next, item.id, afterScore, null);
    }
    next = addHealPracticeRun(next, {
      itemId: item.id,
      practiceId,
      resultText:
        answers.filter(Boolean).join(" · ") || def?.name || "Let it go",
      resultLabel: practiceResultLabel(practiceId),
      checkinBefore: before,
      checkinAfter:
        afterScore != null && afterScore !== before ? afterScore : before,
      messages: answers.map((a, i) => ({
        role: "user" as const,
        text: `${steps[i]}: ${a}`,
      })),
    }).store;
    next = clearHealPracticeDraft(next, item.id, practiceId);
    onStore(next);
    onClose();
  }

  if (done) {
    return (
      <div className={HEAL_PAGE}>
        <h2 className="font-display text-[24px] leading-tight">
          How does it feel now?
        </h2>
        <div className="mt-4">
          <HealMoodHoldSlider
            score={afterScore}
            onCommit={setAfterScore}
            healType={item.type}
            sensitive={item.sensitive}
            dark
            question="Move if it shifted — optional"
          />
        </div>
        <button type="button" className={`${HEAL_PRIMARY} mt-6`} onClick={finish}>
          Back to {item.title}
        </button>
      </div>
    );
  }

  const prompt = LET_IT_GO_PROMPTS[stepIndex] ?? LET_IT_GO_PROMPTS[0]!;
  const [lead, question] = prompt.split("\n\n");

  return (
    <div className={HEAL_PAGE}>
      <HealExerciseStepStrip steps={steps} stepIndex={stepIndex} />
      {lead && question ? (
        <p className="text-[15px] leading-snug text-muted">{lead}</p>
      ) : null}
      <p className="mt-4 font-display text-[26px] leading-snug text-foreground">
        {question || lead}
      </p>
      <div className="mt-8 flex flex-col gap-3">
        {(["No", "Maybe", "Yes"] as const).map((label) => (
          <button
            key={label}
            type="button"
            className={`${HEAL_PRIMARY} w-full py-3.5 text-[16px]`}
            onClick={() => pick(label)}
          >
            {label}
          </button>
        ))}
      </div>
      <p className="mt-4 text-center text-[13px] text-muted">
        Any answer is fine. There&apos;s no wrong one.
      </p>
    </div>
  );
}
