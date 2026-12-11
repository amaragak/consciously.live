import { ArrowUp, Check, ChevronDown, Mic, Square, X } from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useChatStickToBottom } from "@/hooks/use-chat-stick-to-bottom";
import { useComposerDockBottom } from "@/hooks/use-composer-dock-bottom";
import {
  ChatThreadMessage,
  splitChatBubbles,
} from "@/components/chat-thread-message";
import { ChatThread } from "@/components/chat-thread";
import { BottomSheet } from "@/components/plan/raise-ceiling-panel";
import { useStoryChatDictation } from "@/hooks/use-story-chat-dictation";
import { useMinWidth } from "@/hooks/use-min-width";
import {
  STORY_CHAT_CORE,
  STORY_CHAT_CORE_COUNT,
  // STORY_CHAT_EXTRAS, // replaced by per-core "Go deeper" lists
  STORY_CHAT_QUESTIONS,
  STORY_CHAT_STARTERS,
  deeperForCore,
  nextDeeperQuestionId,
  storyChatQuestionById,
  uncoveredDeeperForCore,
} from "@/lib/manifesto-story-chat-questions";
import { isSharedGuestSession } from "@/lib/shared-guest";
import { guestStoryFinal } from "@/lib/guest-story-draft";
import { guestStoryNextQuestion } from "@/lib/guest-create-examples";
import {
  prepareStoryFromInput,
  runStoryIntakeTurn,
  // writeStoryFromIntake, // Write my story now prepares from Input blocks
} from "@/lib/manifesto-story-llm";
import {
  addStoryVersion,
  emptyStoryChatIntake,
  storyInputFingerprint,
  type ManifestoStoryStoreV1,
  type StoryChatIntakeV1,
  type StoryChatMessageV1,
} from "@/lib/manifesto-story";
import {
  serializeStoryDraft,
  type StoryDraftNode,
} from "@/lib/manifesto-story-draft";
import { setAppToastDockExtraPx } from "@/lib/app-toast";
import { DictationWaveform } from "@/components/dictation-waveform";
import type { AccountPronouns } from "@/lib/story-pronouns";

const CARD =
  "rounded-2xl border border-border bg-card shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]";
const SERIF = { fontVariationSettings: "'opsz' 144" } as const;
/** ~6 lines of 15px / leading-relaxed text. */
const FIELD_MAX_PX = 144;

function newMsgId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `m_${crypto.randomUUID()}`;
  }
  return `m_${Date.now().toString(16)}`;
}

function formatClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function coveredSet(intake: StoryChatIntakeV1): Set<string> {
  return new Set(
    intake.coverage
      .filter((c) => c.status !== "partial")
      .map((c) => c.questionId),
  );
}

function partialSet(intake: StoryChatIntakeV1): Set<string> {
  return new Set(
    intake.coverage
      .filter((c) => c.status === "partial")
      .map((c) => c.questionId),
  );
}

function coreCoveredCount(intake: StoryChatIntakeV1): number {
  const set = coveredSet(intake);
  return STORY_CHAT_CORE.filter((q) => set.has(q.id)).length;
}

function upsertCoverage(
  list: StoryChatIntakeV1["coverage"],
  row: { id: string; note: string; status: "full" | "partial" },
  now: string,
): StoryChatIntakeV1["coverage"] {
  const next = [...list];
  const i = next.findIndex((c) => c.questionId === row.id);
  const note =
    row.note || storyChatQuestionById(row.id)?.label || row.id;
  if (i >= 0) {
    const prev = next[i]!;
    // Never downgrade full → partial.
    if (prev.status !== "partial" && row.status === "partial") {
      return next;
    }
    next[i] = {
      questionId: row.id,
      note: row.note || prev.note,
      coveredAt: now,
      ...(row.status === "partial" ? { status: "partial" as const } : {}),
    };
    return next;
  }
  next.push({
    questionId: row.id,
    note,
    coveredAt: now,
    ...(row.status === "partial" ? { status: "partial" as const } : {}),
  });
  return next;
}

/** Parent cores of the ids an assistant reply covered, that still have deeper prompts. */
function deeperCoresFor(
  message: StoryChatMessageV1,
  covered: ReadonlySet<string>,
): Array<{ id: string; label: string }> {
  const out: Array<{ id: string; label: string }> = [];
  for (const id of message.coveredIds ?? []) {
    const q = storyChatQuestionById(id);
    if (!q) continue;
    const coreId = q.core ? q.id : q.parentId;
    if (!coreId || out.some((c) => c.id === coreId)) continue;
    const core = storyChatQuestionById(coreId);
    if (!core) continue;
    if (uncoveredDeeperForCore(coreId, covered).length === 0) continue;
    out.push({ id: coreId, label: core.label });
  }
  return out;
}

