/**
 * Heal item page hero + sheets — feelings-first check-in
 * (consciously-heal-item-page-v2 / v5).
 */

import { ChevronDown, ChevronRight } from "lucide-react";
import { useState, type ReactNode } from "react";
import { HEAL_OUTLINE, HEAL_PRIMARY } from "@/components/heal/heal-bits";
import { HealHeroDetailsPill } from "@/components/heal/heal-let-it-rest";
// Was: HealThoughtCard for HealWhatYouSaidPage.
import { HealMoodHoldSlider } from "@/components/heal/heal-feel-slider";
import { BottomSheet } from "@/components/plan/raise-ceiling-panel";
import {
  itemEyebrow,
  practiceRunsForItem,
  suggestedNextPractice,
  HEAL_GUIDED_PRACTICES,
  type HealGuidedPracticeId,
} from "@/lib/heal-deeper";
import {
  actionsForItem,
  checkinsForItem,
  fillItIdeaTried,
  healActionDisplayText,
  latestCheckin,
  moodNeedsStillRight,
  moodSetDateLabel,
  qualityFeelingState,
  qualityLabel,
  // Was: resolveThoughtField for What you said row.
  type HealAction,
  type HealFillItIdea,
  type HealItem,
  type HealQuality,
  type HealStoreV1,
  type QualityFeelingState,
} from "@/lib/heal-store";
import { HEAL_SETUP_GOLD } from "@/lib/heal-setup-kinds";
import { currentNextStep } from "@/lib/heal-next-steps";

const STATE_LABEL: Record<QualityFeelingState, string> = {
  not_yet: "Not yet",
  coming_back: "Coming back",
  back: "Back",
};

const STATE_DOT: Record<QualityFeelingState, string> = {
  not_yet: "bg-muted",
  coming_back: "bg-[#C8A46A]",
  back: "bg-success",
};

const STATE_TEXT: Record<QualityFeelingState, string> = {
  not_yet: "text-[rgb(243_237_226_/_0.55)]",
  coming_back: "text-[#C8A46A]",
  back: "text-[rgb(243_237_226_/_0.9)]",
};

export function qualityStates(
  store: HealStoreV1,
  item: HealItem,
): Array<{ quality: HealQuality; state: QualityFeelingState }> {
  return item.qualities.map((q) => ({
    quality: q,
    state: qualityFeelingState(store, item.id, q.id, 5),
  }));
}

/** Qualitative only — never a count (heal-overview-v5). */
export function feelingsStatusLine(
  rows: Array<{ state: QualityFeelingState }>,
): string {
  if (!rows.length) return "";
  const anyChecked = rows.some((r) => r.state !== "not_yet");
  if (!anyChecked) return "The feelings to find again";
  return "Some of it is coming back";
}

export function qualityOverviewLine(
  store: HealStoreV1,
  item: HealItem,
): string {
  const rows = qualityStates(store, item);
  if (!rows.length) return checkinTrendLine(store, item.id);
  const coming = rows.find((r) => r.state === "coming_back");
  if (coming) {
    return `${qualityLabel(item, coming.quality)} is coming back`;
  }
  const back = rows.find((r) => r.state === "back");
  if (back) {
    if (rows.every((r) => r.state === "back")) {
      return "It's coming back";
    }
    return `${qualityLabel(item, back.quality)} is back`;
  }
  return "Not back yet";
}

export function checkinTrendLine(store: HealStoreV1, itemId: string): string {
  const rows = checkinsForItem(store, itemId).slice(-5);
  if (!rows.length) return "Not checked in yet";
  const avg = rows.reduce((sum, r) => sum + r.score, 0) / rows.length;
  if (avg >= 8) return "Mostly good days lately";
  if (avg >= 6) return "Mixed days lately";
  if (avg >= 4) return "Harder days lately";
  return "Heavy days lately";
}

