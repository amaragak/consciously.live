/**
 * Story › Prepare — the "Before you narrate" sheet in two steps
 * (consciously-story-by-topic §6). Step 1: voice + "Make it audacious".
 * Step 2: positive rewrites for NEW lines that fail the objective check, or
 * the audacious rewrite of every NEW line. Accepted rewrites change the
 * narration only.
 */

import { Check, Loader2, Sparkles, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { BottomSheet } from "@/components/plan/raise-ceiling-panel";
import type { StoryNarrationVoice } from "@/lib/manifesto-story";
import {
  storyLinePassesPositivity,
  storyLinePositivityFlag,
  storyPositivityFlagLabel,
  type StoryPositivityFlag,
} from "@/lib/story-positivity";
import { storyTopicLabel, type NewStoryLine } from "@/lib/story-topics";
import {
  audaciousStoryRewrites,
  positiveStoryRewrites,
} from "@/lib/story-topics-llm";

const SERIF_DISPLAY = { fontVariationSettings: "'opsz' 144" } as const;

const BTN_PRIMARY =
  "accent-fill-gradient inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full px-[18px] text-[15px] font-semibold text-on-accent transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-[0.45]";
const BTN_OUTLINE =
  "inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full border border-border bg-card px-4 text-[15px] font-semibold text-foreground transition-colors hover:border-accent/50 disabled:cursor-not-allowed disabled:opacity-[0.45]";
const EYEBROW =
  "font-ui text-[11px] font-semibold uppercase tracking-[1.4px] text-accent-link";

export type StoryPrepareRequest = {
  voice: StoryNarrationVoice;
  /** `${noteId}:${lineIndex}` → accepted rewrite (narration only). */
  rewrites: Record<string, string>;
};

type ReviewItem = {
  key: string;
  topicId: NewStoryLine["topicId"];
  original: string;
  rewrite: string;
  flag: StoryPositivityFlag | null;
};

type Decision = "used" | "kept";

const AUDACIOUS_PREVIEW = 3;

/* ------------------------------------------------------------ voice cards */

function Radio({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden
      className={`mt-0.5 block shrink-0 rounded-full ${
        on
          ? "h-[22px] w-[22px] border-[5px] border-foreground"
          : "h-[22px] w-[22px] border border-foreground/30"
      }`}
    />
  );
}

export function StoryVoiceOptions({
  voice,
  firstName,
  onChange,
}: {
  voice: StoryNarrationVoice;
  firstName: string;
  onChange: (v: StoryNarrationVoice) => void;
}) {
  const name = firstName.trim() && firstName.trim().toLowerCase() !== "you"
    ? firstName.trim()
    : "Sam";
  const options: Array<{
    id: StoryNarrationVoice;
    title: string;
    sample: string;
    recommended?: boolean;
  }> = [
    {
      id: "third",
      title: "Third person",
      sample: `\u201C${name} wakes before the alarm\u2026\u201D`,
      recommended: true,
    },
    {
      id: "first",
      title: "First person",
      sample: "\u201CI wake before the alarm\u2026\u201D",
    },
  ];
  return (
    <div role="radiogroup" aria-label="Narrated as" className="flex flex-col gap-2.5">
      {options.map((o) => {
        const on = voice === o.id;
        return (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.id)}
            className={`flex w-full cursor-pointer items-start gap-3.5 rounded-2xl border bg-card px-4 py-3.5 text-left transition-colors ${
              on ? "border-foreground" : "border-border hover:border-accent/50"
            }`}
          >
            <Radio on={on} />
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="flex flex-wrap items-baseline gap-x-2">
                <span className="text-[16px] font-semibold text-foreground">
                  {o.title}
                </span>
                {o.recommended ? (
                  <span className="font-ui text-[11px] font-semibold uppercase tracking-[1.2px] text-accent-link">
                    Recommended
                  </span>
                ) : null}
              </span>
              <span className="text-[15px] italic text-foreground/85">{o.sample}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

function AudaciousCard({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`flex w-full cursor-pointer items-start gap-3.5 rounded-2xl border bg-card px-4 py-3.5 text-left transition-colors ${
        checked ? "border-foreground" : "border-border hover:border-accent/50"
      }`}
    >
      <span
        aria-hidden
        className={`mt-0.5 flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-md border ${
          checked
            ? "border-foreground bg-foreground text-background"
            : "border-foreground/30 bg-card"
        }`}
      >
        {checked ? <Check className="h-4 w-4" strokeWidth={2.5} /> : null}
      </span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="text-[16px] font-semibold text-foreground">
          Make it audacious
        </span>
        <span className="text-[13.5px] leading-snug text-muted">
          A bolder, bigger version of your new lines. Runs once.
        </span>
      </span>
    </button>
  );
}

/* ------------------------------------------------------------ review card */

function ReviewCard({
  item,
  eyebrow,
  decision,
  onDecide,
}: {
  item: ReviewItem;
  eyebrow: string;
  decision: Decision | null;
  onDecide: (d: Decision | null) => void;
}) {
  const used = decision === "used";
  const kept = decision === "kept";
  return (
    <div
      className={`flex flex-col gap-2 rounded-2xl border px-4 py-3.5 transition-colors ${
        used ? "border-accent/40 bg-accent-soft/60" : "border-border bg-card"
      }`}
    >
      <div className="flex items-center gap-2">
        <span className="font-ui text-[11px] font-semibold uppercase tracking-[1.3px] text-accent-link">
          {eyebrow}
        </span>
        <span className="ml-auto flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            aria-label="Use the rewrite"
            aria-pressed={used}
            onClick={() => onDecide(used ? null : "used")}
            className={`flex h-9 w-9 cursor-pointer items-center justify-center rounded-full transition-colors ${
              used
                ? "bg-foreground text-background"
                : "border border-border bg-card text-foreground/60 hover:border-accent/50"
            }`}
          >
            <Check className="h-4 w-4" strokeWidth={2.5} aria-hidden />
          </button>
          <button
            type="button"
            aria-label="Keep mine"
            aria-pressed={kept}
            onClick={() => onDecide(kept ? null : "kept")}
            className={`flex h-9 w-9 cursor-pointer items-center justify-center rounded-full transition-colors ${
              kept
                ? "bg-foreground text-background"
                : "border border-border bg-card text-foreground/60 hover:border-accent/50"
            }`}
          >
            <X className="h-4 w-4" strokeWidth={2.25} aria-hidden />
          </button>
        </span>
      </div>
      <p className="text-[14px] leading-snug text-muted line-through">{item.original}</p>
      <p
        className={`text-[16px] leading-[1.5] text-foreground ${kept ? "opacity-50" : ""}`}
      >
        {item.rewrite}
      </p>
    </div>
  );
}

/* ------------------------------------------------------------ rewrites */

async function withValidRewrites(
  items: Array<Omit<ReviewItem, "rewrite">>,
  fetcher: (
    rows: Array<Omit<ReviewItem, "rewrite">>,
    retry: boolean,
  ) => Promise<Record<string, string>>,
): Promise<ReviewItem[]> {
  const first = await fetcher(items, false);
  const bad = items.filter(
    (i) => !first[i.key] || !storyLinePassesPositivity(first[i.key]!),
  );
  let second: Record<string, string> = {};
  if (bad.length > 0) {
    try {
      second = await fetcher(bad, true);
    } catch {
      /* keep what passed the first time */
    }
  }
  const out: ReviewItem[] = [];
  for (const i of items) {
    const rw = [first[i.key], second[i.key]].find(
      (r): r is string => Boolean(r && storyLinePassesPositivity(r)),
    );
    // An accepted rewrite must itself pass both checks; lines without one aren't offered.
    if (rw && rw.trim() !== i.original.trim()) out.push({ ...i, rewrite: rw });
  }
  return out;
}

/* ------------------------------------------------------------ sheet */

export function ManifestoStoryPrepareSheet({
  open,
  wide,
  again,
  savedVoice,
  firstName,
  lines,
  preparing,
  error,
  onClose,
  onPrepare,
}: {
  open: boolean;
  wide: boolean;
  /** Prepare again: the voice is saved and shows as one row. */
  again: boolean;
  savedVoice: StoryNarrationVoice;
  firstName: string;
  /** New lines only (added or edited since the last prepare). */
  lines: NewStoryLine[];
  preparing: boolean;
  error: string | null;
  onClose: () => void;
  onPrepare: (req: StoryPrepareRequest) => void;
}) {
  const [step, setStep] = useState<1 | 2>(1);
  const [voice, setVoice] = useState<StoryNarrationVoice>(savedVoice);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [audacious, setAudacious] = useState(false);
  const [reviewMode, setReviewMode] = useState<"positive" | "audacious">("positive");
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [decisions, setDecisions] = useState<Record<string, Decision>>({});
  const [loading, setLoading] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);

  // Every open starts at step 1 with audacious unticked.
  useEffect(() => {
    if (!open) return;
    setStep(1);
    setVoice(savedVoice);
    setVoiceOpen(false);
    setAudacious(false);
    setItems([]);
    setDecisions({});
    setLoading(false);
    setReviewError(null);
    setShowAll(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset per open only
  }, [open]);

  const busy = preparing || loading;

  const onContinue = async () => {
    if (busy) return;
    setReviewError(null);
    if (!audacious) {
      const flagged = lines
        .map((l) => ({
          key: l.key,
          topicId: l.topicId,
          original: l.text,
          flag: storyLinePositivityFlag(l.text),
        }))
        .filter((l) => l.flag !== null);
      if (flagged.length === 0) {
        onPrepare({ voice, rewrites: {} });
        return;
      }
      setReviewMode("positive");
      setLoading(true);
      try {
        const out = await withValidRewrites(flagged, (rows, retry) =>
          positiveStoryRewrites(
            rows.map((r) => ({ key: r.key, text: r.original, flag: r.flag! })),
            { retry },
          ),
        );
        if (out.length === 0) {
          onPrepare({ voice, rewrites: {} });
          return;
        }
        setItems(out);
        setDecisions({});
        setStep(2);
      } catch (e) {
        setReviewError(
          e instanceof Error && e.message ? e.message : "Couldn’t check your lines. Try again.",
        );
      } finally {
        setLoading(false);
      }
      return;
    }
    const all = lines.map((l) => ({
      key: l.key,
      topicId: l.topicId,
      original: l.text,
      flag: null,
    }));
    if (all.length === 0) {
      onPrepare({ voice, rewrites: {} });
      return;
    }
    setReviewMode("audacious");
    setLoading(true);
    try {
      const out = await withValidRewrites(all, (rows, retry) =>
        audaciousStoryRewrites(
          rows.map((r) => ({ key: r.key, text: r.original })),
          { retry },
        ),
      );
      if (out.length === 0) {
        onPrepare({ voice, rewrites: {} });
        return;
      }
      setItems(out);
      setDecisions({});
      setShowAll(false);
      setStep(2);
    } catch (e) {
      setReviewError(
        e instanceof Error && e.message ? e.message : "Couldn’t rewrite your lines. Try again.",
      );
    } finally {
      setLoading(false);
    }
  };

  const usedCount = items.filter((i) => decisions[i.key] === "used").length;
  const prepareWithChanges = () => {
    const rewrites: Record<string, string> = {};
    for (const i of items) {
      if (decisions[i.key] === "used") rewrites[i.key] = i.rewrite;
    }
    onPrepare({ voice, rewrites });
  };

  const isAudaciousReview = step === 2 && reviewMode === "audacious";
  const eyebrow = isAudaciousReview ? "Audacious" : "Before you narrate";
  const n = items.length;
  const title =
    step === 1
      ? again
        ? "Prepare again"
        : "How should it sound?"
      : isAudaciousReview
        ? `${n} new line${n === 1 ? "" : "s"}, made bigger`
        : `${n} line${n === 1 ? "" : "s"} to say positively`;
  const subtitle =
    step === 1
      ? again
        ? "Only lines you\u2019ve added or edited since last time."
        : "Choose the voice, then review your new lines."
      : isAudaciousReview
        ? "Runs once on these lines."
        : "Negative and hedging only. Grammar is fixed automatically.";

  const visible =
    isAudaciousReview && !showAll ? items.slice(0, AUDACIOUS_PREVIEW) : items;
  const hidden = items.length - visible.length;

  const stepLine = (
    <p className="text-center text-[13px] text-muted">Step {step} of 2</p>
  );
  const errorLine =
    reviewError || error ? (
      <p className="text-[13px] text-danger" role="alert">
        {reviewError || error}
      </p>
    ) : null;

  const step1 = (
    <div className="flex flex-col gap-3">
      {again && !voiceOpen ? (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3.5">
          <span className="text-[15px] text-foreground">
            Narrated in{" "}
            <span className="font-semibold">
              {voice === "first" ? "first person" : "third person"}
            </span>
          </span>
          <button
            type="button"
            onClick={() => setVoiceOpen(true)}
            className="cursor-pointer text-[15px] font-semibold text-accent-link transition-opacity hover:opacity-80"
          >
            Change
          </button>
        </div>
      ) : (
        <>
          <span className={EYEBROW}>Narrated as</span>
          <StoryVoiceOptions voice={voice} firstName={firstName} onChange={setVoice} />
        </>
      )}
      <AudaciousCard checked={audacious} onChange={setAudacious} />
      {errorLine}
      <button
        type="button"
        disabled={busy}
        onClick={() => void onContinue()}
        className={`${BTN_PRIMARY} mt-1 h-12 w-full`}
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
        {loading ? "Checking\u2026" : preparing ? "Preparing\u2026" : "Continue"}
      </button>
      {stepLine}
    </div>
  );

  const step2 = (
    <div className="flex flex-col gap-3">
      {isAudaciousReview ? (
        <div className="-mt-1 flex justify-end">
          <button
            type="button"
            onClick={() =>
              setDecisions(Object.fromEntries(items.map((i) => [i.key, "used" as const])))
            }
            className="cursor-pointer text-[15px] font-semibold text-accent-link transition-opacity hover:opacity-80"
          >
            Use all
          </button>
        </div>
      ) : null}
      {visible.map((item) => (
        <ReviewCard
          key={item.key}
          item={item}
          eyebrow={
            isAudaciousReview
              ? storyTopicLabel(item.topicId)
              : storyPositivityFlagLabel(item.flag ?? "negative")
          }
          decision={decisions[item.key] ?? null}
          onDecide={(d) =>
            setDecisions((prev) => {
              const next = { ...prev };
              if (d) next[item.key] = d;
              else delete next[item.key];
              return next;
            })
          }
        />
      ))}
      {hidden > 0 ? (
        <button
          type="button"
          onClick={() => setShowAll(true)}
          className="cursor-pointer text-center text-[14px] text-muted transition-colors hover:text-foreground"
        >
          {hidden} more line{hidden === 1 ? "" : "s"}
        </button>
      ) : null}
      {errorLine}
      <button
        type="button"
        disabled={preparing || usedCount === 0}
        onClick={prepareWithChanges}
        className={`${BTN_PRIMARY} mt-1 h-12 w-full`}
      >
        {preparing ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
        {preparing
          ? "Preparing\u2026"
          : `Prepare with ${usedCount} change${usedCount === 1 ? "" : "s"}`}
      </button>
      <button
        type="button"
        disabled={preparing}
        onClick={() => onPrepare({ voice, rewrites: {} })}
        className={`${BTN_OUTLINE} h-12 w-full`}
      >
        Prepare as it is
      </button>
      {stepLine}
    </div>
  );

  const heading: ReactNode = (
    <div className="flex flex-col gap-1">
      <h2
        className="font-display text-[26px] font-normal leading-tight text-foreground"
        style={SERIF_DISPLAY}
      >
        {title}
      </h2>
      <p className="text-[14px] leading-snug text-muted">{subtitle}</p>
    </div>
  );

  const content = (
    <div className="flex flex-col gap-4">
      {heading}
      {step === 1 ? step1 : step2}
    </div>
  );

  if (!wide) {
    return (
      <BottomSheet
        open={open}
        onClose={onClose}
        title={eyebrow}
        top={120}
        heightMode="fit"
      >
        <div className="px-[18px] pb-[max(1rem,env(safe-area-inset-bottom))]">
          {content}
        </div>
      </BottomSheet>
    );
  }

  if (!open || typeof document === "undefined") return null;
  return createPortal(
    <div
      className="fixed inset-x-0 bottom-0 top-[var(--app-header-h)] z-[210] overflow-y-auto bg-foreground/25 lg:left-[var(--app-sidebar-w,200px)]"
      onClick={onClose}
    >
      <div className="flex min-h-full items-center justify-center p-4">
        <div
          role="dialog"
          aria-modal="true"
          aria-label={eyebrow}
          onClick={(e) => e.stopPropagation()}
          className="flex w-full max-w-[520px] flex-col gap-3 rounded-[20px] border border-border bg-card px-6 pb-5 pt-5 shadow-[0_20px_60px_rgba(15,27,45,0.18)]"
        >
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-accent-link" aria-hidden />
            <span className={EYEBROW}>{eyebrow}</span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="ml-auto inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-muted transition-colors hover:text-foreground"
            >
              <X className="h-4 w-4" aria-hidden />
            </button>
          </div>
          {content}
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** ··· › Narration voice — the same two options, saved on the story. */
export function StoryNarrationVoiceSheet({
  open,
  wide,
  voice,
  firstName,
  onClose,
  onChange,
}: {
  open: boolean;
  wide: boolean;
  voice: StoryNarrationVoice;
  firstName: string;
  onClose: () => void;
  onChange: (v: StoryNarrationVoice) => void;
}) {
  const body = (
    <div className="flex flex-col gap-3">
      <span className={EYEBROW}>Narrated as</span>
      <StoryVoiceOptions voice={voice} firstName={firstName} onChange={onChange} />
      <p className="text-[13px] text-muted">
        Used the next time you prepare your story.
      </p>
    </div>
  );
  if (!wide) {
    return (
      <BottomSheet
        open={open}
        onClose={onClose}
        title="Narration voice"
        top={120}
        heightMode="fit"
      >
        <div className="px-[18px] pb-[max(1rem,env(safe-area-inset-bottom))]">{body}</div>
      </BottomSheet>
    );
  }
  if (!open || typeof document === "undefined") return null;
  return createPortal(
    <div
      className="fixed inset-x-0 bottom-0 top-[var(--app-header-h)] z-[210] overflow-y-auto bg-foreground/25 lg:left-[var(--app-sidebar-w,200px)]"
      onClick={onClose}
    >
      <div className="flex min-h-full items-center justify-center p-4">
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Narration voice"
          onClick={(e) => e.stopPropagation()}
          className="flex w-full max-w-[480px] flex-col gap-3 rounded-[20px] border border-border bg-card px-6 pb-5 pt-5 shadow-[0_20px_60px_rgba(15,27,45,0.18)]"
        >
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-accent-link" aria-hidden />
            <span className={EYEBROW}>Narration voice</span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="ml-auto inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-muted transition-colors hover:text-foreground"
            >
              <X className="h-4 w-4" aria-hidden />
            </button>
          </div>
          {body}
        </div>
      </div>
    </div>,
    document.body,
  );
}