function ProgressSegments({
  filled,
  partial = 0,
  total,
}: {
  filled: number;
  partial?: number;
  total: number;
}) {
  return (
    <div className="flex gap-1" aria-hidden>
      {Array.from({ length: total }, (_, i) => {
        const full = i < filled;
        const half = !full && i < filled + partial;
        return (
          <span
            key={i}
            className={`h-1.5 flex-1 rounded-full ${
              full
                ? "bg-success"
                : half
                  ? "bg-success/40"
                  : "bg-border"
            }`}
          />
        );
      })}
    </div>
  );
}

/** "Go deeper · n more" under a core; expands to its deeper prompts. */
function DeeperList({
  coreId,
  intake,
  covered,
  open,
  onToggle,
  onAsk,
}: {
  coreId: string;
  intake: StoryChatIntakeV1;
  covered: Set<string>;
  open: boolean;
  onToggle: () => void;
  onAsk: (id: string) => void;
}) {
  const all = deeperForCore(coreId);
  if (all.length === 0) return null;
  const uncovered = uncoveredDeeperForCore(coreId, covered).length;
  const coveredN = all.length - uncovered;
  const notes = new Map(intake.coverage.map((c) => [c.questionId, c.note]));
  return (
    <div className="flex flex-col gap-1 pb-1 pl-11 pr-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
        <button
          type="button"
          aria-expanded={open}
          onClick={onToggle}
          className="text-xs font-semibold text-accent-link hover:opacity-80"
        >
          {uncovered > 0 ? `Go deeper · ${uncovered} more` : "Details"}
        </button>
        {coveredN > 0 ? (
          <span className="text-xs text-muted">
            +{coveredN} detail{coveredN === 1 ? "" : "s"}
          </span>
        ) : null}
      </div>
      {open ? (
        <ul className="flex flex-col gap-1 pt-1">
          {all.map((d) => {
            const done = covered.has(d.id);
            const note = notes.get(d.id)?.trim();
            return (
              <li key={d.id} className="flex items-start gap-2 text-xs">
                <span
                  className={`mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border ${
                    done
                      ? "border-success bg-success text-white"
                      : "border-border text-transparent"
                  }`}
                >
                  {done ? <Check className="h-2.5 w-2.5" strokeWidth={3} /> : null}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-foreground">{d.wording}</p>
                  {done && note ? (
                    <p className="text-muted">{note}</p>
                  ) : null}
                </div>
                {!done ? (
                  <button
                    type="button"
                    onClick={() => onAsk(d.id)}
                    className="shrink-0 font-semibold text-muted hover:text-accent-link"
                  >
                    Ask me
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}

function ChecklistBody({
  intake,
  onAsk,
  onWriteEarly,
  writing,
}: {
  intake: StoryChatIntakeV1;
  onAsk: (id: string) => void;
  onWriteEarly?: () => void;
  writing?: boolean;
}) {
  const [openCore, setOpenCore] = useState<string | null>(null);
  const covered = coveredSet(intake);
  const partial = partialSet(intake);
  const n = coreCoveredCount(intake);
  const nPartial = STORY_CHAT_CORE.filter(
    (q) => partial.has(q.id) && !covered.has(q.id),
  ).length;
  const missing = STORY_CHAT_CORE.filter((q) => !covered.has(q.id));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium text-foreground">
          {n} of {STORY_CHAT_CORE_COUNT} core questions covered
        </p>
        <ProgressSegments
          filled={n}
          partial={nPartial}
          total={STORY_CHAT_CORE_COUNT}
        />
      </div>
      <ul className="flex flex-col gap-1">
        {STORY_CHAT_CORE.map((q) => {
          const isCovered = covered.has(q.id);
          const isPartial = !isCovered && partial.has(q.id);
          const asking = intake.askingId === q.id && !isCovered;
          return (
            <li key={q.id}>
              <button
                type="button"
                disabled={isCovered}
                onClick={() => onAsk(q.id)}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition-colors ${
                  asking
                    ? "bg-accent-soft"
                    : isCovered
                      ? "opacity-90"
                      : "hover:bg-background"
                } disabled:cursor-default`}
              >
                <span
                  className={`relative flex h-5 w-5 shrink-0 items-center justify-center overflow-hidden rounded-full border ${
                    isCovered
                      ? "border-success bg-success text-white"
                      : isPartial
                        ? "border-success text-success"
                        : asking
                          ? "border-accent text-accent"
                          : "border-border text-transparent"
                  }`}
                >
                  {isPartial ? (
                    <span
                      className="absolute inset-y-0 left-0 w-1/2 bg-success/50"
                      aria-hidden
                    />
                  ) : null}
                  {isCovered ? (
                    <Check className="relative h-3 w-3" strokeWidth={3} />
                  ) : null}
                </span>
                <span className="min-w-0 flex-1 font-medium text-foreground">
                  {q.label}
                </span>
                <span
                  className={`shrink-0 text-xs font-semibold ${
                    isCovered
                      ? "text-success"
                      : isPartial
                        ? "text-muted"
                        : asking
                          ? "text-accent-link"
                          : "text-muted"
                  }`}
                >
                  {isCovered
                    ? "Covered"
                    : isPartial
                      ? "Needs a bit more"
                      : asking
                        ? "Asking now"
                        : "Ask me"}
                </span>
              </button>
              <DeeperList
                coreId={q.id}
                intake={intake}
                covered={covered}
                open={openCore === q.id}
                onToggle={() =>
                  setOpenCore((cur) => (cur === q.id ? null : q.id))
                }
                onAsk={onAsk}
              />
            </li>
          );
        })}
      </ul>
      {/* Old flat "Extra, if you like" chips — replaced by Go deeper under each core.
      <div className="flex flex-col gap-2 border-t border-border pt-3">
        <span className="font-ui text-[10px] font-semibold uppercase tracking-[1.6px] text-muted">
          Extra, if you like
        </span>
        <div className="flex flex-wrap gap-2">
          {STORY_CHAT_EXTRAS.map((q) => { … })}
        </div>
      </div>
      */}
      {n >= 4 && n < STORY_CHAT_CORE_COUNT && onWriteEarly ? (
        <div className="rounded-xl border border-border bg-background px-3 py-3">
          <p className="text-xs leading-relaxed text-muted">
            You can write it now — the story will be thinner. Still missing:{" "}
            {missing.map((q) => q.label).join(", ")}.
          </p>
          <button
            type="button"
            disabled={writing}
            onClick={onWriteEarly}
            className="mt-2 text-sm font-semibold text-accent-link hover:opacity-80 disabled:opacity-50"
          >
            {writing ? "Writing…" : "Write it now"}
          </button>
        </div>
      ) : null}
      {n >= STORY_CHAT_CORE_COUNT && onWriteEarly ? (
        <button
          type="button"
          disabled={writing}
          onClick={onWriteEarly}
          className="accent-fill-gradient h-11 w-full rounded-full text-sm font-semibold text-on-accent disabled:opacity-50"
        >
          {writing ? "Writing…" : "Write my story"}
        </button>
      ) : null}
    </div>
  );
}

function AssistantMessage({
  message,
  onSkip,
  showSkip,
  deeperCores,
  onGoDeeper,
}: {
  message: StoryChatMessageV1;
  onSkip?: () => void;
  showSkip?: boolean;
  /** Cores covered in this reply that still have uncovered deeper prompts. */
  deeperCores?: Array<{ id: string; label: string }>;
  onGoDeeper?: (coreId: string) => void;
}) {
  const chips = (message.coveredIds ?? [])
    .map((id) => storyChatQuestionById(id)?.label)
    .filter(Boolean) as string[];
  return (
    <div className="flex max-w-[min(100%,34rem)] flex-col gap-2 self-start">
      {/* Order: ✓ chips → acknowledgement → next question */}
      {chips.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {chips.map((label) => (
            <span
              key={label}
              className="inline-flex items-center gap-1 rounded-full bg-success/10 px-2.5 py-1 text-xs font-semibold text-success"
            >
              <Check className="h-3 w-3" strokeWidth={3} aria-hidden />
              {label}
            </span>
          ))}
        </div>
      ) : null}
      <ChatThreadMessage
        role="assistant"
        parts={
          splitChatBubbles(message.text).length
            ? splitChatBubbles(message.text)
            : [message.text]
        }
        textSize="text-[15px]"
        className="mb-0 w-full"
      />
      {/* Inline "Go deeper on this" removed — follow-ups are asked in the reply. */}
      {showSkip && onSkip ? (
        <button
          type="button"
          onClick={onSkip}
          className="self-start text-xs font-semibold text-muted hover:text-foreground"
        >
          Skip this one
        </button>
      ) : null}
    </div>
  );
}

function ReadyCard({
  onWrite,
  onGoDeeper,
  writing,
}: {
  onWrite: () => void;
  /** Omitted when there is nothing deeper left to ask. */
  onGoDeeper?: () => void;
  writing: boolean;
}) {
  return (
    <div className="self-stretch rounded-2xl bg-[var(--nav-sidebar,#1E232E)] px-5 py-5 text-white shadow-md">
      <p className="font-display text-lg" style={SERIF}>
        Ready to write your story
      </p>
      <p className="mt-1 text-sm text-white/70">
        We’ll turn what you said into a third-person story you can edit.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={writing}
          onClick={onWrite}
          className="h-11 rounded-full bg-white px-5 text-sm font-semibold text-foreground disabled:opacity-50"
        >
          {writing ? "Writing…" : "Write my story"}
        </button>
        {onGoDeeper ? (
          <button
            type="button"
            disabled={writing}
            onClick={onGoDeeper}
            className="h-11 rounded-full border border-white/30 px-5 text-sm font-semibold text-white hover:bg-white/10 disabled:opacity-50"
          >
            Go deeper
          </button>
        ) : null}
        {/* Old secondary: Keep adding (replaced by Go deeper)
        <button type="button" disabled={writing} onClick={onKeep}>Keep adding</button> */}
      </div>
    </div>
  );
}

function autoGrow(el: HTMLTextAreaElement | null) {
  if (!el) return;
  el.style.height = "0px";
  el.style.height = `${Math.min(el.scrollHeight, FIELD_MAX_PX)}px`;
}

export function ManifestoStoryChatIntake({
  store,
  onStoreChange,
  onWritten,
  overflowMenu,
  firstName,
  pronouns,
  onUserMessage,
  initialTopicId,
  onWrite,
}: {
  store: ManifestoStoryStoreV1;
  onStoreChange: (fn: (s: ManifestoStoryStoreV1) => ManifestoStoryStoreV1) => void;
  onWritten: () => void;
  overflowMenu?: ReactNode;
  firstName: string;
  pronouns?: AccountPronouns | null;
  /** Each sent answer, so the host can file it into story topics. */
  onUserMessage?: (msg: StoryChatMessageV1, askingId: string | null) => void;
  /** Open asking about this core topic (Story › Add / Add more about…). */
  initialTopicId?: string | null;
  /** Replaces "Write my story" (by-topic Prepare sheet). */
  onWrite?: () => void;
}) {
  const wide = useMinWidth(768);
  const intake = store.chatIntake ?? emptyStoryChatIntake();
  const dict = useStoryChatDictation();
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [writing, setWriting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [keptAdding, setKeptAdding] = useState(false);
  const [composerH, setComposerH] = useState(72);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const composerRef = useRef<HTMLDivElement | null>(null);
  const dockBottom = useComposerDockBottom(!wide);

  const nCore = coreCoveredCount(intake);
  const nPartialCore = STORY_CHAT_CORE.filter((q) =>
    partialSet(intake).has(q.id),
  ).length;
  const allCore = nCore >= STORY_CHAT_CORE_COUNT;
  const coveredIdSet = coveredSet(intake);
  const nextDeeperAny = nextDeeperQuestionId(coveredIdSet);
  // Mid deeper question: hide the ready card; Write my story stays in the checklist.
  const showReady =
    allCore && !keptAdding && !(intake.goDeeper && Boolean(intake.askingId));
  const empty = intake.messages.length === 0;
  const lastAssistant = [...intake.messages]
    .reverse()
    .find((m) => m.role === "assistant");

  const fieldValue = dict.recording || dict.busy ? dict.liveText : draft;
  const showTranscribing =
    dict.busy && dict.hint === "Transcribing…" && !dict.liveText.trim();

  const lastMsgId = intake.messages[intake.messages.length - 1]?.id ?? "";
  const stick = useChatStickToBottom(scrollRef, [
    intake.messages.length,
    lastMsgId,
    busy,
    showReady,
    composerH,
    fieldValue,
    dockBottom,
  ]);

  useLayoutEffect(() => {
    autoGrow(inputRef.current);
  }, [fieldValue, dict.recording]);

  useLayoutEffect(() => {
    const el = composerRef.current;
    if (!el) return;
    const report = () => {
      const h = el.getBoundingClientRect().height;
      setComposerH(h);
      setAppToastDockExtraPx(wide ? 0 : h);
    };
    report();
    const ro = new ResizeObserver(report);
    ro.observe(el);
    return () => {
      ro.disconnect();
      setAppToastDockExtraPx(0);
    };
  }, [wide, dict.recording]);

  // While recording, keep draft in sync with live text so stop→edit is seamless.
  useEffect(() => {
    if (dict.recording) setDraft(dict.liveText);
  }, [dict.recording, dict.liveText]);

  const patchIntake = useCallback(
    (fn: (prev: StoryChatIntakeV1) => StoryChatIntakeV1) => {
      onStoreChange((s) => {
        const prev = s.chatIntake ?? emptyStoryChatIntake();
        const next = { ...fn(prev), updatedAt: new Date().toISOString() };
        return { ...s, chatIntake: next };
      });
    },
    [onStoreChange],
  );

  const sendMessage = async (raw: string) => {
    let text = raw.trim();
    if (!text || busy || writing) return;
    // Sending always re-pins to the latest — you're in the live thread.
    stick.jumpToLatest();
    setError(null);
    setDraft("");
    setKeptAdding(false);
    const current = store.chatIntake ?? emptyStoryChatIntake();

    const messages = current.messages;
    const userMsg: StoryChatMessageV1 = {
      id: newMsgId(),
      role: "user",
      text,
      createdAt: new Date().toISOString(),
    };
    const baseline: StoryChatIntakeV1 = {
      ...current,
      messages: [...messages, userMsg],
      pendingTranscription: null,
      followUpCounts: current.followUpCounts ?? {},
      keepAdding: false,
      updatedAt: new Date().toISOString(),
    };
    onStoreChange((s) => ({ ...s, chatIntake: baseline }));
    if (!isSharedGuestSession()) onUserMessage?.(userMsg, current.askingId);
    // Shared guest: no model at any step. The answer stays on screen (local
    // only); the next question is fixed example text (consciously-guest-create-flows).
    if (isSharedGuestSession()) {
      const answered = baseline.messages.filter((m) => m.role === "user").length;
      const nextText = guestStoryNextQuestion(STORY_CHAT_QUESTIONS, answered);
      if (nextText) {
        onStoreChange((s) => {
          const intake = s.chatIntake ?? baseline;
          return {
            ...s,
            chatIntake: {
              ...intake,
              messages: [
                ...intake.messages,
                {
                  id: newMsgId(),
                  role: "assistant" as const,
                  text: nextText,
                  createdAt: new Date().toISOString(),
                },
              ],
              updatedAt: new Date().toISOString(),
            },
          };
        });
      }
      return;
    }
    setBusy(true);
    try {
      const coveredIds = baseline.coverage
        .filter((c) => c.status !== "partial")
        .map((c) => c.questionId);
      const result = await runStoryIntakeTurn({
        message: text,
        questions: STORY_CHAT_QUESTIONS.map((q) => ({
          id: q.id,
          label: q.label,
          askHint: q.askHint,
          wording: q.wording,
          core: q.core,
          parentId: q.parentId,
        })),
        coveredIds,
        coverageNotes: baseline.coverage.map((c) => ({
          id: c.questionId,
          note: c.note,
        })),
        skippedIds: baseline.skippedIds,
        askingId: baseline.askingId,
        nextForcedId: baseline.nextForcedId,
        followUpUsedForId: baseline.followUpUsedForId,
        followUpCounts: baseline.followUpCounts ?? {},
        goDeeper: intake.goDeeper,
        conversation: messages.map((m) => ({
          role: m.role,
          text: m.text,
        })),
      });

      const now = new Date().toISOString();
      let newCoverage = [...baseline.coverage];
      for (const row of result.partlyCovered) {
        newCoverage = upsertCoverage(
          newCoverage,
          { id: row.id, note: row.note, status: "partial" },
          now,
        );
      }
      for (const row of result.newlyCovered) {
        newCoverage = upsertCoverage(
          newCoverage,
          { id: row.id, note: row.note, status: "full" },
          now,
        );
      }
      const fullyCoveredNow = new Set(
        newCoverage
          .filter((c) => c.status !== "partial")
          .map((c) => c.questionId),
      );
      const skippedIds = baseline.skippedIds.filter(
        (id) => !fullyCoveredNow.has(id),
      );
      let nextForcedId = baseline.nextForcedId;
      if (nextForcedId && fullyCoveredNow.has(nextForcedId)) nextForcedId = null;
      if (nextForcedId && result.nextQuestionId === nextForcedId) {
        nextForcedId = null;
      }

      const followUpCounts = { ...(baseline.followUpCounts ?? {}) };
      if (result.usedFollowUp && result.nextQuestionId) {
        const id = result.nextQuestionId;
        followUpCounts[id] = (followUpCounts[id] ?? 0) + 1;
      }

      const parts = [result.ack, result.nextQuestion]
        .filter((p): p is string => Boolean(p?.trim()))
        .map((p) =>
          p
            .split(/\n+/)
            .map((line) => line.trim())
            .filter((line) => {
              if (!line) return false;
              const lower = line.toLowerCase();
              if (lower === "null" || lower === "undefined") return false;
              if (/\bthis is null\b/i.test(line)) return false;
              if (/\breads fine\b/i.test(line)) return false;
              // Never ask to confirm / polish dictation.
              if (/^did you mean\b/i.test(line)) return false;
              return true;
            })
            .join("\n\n")
            .trim(),
        )
        .filter(Boolean);
      const assistantMsg: StoryChatMessageV1 = {
        id: newMsgId(),
        role: "assistant",
        text: parts.join("\n\n"),
        coveredIds: result.newlyCovered.map((c) => c.id),
        createdAt: now,
      };

      onStoreChange((s) => ({
        ...s,
        chatIntake: {
          ...baseline,
          messages: [...baseline.messages, assistantMsg],
          coverage: newCoverage,
          skippedIds,
          askingId:
            result.allCoreCovered && !result.nextQuestion
              ? null
              : result.nextQuestionId,
          nextForcedId,
          followUpUsedForId: result.usedFollowUp
            ? result.nextQuestionId
            : baseline.followUpUsedForId,
          followUpCounts,
          pendingTranscription: null,
          keepAdding: false,
          updatedAt: now,
        },
      }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  const writeStory = async () => {
    if (writing) return;
    // Shared guest: the final Create opens the sign-up sheet; answers stay put.
    if (guestStoryFinal(store)) return;
    if (onWrite) {
      onWrite();
      return;
    }
    setWriting(true);
    setError(null);
    try {
      const current = store.chatIntake ?? emptyStoryChatIntake();
      const userMessages = current.messages
        .filter((m) => m.role === "user")
        .map((m) => m.text);
      // Labeled draft kept for other surfaces; Input blocks are the source of truth.
      const draftNodes: StoryDraftNode[] = [];
      for (const c of current.coverage) {
        if (!c.note.trim()) continue;
        const q = storyChatQuestionById(c.questionId);
        draftNodes.push({
          kind: "label",
          promptId: c.questionId,
          text: q?.label ?? c.questionId,
          collapsed: false,
        });
        draftNodes.push({ kind: "text", text: c.note.trim() });
      }
      if (draftNodes.length === 0 && userMessages.length > 0) {
        draftNodes.push({ kind: "text", text: userMessages.join("\n\n") });
      }
      const draft = serializeStoryDraft(draftNodes).trim();
      // Prepare from Input (user messages): grouped by the 8 core topics, third person.
      const inputBlocks = current.messages
        .filter((m) => m.role === "user")
        .map((m) => ({ id: m.id, text: m.text }));
      const inputHash = storyInputFingerprint(inputBlocks);
      const written = await prepareStoryFromInput({
        blocks: inputBlocks,
        firstName,
        pronouns,
      });
      let sections = written.sections;
      try {
        const { tagStorySectionsWithLifeAreas } = await import(
          "@/lib/story-slideshow"
        );
        const { loadIdeateStore } = await import("@/lib/plan-ideate-store");
        const { isDemoIdeateDream } = await import("@/lib/ideate-demo-seed");
        const lifeAreas = loadIdeateStore()
          .dreams.filter((d) => !isDemoIdeateDream(d))
          .map((d) => ({
            id: d.id,
            title: d.title,
            visionText: d.visionText,
          }));
        sections = await tagStorySectionsWithLifeAreas(sections, lifeAreas);
      } catch {
        /* best-effort */
      }
      // Old: writeStoryFromIntake({ coverage, userMessages, firstName, pronouns })
      onStoreChange((s) => {
        const base: ManifestoStoryStoreV1 = {
          ...s,
          draft,
          promptsDone: current.coverage.map((c) => c.questionId),
          chatIntake: {
            ...(s.chatIntake ?? emptyStoryChatIntake()),
            keepAdding: false,
            updatedAt: new Date().toISOString(),
          },
        };
        return addStoryVersion(base, written.text, sections, {
          draft,
          inputHash,
        });
      });
      onWritten();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not write your story");
    } finally {
      setWriting(false);
    }
  };

  const askQuestion = (
    id: string,
    extra?: Partial<Pick<StoryChatIntakeV1, "goDeeper" | "keepAdding">>,
  ) => {
    const q = storyChatQuestionById(id);
    if (!q) return;
    setSheetOpen(false);
    setKeptAdding(false);
    const prompt = q.core
      ? `Tell me about **${q.label.toLowerCase()}** — ${q.askHint}.`
      : `**${q.wording}**`;
    patchIntake((prev) => ({
      ...prev,
      nextForcedId: id,
      askingId: id,
      messages: [
        ...prev.messages,
        {
          id: newMsgId(),
          role: "assistant",
          text: prompt,
          createdAt: new Date().toISOString(),
        },
      ],
      keepAdding: false,
      ...(extra ?? {}),
    }));
  };

  const askedInitialRef = useRef(false);
  useEffect(() => {
    if (askedInitialRef.current || !initialTopicId) return;
    askedInitialRef.current = true;
    askQuestion(initialTopicId);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per open
  }, [initialTopicId]);

  /** Ready card → Go deeper: stay in chat, ask the next deeper prompt. */
  const goDeeperAll = () => {
    const id = nextDeeperQuestionId(coveredSet(intake));
    if (!id) return;
    askQuestion(id, { goDeeper: true, keepAdding: true });
  };

  /** Chip after a reply → next uncovered deeper prompt under that core. */
  const goDeeperOn = (coreId: string) => {
    const id = nextDeeperQuestionId(coveredSet(intake), coreId);
    if (!id) return;
    askQuestion(id);
  };

  const skipCurrent = () => {
    const id = intake.askingId;
    if (!id) return;
    patchIntake((prev) => {
      const skipped = prev.skippedIds.includes(id)
        ? prev.skippedIds
        : [...prev.skippedIds, id];
      const covered = new Set(prev.coverage.map((c) => c.questionId));
      const next =
        STORY_CHAT_CORE.find(
          (q) => !covered.has(q.id) && !skipped.includes(q.id) && q.id !== id,
        ) ??
        STORY_CHAT_CORE.find((q) => !covered.has(q.id) && q.id !== id) ??
        null;
      const nextText = next
        ? `No problem. **${next.label}** — ${next.askHint}?`
        : null;
      return {
        ...prev,
        skippedIds: skipped,
        nextForcedId: null,
        askingId: next?.id ?? null,
        messages: nextText
          ? [
              ...prev.messages,
              {
                id: newMsgId(),
                role: "assistant" as const,
                text: nextText,
                createdAt: new Date().toISOString(),
              },
            ]
          : prev.messages,
      };
    });
  };

  const startMic = async () => {
    if (dict.busy || busy || writing || dict.recording) return;
    await dict.start(draft);
  };

  const onCancelDictation = async () => {
    const base = await dict.cancel();
    setDraft(base);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      autoGrow(inputRef.current);
    });
  };

  const onStopDictation = async () => {
    const text = await dict.stop();
    setDraft(text);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      autoGrow(inputRef.current);
    });
  };

  const onSendDictation = async () => {
    const text = await dict.stop();
    setDraft(text);
    if (!text.trim()) return;
    await sendMessage(text);
  };

  const progressCard = !empty ? (
    <button
      type="button"
      onClick={() => (wide ? undefined : setSheetOpen(true))}
      className={`${CARD} flex w-full flex-col gap-2 px-4 py-3 text-left ${
        wide ? "cursor-default" : "cursor-pointer"
      }`}
    >
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium text-foreground">
          {nCore} of {STORY_CHAT_CORE_COUNT} core questions covered
        </span>
        {!wide ? (
          <span className="text-xs font-semibold text-accent-link">See all</span>
        ) : null}
      </div>
      <ProgressSegments
        filled={nCore}
        partial={nPartialCore}
        total={STORY_CHAT_CORE_COUNT}
      />
    </button>
  ) : null;

  const newMessagesBtn =
    stick.showNew && !empty ? (
      <button
        type="button"
        onClick={stick.jumpToLatest}
        className="absolute bottom-full left-1/2 z-20 mb-2 flex -translate-x-1/2 items-center gap-1 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground shadow-md"
      >
        <ChevronDown className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden />
        New
      </button>
    ) : null;

  const composerInner = (
    <div
      className={`${CARD} flex min-w-0 flex-col gap-1.5 p-2.5`}
    >
      <textarea
        ref={inputRef}
        rows={1}
        value={showTranscribing ? "" : fieldValue}
        disabled={busy || writing}
        readOnly={dict.recording || dict.busy}
        onChange={(e) => {
          if (dict.recording || dict.busy) return;
          setDraft(e.target.value);
        }}
        onKeyDown={(e) => {
          if (dict.recording || dict.busy) return;
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            void sendMessage(draft);
          }
        }}
        placeholder={
          showTranscribing
            ? "Transcribing…"
            : dict.recording
              ? "Listening…"
              : "Type, or tap the mic and talk…"
        }
        className="max-h-[144px] min-h-[40px] w-full resize-none overflow-y-auto bg-transparent px-2 py-2 text-[15px] leading-relaxed text-foreground outline-none placeholder:text-muted"
      />

      {dict.recording ? (
        <div className="flex min-w-0 items-center gap-1.5 px-0.5 pb-0.5">
          <button
            type="button"
            aria-label="Cancel dictation"
            onClick={() => void onCancelDictation()}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border bg-background text-foreground/80 hover:bg-card"
          >
            <X className="h-4 w-4" strokeWidth={2.25} />
          </button>
          <DictationWaveform
            bars={dict.bars}
            recording={dict.recording}
            mode={dict.levelMode}
          />
          <div className="flex shrink-0 items-center gap-1.5">
            <span className="font-ui w-8 text-right text-xs tabular-nums leading-none text-muted">
              {formatClock(dict.seconds)}
            </span>
            <button
              type="button"
              aria-label="Stop recording"
              onClick={() => void onStopDictation()}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-danger text-white"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
            </button>
            <button
              type="button"
              aria-label="Send"
              disabled={dict.busy}
              onClick={() => void onSendDictation()}
              className="accent-fill-gradient flex h-9 w-9 items-center justify-center rounded-full text-on-accent disabled:opacity-40"
            >
              <ArrowUp className="h-5 w-5" strokeWidth={2.5} />
            </button>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-end gap-1.5 px-0.5">
          {/* Guest: dictation is a model call — hidden. */}
          {isSharedGuestSession() ? null : (
          <button
            type="button"
            aria-label="Dictate"
            disabled={busy || writing || dict.busy}
            onClick={() => void startMic()}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-foreground/70 hover:bg-background disabled:opacity-40"
          >
            <Mic className="h-5 w-5" />
          </button>
          )}
          <button
            type="button"
            aria-label="Send"
            disabled={!draft.trim() || busy || writing || dict.busy}
            onClick={() => void sendMessage(draft)}
            className="accent-fill-gradient flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-on-accent disabled:opacity-40"
          >
            <ArrowUp className="h-5 w-5" strokeWidth={2.5} />
          </button>
        </div>
      )}

      {dict.hint || error ? (
        <p
          className={`px-2 text-xs ${
            error ? "text-danger" : "text-muted"
          }`}
          role={error ? "alert" : "status"}
        >
          {error || dict.hint}
        </p>
      ) : null}
    </div>
  );

  const thread = (
    <ChatThread
      scrollRef={scrollRef}
      onScroll={stick.onScroll}
      messages={intake.messages.map((m) => ({
        id: m.id,
        role: m.role,
        text: m.text,
      }))}
      showEmpty={empty}
      showTyping={busy}
      textSize="text-[15px]"
      hideComposer
      composerPlacement="none"
      bottomSentinelRef={stick.bottomSentinelRef}
      scrollClassName={`gap-3 ${
        // Phone: page <main> scrolls. Desktop: this column scrolls.
        wide ? "overflow-y-auto" : "overflow-visible"
      }`}
      header={
        empty ? null : (
          <>
            <div className="flex items-center justify-between gap-2 px-1">
              <h2 className="font-display text-xl text-foreground" style={SERIF}>
                Your story
              </h2>
              {overflowMenu}
            </div>
            {progressCard}
          </>
        )
      }
      empty={
        <div className="flex flex-col gap-4 px-1 pt-1">
          <div className="flex items-start justify-between gap-3">
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium text-muted">Your story</span>
              <h2
                className="font-display text-[28px] leading-tight text-foreground sm:text-[32px]"
                style={SERIF}
              >
                Describe the life you want.
              </h2>
              <p className="max-w-xl text-[15px] leading-relaxed text-foreground/80">
                Say it or type it, in any order. We&apos;ll ask about anything
                you haven&apos;t covered.
              </p>
              <div className="mt-1 flex max-w-xl flex-col gap-2.5">
                <span className="font-ui text-[10px] font-semibold uppercase tracking-[1.6px] text-muted">
                  What happens next
                </span>
                <ol className="flex flex-col gap-2 text-[15px] leading-relaxed text-foreground/80">
                  <li className="flex gap-2.5">
                    <span className="w-4 shrink-0 font-ui text-xs font-semibold tabular-nums text-muted">
                      1
                    </span>
                    <span>
                      Everything you say is turned into a story about you,
                      written in the third person as if it&apos;s already true.
                    </span>
                  </li>
                  <li className="flex gap-2.5">
                    <span className="w-4 shrink-0 font-ui text-xs font-semibold tabular-nums text-muted">
                      2
                    </span>
                    <span>
                      It&apos;s narrated over music, in the voice you choose.
                    </span>
                  </li>
                  <li className="flex gap-2.5">
                    <span className="w-4 shrink-0 font-ui text-xs font-semibold tabular-nums text-muted">
                      3
                    </span>
                    <span>
                      You listen to it every night as you fall asleep.
                    </span>
                  </li>
                </ol>
              </div>
            </div>
            {overflowMenu}
          </div>
          <div className="flex flex-wrap gap-2">
            {STORY_CHAT_STARTERS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  setDraft(s);
                  requestAnimationFrame(() => {
                    inputRef.current?.focus();
                    autoGrow(inputRef.current);
                  });
                }}
                className="rounded-full border border-border bg-card px-3.5 py-2 text-sm font-medium text-foreground hover:border-accent/40"
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      }
      threadFooter={
        showReady ? (
          <ReadyCard
            writing={writing}
            onWrite={() => void writeStory()}
            onGoDeeper={nextDeeperAny ? goDeeperAll : undefined}
          />
        ) : null
      }
      renderMessage={(_msg, i) => {
        const m = intake.messages[i];
        if (!m) return null;
        if (m.role === "user") return undefined;
        return (
          <AssistantMessage
            message={m}
            deeperCores={
              m.id === lastAssistant?.id && !busy
                ? deeperCoresFor(m, coveredIdSet)
                : undefined
            }
            onGoDeeper={goDeeperOn}
            showSkip={
              Boolean(intake.askingId) &&
              m.id === lastAssistant?.id &&
              !allCore &&
              !busy
            }
            onSkip={skipCurrent}
          />
        );
      }}
    />
  );

  const rail = (
    <aside className={`${CARD} flex w-[300px] shrink-0 flex-col gap-4 p-5`}>
      <h3 className="font-display text-lg text-foreground" style={SERIF}>
        What your story covers
      </h3>
      <ChecklistBody
        intake={intake}
        onAsk={askQuestion}
        onWriteEarly={() => void writeStory()}
        writing={writing}
      />
    </aside>
  );

  if (wide) {
    return (
      <div className="mx-auto flex w-full max-w-6xl min-w-0 flex-col gap-4 px-4 pb-8 pt-4 sm:px-6">
        <div className="flex min-h-[calc(100vh-8rem)] items-stretch gap-5">
          <div className="flex min-w-0 flex-1 flex-col gap-3">
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              {thread}
            </div>
            <div ref={composerRef} className="relative shrink-0">
              {newMessagesBtn}
              {composerInner}
            </div>
          </div>
          {!empty ? rail : null}
        </div>
      </div>
    );
  }

  return (
    <div
      className="mx-auto flex w-full max-w-6xl min-w-0 flex-col gap-3 px-4 pt-4"
      style={{
        paddingBottom: composerH + dockBottom + 12,
      }}
    >
      {thread}
      <div
        ref={composerRef}
        className="fixed inset-x-0 z-30 px-4"
        style={{ bottom: dockBottom }}
      >
        {newMessagesBtn}
        {composerInner}
      </div>
      <BottomSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="What your story covers"
        top={120}
      >
        <div className="px-1 pb-4">
          <ChecklistBody
            intake={intake}
            onAsk={askQuestion}
            onWriteEarly={() => void writeStory()}
            writing={writing}
          />
        </div>
      </BottomSheet>
    </div>
  );
}
