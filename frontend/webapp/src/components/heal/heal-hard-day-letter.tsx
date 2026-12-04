/**
 * A letter for a hard day (consciously-heal-hard-day-letter).
 */

import { Heart, Mail, Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  HEAL_EYEBROW,
  HEAL_OUTLINE,
  HEAL_PAGE,
  HEAL_PRIMARY,
} from "@/components/heal/heal-bits";
import { CreateFlowFooterBar } from "@/components/create-flow-footer-bar";
import { JournalRichEditor } from "@/components/journal-rich-editor";
import { PRIMARY_ACCENT_FILL_STYLE } from "@/components/primary-create-button";
import { SelectChevron } from "@/components/select-chevron";
import { plainTextToTipTapHtml } from "@/components/journal-voice-clip-extension";
import { affirmationSpeechBlob } from "@/lib/daily-affirmations-speak";
import { healHardDayGentler, healHardDayLetterWrite } from "@/lib/heal-ai";
import { healJournalContext } from "@/lib/heal-deeper";
import {
  formatHardDayLetterMeta,
  HARD_DAY_LETTER_PROMPT,
  HARD_DAY_LETTER_TO,
  hardDayLetterForItem,
  hardDayLetterWrittenLabel,
  letterPlainPreview,
} from "@/lib/heal-hard-day-letter";
import {
  actionsForItem,
  addHealEntry,
  addHealPracticeRun,
  clearHealPracticeDraft,
  deleteHealEntry,
  loadHealStore,
  qualityLabel,
  resolveThoughtField,
  type HealEntry,
  type HealItem,
  type HealStoreV1,
} from "@/lib/heal-store";
import type { JournalPrompt } from "@/lib/journal-prompts";
import { stripHtmlToText } from "@/lib/journal-storage";
import {
  getMedimadeApiBase,
  listFishSpeakers,
  type FishSpeaker,
} from "@/lib/medimade-api";
import { readMeditateDefaults } from "@/lib/settings-local-defaults";

type Step = "how" | "write" | "gentler" | "letter";
type MakeMode = "yourself" | "for_me";

const STUCK_PROMPTS: JournalPrompt[] = [
  {
    id: "hd-hold",
    bucket: "topic",
    template: "What do you want future-you to remember on a hard day?",
    text: "What do you want future-you to remember on a hard day?",
  },
  {
    id: "hd-true",
    bucket: "topic",
    template: "What is still true even when this feels heavy?",
    text: "What is still true even when this feels heavy?",
  },
  {
    id: "hd-kind",
    bucket: "topic",
    template: "What would you say to a friend in this spot?",
    text: "What would you say to a friend in this spot?",
  },
];

function htmlIsEmpty(html: string): boolean {
  return !stripHtmlToText(html).trim();
}