export function checkedInToday(store: HealStoreV1, itemId: string): boolean {
  const rows = checkinsForItem(store, itemId);
  const last = rows[rows.length - 1];
  if (!last) return false;
  const d = new Date(last.createdAt);
  const now = new Date();
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
}

export function overviewNextLine(
  store: HealStoreV1,
  item: HealItem,
): string | null {
  const pick = pickOneNext(store, item);
  if (!pick) return null;
  if (pick.kind === "fill") {
    const text =
      item.useOwnWords && pick.idea.textOwn?.trim()
        ? pick.idea.textOwn
        : pick.idea.text;
    const short = text.length > 48 ? `${text.slice(0, 46).trim()}…` : text;
    return `try “${short.replace(/\.$/, "")}”`;
  }
  if (pick.kind === "missing") {
    return `find a bit of ${qualityLabel(item, pick.quality).toLowerCase()}`;
  }
  if (pick.kind === "step") {
    const text = healActionDisplayText(pick.step, item.useOwnWords);
    const short = text.length > 48 ? `${text.slice(0, 46).trim()}…` : text;
    return short;
  }
  const def = HEAL_GUIDED_PRACTICES.find((p) => p.id === pick.practiceId);
  return def ? `${def.name}` : "a practice";
}

const STATE_DESC: Record<QualityFeelingState, string> = {
  not_yet: "Still missing",
  coming_back: "Some of it, sometimes",
  back: "It has a real place again",
};