function BackNextControls({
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
      className={`w-full cursor-pointer rounded-2xl border px-4 py-3.5 text-left ${
        selected
          ? "border-[#1E232E] bg-[rgb(15_27_45_/_0.04)]"
          : "border-border bg-card"
      }`}
    >
      <span className="flex items-start gap-3">
        <span
          className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border-2 ${
            selected ? "border-[#1E232E]" : "border-border"
          }`}
          aria-hidden
        >
          {selected ? (
            <span className="size-2.5 rounded-full bg-[#1E232E]" />
          ) : null}
        </span>
        <span className="min-w-0">
          <span className="block text-[15px] font-semibold text-foreground">
            {title}
          </span>
          <span className="mt-0.5 block text-[13px] text-muted">{body}</span>
        </span>
      </span>
    </button>
  );
}

function buildItemContext(item: HealItem, store: HealStoreV1): string {
  const parts: string[] = [];
  const happened = resolveThoughtField(
    item.thoughtBehind,
    "whatHappened",
    item.useOwnWords,
  ).trim();
  const thought = resolveThoughtField(
    item.thoughtBehind,
    "thought",
    item.useOwnWords,
  ).trim();
  if (happened) parts.push(`What happened: ${happened}`);
  if (thought) parts.push(`Thought: ${thought}`);
  if (item.aboutText.trim()) parts.push(`About: ${item.aboutText.trim()}`);
  const qualities = item.qualities
    .map((q) => qualityLabel(item, q))
    .filter(Boolean);
  if (qualities.length) {
    parts.push(`Feelings to find again: ${qualities.join(", ")}`);
  }
  const lost = (item.lostFeelings ?? []).map((r) => r.text.trim()).filter(Boolean);
  if (lost.length) parts.push(`What you've lost: ${lost.join(", ")}`);
  const doneSteps = actionsForItem(store, item.id)
    .filter((a) => a.done)
    .map((a) => a.text.trim())
    .filter(Boolean)
    .slice(0, 6);
  if (doneSteps.length) parts.push(`Next steps done: ${doneSteps.join("; ")}`);
  const journal = healJournalContext(item);
  if (journal) parts.push(`Journal:\n${journal}`);
  return parts.join("\n");
}

function applyGentlerChoices(
  html: string,
  lines: Array<{ original: string; kinder: string }>,
  choices: Record<number, "use" | "keep">,
): string {
  let plain = stripHtmlToText(html);
  lines.forEach((line, i) => {
    if (choices[i] !== "use") return;
    plain = plain.split(line.original).join(line.kinder);
  });
  return plainTextToTipTapHtml(plain) ?? "<p></p>";
}

export function HealHardDayLetterIcon({
  className = "size-[15px]",
}: {
  className?: string;
}) {
  return (
    <span className="relative inline-flex" aria-hidden>
      <Mail className={className} strokeWidth={1.85} />
      <Heart
        className="absolute -bottom-0.5 -right-0.5 size-[9px] fill-current"
        strokeWidth={2}
      />
    </span>
  );
}

export function HealHardDayLetterView({
  item,
  store,
  onStore,
  onClose,
  initialLetter,
  autoListen = false,
}: {
  item: HealItem;
  store: HealStoreV1;
  onStore: (next: HealStoreV1) => void;
  onClose: () => void;
  initialLetter?: HealEntry | null;
  /** Start Listen when opening an existing letter (offer card). */
  autoListen?: boolean;
}) {
  const existing = initialLetter ?? hardDayLetterForItem(store, item.id);
  const [step, setStep] = useState<Step>(existing ? "letter" : "how");
  const [makeMode, setMakeMode] = useState<MakeMode>("yourself");
  const [html, setHtml] = useState(existing?.text ?? "<p></p>");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [gentler, setGentler] = useState<
    Array<{ original: string; kinder: string }>
  >([]);
  const [gentlerChoice, setGentlerChoice] = useState<
    Record<number, "use" | "keep">
  >({});
  const [letterSource, setLetterSource] = useState<"user" | "ai">(
    existing?.letterSource === "ai" ? "ai" : "user",
  );
  const [savedLetter, setSavedLetter] = useState<HealEntry | null>(
    existing ?? null,
  );
  const [speakers, setSpeakers] = useState<FishSpeaker[]>([]);
  const [voiceId, setVoiceId] = useState(
    () => readMeditateDefaults().defaultVoiceId?.trim() || "",
  );
  const [playing, setPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const autoListenStarted = useRef(false);
  const entryKey = `hard-day-${item.id}`;

  useEffect(() => {
    void listFishSpeakers()
      .then((list) => {
        setSpeakers(list);
        if (!voiceId && list[0]?.modelId) setVoiceId(list[0].modelId);
      })
      .catch(() => undefined);
    return () => {
      audioRef.current?.pause();
      audioRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function saveLetter(nextHtml: string, source: "user" | "ai") {
    let next = loadHealStore();
    const prev = hardDayLetterForItem(next, item.id);
    if (prev) next = deleteHealEntry(next, prev.id);
    const added = addHealEntry(next, {
      itemId: item.id,
      kind: "letter",
      promptKey: HARD_DAY_LETTER_PROMPT,
      text: nextHtml,
      letterTo: HARD_DAY_LETTER_TO,
      letterSource: source,
    });
    next = added.store;
    next = addHealPracticeRun(next, {
      itemId: item.id,
      practiceId: "hard_day_letter",
      resultText: letterPlainPreview(nextHtml),
      resultLabel: "A letter for a hard day",
      checkinBefore: null,
      checkinAfter: null,
      messages: [],
    }).store;
    next = clearHealPracticeDraft(next, item.id, "hard_day_letter");
    onStore(next);
    setSavedLetter(added.entry);
    setLetterSource(source);
    setHtml(nextHtml);
    setEditing(false);
    setStep("letter");
  }

  async function goWriteYourselfNext() {
    if (htmlIsEmpty(html)) return;
    if (
      !editing &&
      existing &&
      !window.confirm("Replace the letter already on this item?")
    ) {
      return;
    }
    setBusy(true);
    try {
      const lines = await healHardDayGentler({
        type: item.type,
        title: item.title,
        text: stripHtmlToText(html),
      });
      if (!lines.length) {
        saveLetter(html, "user");
        return;
      }
      setGentler(lines);
      setGentlerChoice({});
      setStep("gentler");
    } finally {
      setBusy(false);
    }
  }

  async function writeForMe() {
    if (
      existing &&
      !window.confirm("Replace the letter already on this item?")
    ) {
      return;
    }
    setBusy(true);
    try {
      const text = await healHardDayLetterWrite({
        type: item.type,
        title: item.title,
        sensitive: item.sensitive === true,
        context: buildItemContext(item, store),
      });
      if (!text) {
        setMakeMode("yourself");
        setStep("write");
        return;
      }
      const nextHtml = plainTextToTipTapHtml(text) ?? `<p>${text}</p>`;
      setHtml(nextHtml);
      setLetterSource("ai");
      saveLetter(nextHtml, "ai");
    } finally {
      setBusy(false);
    }
  }

  async function listen() {
    const plain = letterPlainPreview(html);
    if (!plain) return;
    if (playing) {
      audioRef.current?.pause();
      setPlaying(false);
      return;
    }
    setBusy(true);
    try {
      const blob = await affirmationSpeechBlob(plain, { voiceId });
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audioRef.current?.pause();
      audioRef.current = audio;
      audio.onended = () => {
        setPlaying(false);
        URL.revokeObjectURL(url);
      };
      await audio.play();
      setPlaying(true);
    } catch {
      /* ignore */
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!autoListen || step !== "letter" || autoListenStarted.current) return;
    if (htmlIsEmpty(html)) return;
    autoListenStarted.current = true;
    void listen();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoListen, step, html]);

  if (step === "how") {
    return (
      <div className={`${HEAL_PAGE} pb-28`}>
        <h1 className="font-display text-[28px] leading-tight text-foreground">
          A letter for a hard day
        </h1>
        <p className="mt-3 text-[15px] leading-snug text-muted">
          Something to come back to when this feels heavy. It stays on this
          item, and is offered to you when your mood drops.
        </p>
        <div
          role="radiogroup"
          aria-label="How to make it"
          className="mt-5 flex flex-col gap-2.5"
        >
          <RadioChoice
            selected={makeMode === "yourself"}
            title="Write it yourself"
            body="In your own words. Read it, or have it read to you."
            onSelect={() => setMakeMode("yourself")}
          />
          <RadioChoice
            selected={makeMode === "for_me"}
            title="Write it for me"
            body="Written from what you've shared here, ready to listen to. You can change anything."
            onSelect={() => setMakeMode("for_me")}
          />
        </div>
        <CreateFlowFooterBar mobileFloating className="!pt-0 !pb-0">
          <BackNextControls
            onBack={onClose}
            nextDisabled={busy}
            nextLabel={busy ? "…" : "Next"}
            onNext={() => {
              if (makeMode === "for_me") {
                void writeForMe();
                return;
              }
              setStep("write");
            }}
          />
        </CreateFlowFooterBar>
      </div>
    );
  }

  if (step === "write" || (step === "letter" && editing)) {
    return (
      <div className="mx-auto flex min-h-0 w-full max-w-lg flex-1 flex-col px-4 pb-28 pt-1 sm:px-6">
        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
          <JournalRichEditor
            entryId={entryKey}
            initialHtml={html}
            initialTitle=""
            entryDate={new Date().toISOString().slice(0, 10)}
            createdAt={savedLetter?.createdAt ?? new Date().toISOString()}
            updatedAt={new Date().toISOString()}
            transcribeApiBase={getMedimadeApiBase()}
            placeholder="Write to yourself for a hard day…"
            onHtmlChange={setHtml}
            onTitleChange={() => {}}
            hideCreatedDate
            bodyOnly
            mobileCardLayout
            promptsButtonLabel="If you're stuck"
            fixedPrompts={STUCK_PROMPTS}
            headerBefore={
              <div className="flex items-baseline gap-2">
                <span className="shrink-0 text-[14px] font-semibold text-muted">
                  To
                </span>
                <span className="text-[15px] text-foreground">
                  You, on a hard day
                </span>
              </div>
            }
            writingBarBelow={
              <div className="h-full rounded-full border border-border bg-card shadow-[0_10px_28px_-12px_rgb(0_0_0_/_0.35)]">
                <BackNextControls
                  onBack={() => {
                    if (editing) {
                      setEditing(false);
                      setStep("letter");
                      return;
                    }
                    setStep("how");
                  }}
                  nextDisabled={htmlIsEmpty(html) || busy}
                  nextLabel={busy ? "…" : "Next"}
                  onNext={() => {
                    void goWriteYourselfNext();
                  }}
                  className="flex h-full w-full items-center gap-1 px-1"
                />
              </div>
            }
          />
        </div>
      </div>
    );
  }

  if (step === "gentler") {
    return (
      <div className={`${HEAL_PAGE} pb-28`}>
        <div className="flex items-baseline justify-between gap-2">
          <h2 className={HEAL_EYEBROW}>Gentler wording</h2>
          <button
            type="button"
            className="cursor-pointer text-[13px] font-semibold text-accent-strong"
            onClick={() => {
              const next: Record<number, "use" | "keep"> = {};
              gentler.forEach((_, i) => {
                next[i] = "use";
              });
              setGentlerChoice(next);
            }}
          >
            Use all
          </button>
        </div>
        <p className="mt-2 text-[14px] text-muted">
          {gentler.length === 1
            ? "One line is hard on you. Here's the same thing, said kindly. Nothing else changes."
            : `${gentler.length} lines are hard on you. Here's the same thing, said kindly. Nothing else changes.`}
        </p>
        <ul className="mt-4 rounded-2xl border border-border bg-card">
          {gentler.map((line, i) => (
            <li
              key={`${i}-${line.original.slice(0, 24)}`}
              className="border-b border-border px-4 py-3 last:border-b-0"
            >
              <p className="text-[14px] text-muted line-through">{line.original}</p>
              <p className="mt-1.5 text-[15px] text-foreground">{line.kinder}</p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                <button
                  type="button"
                  className={`${HEAL_PRIMARY} !h-8 !px-3 !text-[13px]`}
                  onClick={() =>
                    setGentlerChoice((c) => ({ ...c, [i]: "use" }))
                  }
                >
                  Use this
                </button>
                <button
                  type="button"
                  className={`${HEAL_OUTLINE} !h-8 !px-3 !text-[13px]`}
                  onClick={() =>
                    setGentlerChoice((c) => ({ ...c, [i]: "keep" }))
                  }
                >
                  Keep mine
                </button>
                {gentlerChoice[i] ? (
                  <span className="self-center text-[12px] text-muted">
                    {gentlerChoice[i] === "use" ? "Using kinder" : "Keeping yours"}
                  </span>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
        <section className="mt-4 rounded-2xl border border-border bg-card p-4">
          <p className="text-[12px] text-muted">Letter</p>
          <p
            className="mt-2 text-[15px] leading-snug text-foreground"
            dangerouslySetInnerHTML={{
              __html: (() => {
                let preview = stripHtmlToText(html)
                  .replace(/&/g, "&amp;")
                  .replace(/</g, "&lt;")
                  .replace(/>/g, "&gt;");
                gentler.forEach((line, i) => {
                  const esc = line.original
                    .replace(/&/g, "&amp;")
                    .replace(/</g, "&lt;")
                    .replace(/>/g, "&gt;");
                  const shown = (
                    gentlerChoice[i] === "use" ? line.kinder : line.original
                  )
                    .replace(/&/g, "&amp;")
                    .replace(/</g, "&lt;")
                    .replace(/>/g, "&gt;");
                  preview = preview
                    .split(esc)
                    .join(
                      `<mark style="background:color-mix(in srgb, var(--accent) 22%, transparent);border-radius:2px;padding:0 1px">${shown}</mark>`,
                    );
                });
                return preview.replace(/\n/g, "<br/>");
              })(),
            }}
          />
        </section>
        <CreateFlowFooterBar mobileFloating className="!pt-0 !pb-0">
          <BackNextControls
            onBack={() => setStep("write")}
            nextLabel="Save"
            onNext={() => {
              const nextHtml = applyGentlerChoices(html, gentler, gentlerChoice);
              saveLetter(nextHtml, "user");
            }}
          />
        </CreateFlowFooterBar>
      </div>
    );
  }

  // letter screen
  const letter = savedLetter;
  return (
    <div className={`${HEAL_PAGE} pb-28`}>
      <button
        type="button"
        className={`${HEAL_PRIMARY} h-12 w-full text-[15px]`}
        disabled={busy || htmlIsEmpty(html)}
        onClick={() => void listen()}
      >
        {playing ? (
          <Pause className="size-4 shrink-0" strokeWidth={1.85} aria-hidden />
        ) : (
          <Play className="size-4 shrink-0" strokeWidth={1.85} aria-hidden />
        )}
        {playing ? "Pause" : "Listen"}
      </button>
      <div className="mt-3">
        <label className="block text-[12px] text-muted">Voice</label>
        <div className="relative mt-1">
          <select
            value={voiceId}
            onChange={(e) => setVoiceId(e.target.value)}
            className="w-full appearance-none rounded-xl border border-border bg-background py-2.5 pl-3 pr-9 text-[14px] outline-none"
          >
            {speakers.length === 0 ? (
              <option value="">Default voice</option>
            ) : (
              speakers.map((s) => (
                <option key={s.modelId} value={s.modelId}>
                  {s.name}
                </option>
              ))
            )}
          </select>
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2">
            <SelectChevron />
          </span>
        </div>
      </div>
      <section className="mt-5 rounded-2xl border border-border bg-card p-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
        <div className="flex items-start justify-between gap-2">
          <p className="text-[13px] text-muted">
            {letter
              ? formatHardDayLetterMeta(letter)
              : "To you, on a hard day"}
          </p>
          <button
            type="button"
            className="shrink-0 cursor-pointer text-[13px] font-semibold text-accent-strong"
            onClick={() => {
              setEditing(true);
              setStep("write");
            }}
          >
            Edit
          </button>
        </div>
        <div
          className="mt-3 whitespace-pre-wrap break-words text-[15px] leading-relaxed text-foreground"
          dangerouslySetInnerHTML={{ __html: html }}
        />
        {letterSource === "ai" ? (
          <p className="mt-3 text-[12px] text-muted">Written for you · editable</p>
        ) : null}
      </section>
      <button
        type="button"
        className={`${HEAL_OUTLINE} mt-4 w-full`}
        onClick={onClose}
      >
        Done
      </button>
    </div>
  );
}

export function HealHardDayOfferCard({
  letter,
  onListen,
  onRead,
  onNotNow,
}: {
  letter: HealEntry;
  onListen: () => void;
  onRead: () => void;
  onNotNow: () => void;
}) {
  const ai = letter.letterSource === "ai";
  return (
    <section className="rounded-2xl border border-border bg-card p-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
      <div className="flex items-start gap-3">
        <span
          className="grid size-9 shrink-0 place-items-center rounded-full bg-accent-soft text-foreground"
          aria-hidden
        >
          <HealHardDayLetterIcon />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold text-foreground">
            {ai
              ? "Hard day? There's a letter here for you"
              : "Hard day? You left yourself a letter"}
          </p>
          <p className="mt-0.5 text-[13px] text-muted">
            {hardDayLetterWrittenLabel(letter)}
          </p>
        </div>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2.5">
        <button
          type="button"
          className={`${HEAL_PRIMARY} h-11 w-full text-[14px]`}
          onClick={onListen}
        >
          <Play className="size-4 shrink-0" strokeWidth={1.85} aria-hidden />
          Listen
        </button>
        <button
          type="button"
          className={`${HEAL_OUTLINE} h-11 w-full text-[14px]`}
          onClick={onRead}
        >
          Read it
        </button>
      </div>
      <button
        type="button"
        className="mt-3 w-full cursor-pointer text-center text-[13px] text-muted"
        onClick={onNotNow}
      >
        Not now
      </button>
    </section>
  );
}