export function HealItemHeroCard({
  store,
  item,
  score,
  onCheckIn,
  onConfirmMood,
  onEditFeelingState,
  onOpenDetails,
}: {
  store: HealStoreV1;
  item: HealItem;
  score: number | null;
  onCheckIn: (score: number) => void;
  onConfirmMood: () => void;
  onEditFeelingState: (quality: HealQuality) => void;
  onOpenDetails: () => void;
}) {
  const rows = qualityStates(store, item);
  const lastChangeAt = latestCheckin(store, item.id)?.createdAt ?? null;
  const setDate = moodSetDateLabel(lastChangeAt);
  const stillRight = moodNeedsStillRight(store, item.id);

  return (
    <section
      className="relative overflow-hidden rounded-[18px] p-5 text-[#F3EDE2] shadow-[0_8px_30px_rgb(15_27_45_/_0.16)]"
      style={{ backgroundColor: "#1E232E" }}
    >
      <div className="navy-paisley-plate" aria-hidden />
      <div className="relative">
        <div className="flex items-center justify-between gap-2">
          <p
            className="min-w-0 flex-1 text-[11px] font-semibold uppercase tracking-[1.6px]"
            style={{ color: HEAL_SETUP_GOLD }}
          >
            {itemEyebrow(item)}
          </p>
          {/* Was: plain "Details" text link (consciously-heal-let-it-rest → pill). */}
          <HealHeroDetailsPill onClick={onOpenDetails} />
        </div>
        <h1 className="mt-1.5 font-display text-[26px] leading-[1.1] lg:text-[32px]">
          {item.title}
        </h1>

        {rows.length ? (
          <div className="mt-5">
            <p className="text-[13px] text-[rgb(243_237_226_/_0.7)]">
              The feelings to find again
            </p>
            <ul className="mt-3 space-y-2.5">
              {rows.map(({ quality, state }) => (
                <li
                  key={quality.id}
                  className="flex items-center gap-2.5 text-[15px] leading-snug"
                >
                  <span
                    className={`size-2 shrink-0 rounded-full ${STATE_DOT[state]}`}
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1 break-words">
                    {qualityLabel(item, quality)}
                  </span>
                  <button
                    type="button"
                    onClick={() => onEditFeelingState(quality)}
                    className={`inline-flex shrink-0 cursor-pointer items-center gap-0.5 rounded-full border border-[rgb(243_237_226_/_0.22)] bg-[rgb(243_237_226_/_0.08)] py-1 pl-2.5 pr-1.5 text-[13px] font-medium ${STATE_TEXT[state]}`}
                  >
                    {STATE_LABEL[state]}
                    <ChevronDown
                      className="size-3.5 opacity-80"
                      strokeWidth={2}
                      aria-hidden
                    />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {/* Was: 1–5 check-in circles (heal-mood-slider → held slider). */}

        <div className="mt-5 border-t border-[rgb(243_237_226_/_0.15)] pt-4">
          <HealMoodHoldSlider
            score={score}
            setDateLabel={setDate}
            showStillRight={stillRight}
            onCommit={onCheckIn}
            onConfirmStillRight={onConfirmMood}
            healType={item.type}
            dark
          />
        </div>
      </div>
    </section>
  );
}

export function HealFeelingStateSheet({
  open,
  qualityName,
  value,
  onChange,
  onClose,
  onSave,
}: {
  open: boolean;
  qualityName: string;
  value: QualityFeelingState;
  onChange: (next: QualityFeelingState) => void;
  onClose: () => void;
  onSave: () => void;
}) {
  const options: QualityFeelingState[] = ["not_yet", "coming_back", "back"];
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={qualityName}
      top={140}
      footer={
        <button type="button" className={HEAL_PRIMARY} onClick={onSave}>
          Save
        </button>
      }
    >
      <div className="flex flex-col gap-3 px-1 pb-2">
        <p className="text-[15px] leading-snug text-foreground">
          How much is this feeling back in your life?
        </p>
        <ul className="space-y-2">
          {options.map((opt) => {
            const on = value === opt;
            return (
              <li key={opt}>
                <button
                  type="button"
                  onClick={() => onChange(opt)}
                  className={`flex w-full cursor-pointer items-start gap-3 rounded-xl border px-3 py-3 text-left ${
                    on
                      ? "border-[#C8A46A] bg-[rgb(200_164_106_/_0.12)]"
                      : "border-border bg-card"
                  }`}
                >
                  <span
                    className={`mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border ${
                      on ? "border-[#C8A46A]" : "border-border"
                    }`}
                    aria-hidden
                  >
                    {on ? (
                      <span className="size-2 rounded-full bg-[#C8A46A]" />
                    ) : null}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[15px] font-semibold text-foreground">
                      {STATE_LABEL[opt]}
                    </span>
                    <span className="mt-0.5 block text-[13px] text-muted">
                      {STATE_DESC[opt]}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </BottomSheet>
  );
}

export function HealFindingsCard({
  item,
  onAdd,
  onTried,
  onHowsItBeen,
}: {
  item: HealItem;
  onAdd: () => void;
  onTried: (idea: HealFillItIdea) => void;
  onHowsItBeen: (idea: HealFillItIdea) => void;
}) {
  const show =
    item.fillItIdeas.length > 0 ||
    item.type === "regret" ||
    item.type === "grief";
  if (!show) return null;

  return (
    <section className="rounded-2xl border border-border bg-card p-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
      <div className="flex items-center justify-between gap-2">
        <h2 className="min-w-0 truncate text-xs font-semibold uppercase tracking-[1.6px] text-accent-strong">
          Good feelings found again in
        </h2>
        <button
          type="button"
          className="shrink-0 cursor-pointer text-[13px] font-semibold text-accent-strong"
          onClick={onAdd}
        >
          + Add
        </button>
      </div>
      {item.fillItIdeas.length ? (
        <ul className="mt-3 space-y-4">
          {item.fillItIdeas.map((idea) => {
            const full =
              item.useOwnWords && idea.textOwn?.trim()
                ? idea.textOwn
                : idea.text;
            const summary = idea.summary?.trim() || full;
            const already = idea.kind !== "to_try";
            return (
              <li key={idea.id}>
                <p className="whitespace-pre-wrap break-words text-[15px] leading-snug text-foreground">
                  {summary}
                </p>
                <button
                  type="button"
                  className={`${HEAL_OUTLINE} mt-2`}
                  onClick={() =>
                    already ? onHowsItBeen(idea) : onTried(idea)
                  }
                >
                  {already ? "Check in" : "I tried this"}
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-muted">
          Nothing here yet. When something gives even a bit of that feeling, add
          it.
        </p>
      )}
    </section>
  );
}

type OneNextKind =
  | { kind: "fill"; idea: HealFillItIdea }
  | { kind: "missing"; quality: HealQuality }
  | { kind: "step"; step: HealAction }
  | { kind: "practice"; practiceId: HealGuidedPracticeId };

export function pickOneNext(
  store: HealStoreV1,
  item: HealItem,
): OneNextKind | null {
  const untried = item.fillItIdeas.find(
    (idea) => !fillItIdeaTried(store, item.id, idea.id),
  );
  if (untried) return { kind: "fill", idea: untried };

  const rows = qualityStates(store, item);
  const anyComing = rows.some(
    (r) => r.state === "coming_back" || r.state === "back",
  );
  const missing = rows.find((r) => r.state === "not_yet");
  if (missing && anyComing) {
    return { kind: "missing", quality: missing.quality };
  }

  const steps = actionsForItem(store, item.id);
  const current = currentNextStep(steps);
  if (current) return { kind: "step", step: current };

  const practiceId = suggestedNextPractice(item, store.practiceRuns ?? []);
  if (practiceId) return { kind: "practice", practiceId };
  return null;
}

export function HealOneThingNextCard({
  store,
  item,
  onTried,
  onThinkThrough,
  onDidStep,
  onOpenPractice,
  onSomethingElse,
}: {
  store: HealStoreV1;
  item: HealItem;
  onTried: (idea: HealFillItIdea) => void;
  onThinkThrough: (quality: HealQuality) => void;
  onDidStep: (step: HealAction) => void;
  onOpenPractice: (id: HealGuidedPracticeId | "write15") => void;
  onSomethingElse: () => void;
}) {
  const pick = pickOneNext(store, item);
  if (!pick) return null;

  let eyebrow = "";
  let body: ReactNode = null;
  let primaryLabel = "";
  let onPrimary: (() => void) | null = null;

  if (pick.kind === "fill") {
    eyebrow = "A good place to start";
    const text =
      item.useOwnWords && pick.idea.textOwn?.trim()
        ? pick.idea.textOwn
        : pick.idea.text;
    body = (
      <p className="mt-2 whitespace-pre-wrap break-words text-[16px] leading-snug text-foreground">
        &ldquo;{text}&rdquo;
      </p>
    );
    primaryLabel = "I tried this";
    onPrimary = () => onTried(pick.idea);
  } else if (pick.kind === "missing") {
    eyebrow = `Still missing: ${qualityLabel(item, pick.quality)}`;
    body = (
      <p className="mt-2 text-[16px] leading-snug text-foreground">
        Has anything given you even a bit of that lately?
      </p>
    );
    primaryLabel = "Think it through";
    onPrimary = () => onThinkThrough(pick.quality);
  } else if (pick.kind === "step") {
    eyebrow = "Next step out there";
    body = (
      <p className="mt-2 whitespace-pre-wrap break-words text-[16px] leading-snug text-foreground">
        {healActionDisplayText(pick.step, item.useOwnWords)}
      </p>
    );
    primaryLabel = "I did it";
    onPrimary = () => onDidStep(pick.step);
  } else {
    const def = HEAL_GUIDED_PRACTICES.find((p) => p.id === pick.practiceId);
    eyebrow = "A practice";
    body = (
      <p className="mt-2 text-[16px] leading-snug text-foreground">
        {def?.name ?? "Practice"} suggested
      </p>
    );
    primaryLabel = "Start";
    onPrimary = () => onOpenPractice(pick.practiceId);
  }

  return (
    <section className="rounded-2xl border border-border bg-[rgb(243_237_226_/_0.55)] p-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
      <p
        className="text-[11px] font-semibold uppercase tracking-[1.6px]"
        style={{ color: HEAL_SETUP_GOLD }}
      >
        {eyebrow}
      </p>
      {body}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        {onPrimary ? (
          <button type="button" className={HEAL_PRIMARY} onClick={onPrimary}>
            {primaryLabel}
          </button>
        ) : null}
        <button
          type="button"
          className="cursor-pointer text-[13px] font-semibold"
          style={{ color: HEAL_SETUP_GOLD }}
          onClick={onSomethingElse}
        >
          Something else
        </button>
      </div>
    </section>
  );
}

export function HealItemNavRows({
  store,
  item,
  onOpenWays,
  onOpenSteps,
  onOpenPractices,
  onOpenSaid: _onOpenSaid,
}: {
  store: HealStoreV1;
  item: HealItem;
  onOpenWays: () => void;
  onOpenSteps: () => void;
  onOpenPractices: () => void;
  /** @deprecated What you said row removed — Details is in the hero. */
  onOpenSaid?: () => void;
}) {
  void _onOpenSaid;
  const steps = actionsForItem(store, item.id);
  const doneSteps = steps.filter((s) => s.done).length;
  const runs = practiceRunsForItem(store, item.id);
  const suggested = suggestedNextPractice(item, store.practiceRuns ?? []);
  const suggestedName = suggested
    ? HEAL_GUIDED_PRACTICES.find((p) => p.id === suggested)?.name
    : null;

  const waysMeta =
    item.fillItIdeas.length === 0
      ? "None yet"
      : String(item.fillItIdeas.length);
  const stepsMeta =
    steps.length === 0
      ? "None yet"
      : `${doneSteps} of ${steps.length} done`;
  const practicesMeta =
    runs.length > 0
      ? `${runs.length} done`
      : suggestedName
        ? `${suggestedName} suggested`
        : "None yet";

  /* Was: thought = resolveThoughtField(...) for What you said row. */

  const Row = ({
    label,
    meta,
    onClick,
    quote,
  }: {
    label: string;
    meta?: string;
    onClick: () => void;
    quote?: string;
  }) => (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full cursor-pointer items-center gap-3 border-b border-border/70 px-1 py-3.5 text-left last:border-b-0"
    >
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-semibold text-foreground">{label}</p>
        {quote ? (
          <p className="mt-0.5 line-clamp-2 whitespace-pre-wrap break-words text-[14px] leading-snug text-muted">
            &ldquo;{quote}&rdquo;
          </p>
        ) : meta ? (
          <p className="mt-0.5 text-[13px] text-muted">{meta}</p>
        ) : null}
      </div>
      <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />
    </button>
  );

  return (
    <div className="flex flex-col gap-4">
      <section className="rounded-2xl border border-border bg-card px-4 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
        <Row
          label="Where you're finding these feelings again"
          meta={waysMeta}
          onClick={onOpenWays}
        />
        <Row label="Next steps" meta={stepsMeta} onClick={onOpenSteps} />
        <Row label="Practices" meta={practicesMeta} onClick={onOpenPractices} />
      </section>
      {/* Was: What you said row → Details (consciously-heal-details-slider).
      {thought.trim() ? (
        <section className="rounded-2xl border border-border bg-card px-4 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
          <Row
            label="What you said"
            quote={thought}
            onClick={onOpenSaid}
          />
        </section>
      ) : (
        <section className="rounded-2xl border border-border bg-card px-4 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
          <Row label="What you said" meta="Add the thought behind it" onClick={onOpenSaid} />
        </section>
      )}
      */}
    </div>
  );
}

/* Was: HealWhatYouSaidPage (← Back + eyebrow + Update this item).
 * Replaced by HealItemDetailsPage (consciously-heal-details-slider).
export function HealWhatYouSaidPage({
  item,
  onBack,
  onUpdate,
  onSave,
  onToggleOwnWords,
}: {
  item: HealItem;
  onBack: () => void;
  onUpdate: () => void;
  onSave: Parameters<typeof HealThoughtCard>[0]["onSave"];
  onToggleOwnWords: (next: boolean) => void;
}) {
  return (
    <div className="mx-auto w-full max-w-lg">
      <button
        type="button"
        className="cursor-pointer text-[13px] font-semibold"
        style={{ color: HEAL_SETUP_GOLD }}
        onClick={onBack}
      >
        ← Back
      </button>
      <p
        className="mt-4 text-[11px] font-semibold uppercase tracking-[1.6px]"
        style={{ color: HEAL_SETUP_GOLD }}
      >
        What you said
      </p>
      <div className="mt-3">
        <HealThoughtCard
          item={item}
          onFind={onUpdate}
          onSave={onSave}
          onToggleOwnWords={onToggleOwnWords}
        />
      </div>
      <button
        type="button"
        className={`${HEAL_PRIMARY} mt-4 w-full`}
        onClick={onUpdate}
      >
        Update this item
      </button>
    </div>
  );
}
*/

export function HealSomethingElseSheet({
  open,
  onClose,
  onWays,
  onSteps,
  onPractice,
  onDetails,
}: {
  open: boolean;
  onClose: () => void;
  onWays: () => void;
  onSteps: () => void;
  onPractice: () => void;
  onDetails: () => void;
}) {
  return (
    <BottomSheet open={open} onClose={onClose} title="Something else" top={160}>
      <div className="flex flex-col gap-2 px-1 pb-4">
        {(
          [
            ["Where you're finding these feelings again", onWays],
            ["Next steps", onSteps],
            ["Practices", onPractice],
            /* Was: ["What you said", onSaid] */
            ["Details", onDetails],
          ] as const
        ).map(([label, fn]) => (
          <button
            key={label}
            type="button"
            className={HEAL_OUTLINE}
            onClick={() => {
              onClose();
              fn();
            }}
          >
            {label}
          </button>
        ))}
      </div>
    </BottomSheet>
  );
}

export function HealFillItReflectSheet({
  open,
  qualityLabelText,
  value,
  onChange,
  onClose,
  onSave,
  kind = "already",
  onKindChange,
}: {
  open: boolean;
  qualityLabelText: string;
  value: string;
  onChange: (v: string) => void;
  onClose: () => void;
  onSave: () => void;
  kind?: "already" | "to_try";
  onKindChange?: (k: "already" | "to_try") => void;
}) {
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Where you're finding these feelings"
      top={120}
      footer={
        <button
          type="button"
          className={HEAL_PRIMARY}
          disabled={!value.trim()}
          onClick={onSave}
        >
          Save
        </button>
      }
    >
      <div className="flex flex-col gap-3 px-1 pb-2">
        <p className="text-[15px] leading-snug text-foreground">
          {qualityLabelText
            ? `${qualityLabelText} hasn't come back yet. Has anything given you even a bit of that lately?`
            : "Has anything given you even a bit of that feeling lately?"}
        </p>
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          rows={4}
          className="w-full resize-none whitespace-pre-wrap break-words rounded-xl border border-border bg-background px-3 py-2 text-[15px] leading-snug outline-none focus:border-heal-accent"
          placeholder="In your own words…"
        />
        {onKindChange ? (
          <div className="flex gap-2">
            <button
              type="button"
              className={kind === "already" ? HEAL_PRIMARY : HEAL_OUTLINE}
              onClick={() => onKindChange("already")}
            >
              Already in your life
            </button>
            <button
              type="button"
              className={kind === "to_try" ? HEAL_PRIMARY : HEAL_OUTLINE}
              onClick={() => onKindChange("to_try")}
            >
              To try
            </button>
          </div>
        ) : null}
      </div>
    </BottomSheet>
  );
}
