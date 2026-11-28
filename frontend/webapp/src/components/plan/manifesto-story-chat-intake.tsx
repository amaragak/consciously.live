import { ArrowUp, Check, Mic, Square } from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ChatMarkdown } from "@/components/chat-markdown";
import { BottomSheet } from "@/components/plan/raise-ceiling-panel";
import {
  appendSpokenText,
  useWhisperDictation,
} from "@/hooks/use-whisper-dictation";
import { useMinWidth } from "@/hooks/use-min-width";
import {
  STORY_CHAT_CORE,
  STORY_CHAT_CORE_COUNT,
  STORY_CHAT_EXTRAS,
  STORY_CHAT_QUESTIONS,
  STORY_CHAT_STARTERS,
  storyChatQuestionById,
} from "@/lib/manifesto-story-chat-questions";
import {
  runStoryIntakeTurn,
  writeStoryFromIntake,
} from "@/lib/manifesto-story-llm";
import {
  emptyStoryChatIntake,
  type ManifestoStoryStoreV1,
  type StoryChatIntakeV1,
  type StoryChatMessageV1,
} from "@/lib/manifesto-story";

const CARD =
  "rounded-2xl border border-border bg-card shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]";
const SERIF = { fontVariationSettings: "'opsz' 144" } as const;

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
  return new Set(intake.coverage.map((c) => c.questionId));
}

function coreCoveredCount(intake: StoryChatIntakeV1): number {
  const set = coveredSet(intake);
  return STORY_CHAT_CORE.filter((q) => set.has(q.id)).length;
}

function ProgressSegments({ filled, total }: { filled: number; total: number }) {
  return (
    <div className="flex gap-1" aria-hidden>
      {Array.from({ length: total }, (_, i) => (
        <span
          key={i}
          className={`h-1.5 flex-1 rounded-full ${
            i < filled ? "bg-success" : "bg-border"
          }`}
        />
      ))}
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
  const covered = coveredSet(intake);
  const n = coreCoveredCount(intake);
  const missing = STORY_CHAT_CORE.filter((q) => !covered.has(q.id));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium text-foreground">
          {n} of {STORY_CHAT_CORE_COUNT} core questions covered
        </p>
        <ProgressSegments filled={n} total={STORY_CHAT_CORE_COUNT} />
      </div>
      <ul className="flex flex-col gap-1">
        {STORY_CHAT_CORE.map((q) => {
          const isCovered = covered.has(q.id);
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
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                    isCovered
                      ? "border-success bg-success text-white"
                      : asking
                        ? "border-accent text-accent"
                        : "border-border text-transparent"
                  }`}
                >
                  {isCovered ? <Check className="h-3 w-3" strokeWidth={3} /> : null}
                </span>
                <span className="min-w-0 flex-1 font-medium text-foreground">
                  {q.label}
                </span>
                <span
                  className={`shrink-0 text-xs font-semibold ${
                    isCovered
                      ? "text-success"
                      : asking
                        ? "text-accent-link"
                        : "text-muted"
                  }`}
                >
                  {isCovered ? "Covered" : asking ? "Asking now" : "Ask me"}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-col gap-2 border-t border-border pt-3">
        <span className="font-ui text-[10px] font-semibold uppercase tracking-[1.6px] text-muted">
          Extra, if you like
        </span>
        <div className="flex flex-wrap gap-2">
          {STORY_CHAT_EXTRAS.map((q) => {
            const isCovered = covered.has(q.id);
            return (
              <button
                key={q.id}
                type="button"
                disabled={isCovered}
                onClick={() => onAsk(q.id)}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  isCovered
                    ? "border-success/40 bg-success/10 text-success"
                    : "border-border bg-card text-foreground hover:border-accent/40"
                } disabled:cursor-default`}
              >
                {isCovered ? `✓ ${q.label}` : q.label}
              </button>
            );
          })}
        </div>
      </div>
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

function AssistantBubble({
  message,
  onSkip,
  showSkip,
}: {
  message: StoryChatMessageV1;
  onSkip?: () => void;
  showSkip?: boolean;
}) {
  const chips = (message.coveredIds ?? [])
    .map((id) => storyChatQuestionById(id)?.label)
    .filter(Boolean) as string[];
  return (
    <div className="flex max-w-[min(100%,34rem)] flex-col gap-2 self-start">
      <div className="rounded-2xl rounded-bl-md bg-card px-4 py-3 text-[15px] leading-relaxed text-foreground shadow-[0_1px_4px_rgb(15_27_45_/_0.06)]">
        <ChatMarkdown text={message.text} className="text-[15px] leading-relaxed" />
        {chips.length > 0 ? (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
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
      </div>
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
  onKeep,
  writing,
}: {
  onWrite: () => void;
  onKeep: () => void;
  writing: boolean;
}) {
  return (
    <div className="self-stretch rounded-2xl bg-[var(--nav-sidebar,#1E232E)] px-5 py-5 text-white shadow-md">
      <p className="font-display text-lg" style={SERIF}>
        Ready to write your story
      </p>
      <p className="mt-1 text-sm text-white/70">
        We’ll turn what you said into a first-person draft you can edit.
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
        <button
          type="button"
          disabled={writing}
          onClick={onKeep}
          className="h-11 rounded-full border border-white/30 px-5 text-sm font-semibold text-white hover:bg-white/10 disabled:opacity-50"
        >
          Keep adding
        </button>
      </div>
    </div>
  );
}

export function ManifestoStoryChatIntake({
  store,
  onStoreChange,
  onWritten,
  overflowMenu,
}: {
  store: ManifestoStoryStoreV1;
  onStoreChange: (fn: (s: ManifestoStoryStoreV1) => ManifestoStoryStoreV1) => void;
  onWritten: () => void;
  overflowMenu?: ReactNode;
}) {
  const wide = useMinWidth(768);
  const intake = store.chatIntake ?? emptyStoryChatIntake();
  const dict = useWhisperDictation();
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [writing, setWriting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [recSec, setRecSec] = useState(0);
  const [keptAdding, setKeptAdding] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const nCore = coreCoveredCount(intake);
  const allCore = nCore >= STORY_CHAT_CORE_COUNT;
  const showReady = allCore && !keptAdding;

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [intake.messages.length, busy, showReady]);

  useEffect(() => {
    if (!dict.recording) {
      setRecSec(0);
      return;
    }
    setRecSec(0);
    const t = window.setInterval(() => setRecSec((s) => s + 1), 1000);
    return () => window.clearInterval(t);
  }, [dict.recording]);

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
    const text = raw.trim();
    if (!text || busy || writing) return;
    setError(null);
    setDraft("");
    setKeptAdding(false);
    const userMsg: StoryChatMessageV1 = {
      id: newMsgId(),
      role: "user",
      text,
      createdAt: new Date().toISOString(),
    };
    const current = store.chatIntake ?? emptyStoryChatIntake();
    const baseline: StoryChatIntakeV1 = {
      ...current,
      messages: [...current.messages, userMsg],
      keepAdding: false,
      updatedAt: new Date().toISOString(),
    };
    onStoreChange((s) => ({ ...s, chatIntake: baseline }));
    setBusy(true);
    try {
      const coveredIds = baseline.coverage.map((c) => c.questionId);
      const result = await runStoryIntakeTurn({
        message: text,
        questions: STORY_CHAT_QUESTIONS.map((q) => ({
          id: q.id,
          label: q.label,
          askHint: q.askHint,
          core: q.core,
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
      });

      const now = new Date().toISOString();
      const newCoverage = [...baseline.coverage];
      for (const row of result.newlyCovered) {
        const i = newCoverage.findIndex((c) => c.questionId === row.id);
        if (i >= 0) {
          newCoverage[i] = {
            questionId: row.id,
            note: row.note || newCoverage[i]!.note,
            coveredAt: now,
          };
        } else {
          newCoverage.push({
            questionId: row.id,
            note: row.note || storyChatQuestionById(row.id)?.label || row.id,
            coveredAt: now,
          });
        }
      }
      const coveredNow = new Set(newCoverage.map((c) => c.questionId));
      const skippedIds = baseline.skippedIds.filter((id) => !coveredNow.has(id));
      let nextForcedId = baseline.nextForcedId;
      if (nextForcedId && coveredNow.has(nextForcedId)) nextForcedId = null;
      if (nextForcedId && result.nextQuestionId === nextForcedId) {
        nextForcedId = null;
      }

      const parts = [result.ack];
      if (result.nextQuestion) parts.push(result.nextQuestion);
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
          askingId: result.allCoreCovered ? null : result.nextQuestionId,
          nextForcedId,
          followUpUsedForId: result.usedFollowUp
            ? result.nextQuestionId
            : baseline.followUpUsedForId,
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
    setWriting(true);
    setError(null);
    try {
      const current = store.chatIntake ?? emptyStoryChatIntake();
      const story = await writeStoryFromIntake({
        coverage: current.coverage.map((c) => ({
          label: storyChatQuestionById(c.questionId)?.label ?? c.questionId,
          note: c.note,
        })),
        userMessages: current.messages
          .filter((m) => m.role === "user")
          .map((m) => m.text),
      });
      onStoreChange((s) => ({
        ...s,
        draft: story.trim(),
        promptsDone: [],
        chatIntake: {
          ...(s.chatIntake ?? emptyStoryChatIntake()),
          keepAdding: false,
          updatedAt: new Date().toISOString(),
        },
      }));
      onWritten();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not write your story");
    } finally {
      setWriting(false);
    }
  };

  const askQuestion = (id: string) => {
    const q = storyChatQuestionById(id);
    if (!q) return;
    setSheetOpen(false);
    setKeptAdding(false);
    const prompt = `Tell me about **${q.label.toLowerCase()}** — ${q.askHint}.`;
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
    }));
  };

  const skipCurrent = () => {
    const id = intake.askingId;
    if (!id) return;
    patchIntake((prev) => {
      const skipped = prev.skippedIds.includes(id)
        ? prev.skippedIds
        : [...prev.skippedIds, id];
      // Ask next non-skipped uncovered core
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

  const toggleMic = async () => {
    if (dict.busy || busy) return;
    if (dict.recording) {
      const spoken = await dict.stopAndTranscribe();
      if (spoken) setDraft((d) => appendSpokenText(d, spoken));
      return;
    }
    await dict.start();
  };

  const empty = intake.messages.length === 0;
  const lastAssistant = [...intake.messages]
    .reverse()
    .find((m) => m.role === "assistant");

  const composer = (
    <div className={`${CARD} flex flex-col gap-2 p-2.5`}>
      {dict.recording ? (
        <div className="flex items-center gap-3 px-2 py-1">
          <div className="flex h-8 flex-1 items-end gap-0.5">
            {Array.from({ length: 24 }, (_, i) => {
              const h = 4 + Math.round(dict.level * 22 * (0.4 + ((i * 7) % 10) / 14));
              return (
                <span
                  key={i}
                  className="w-1 rounded-full bg-accent"
                  style={{ height: h }}
                />
              );
            })}
          </div>
          <span className="font-ui text-xs tabular-nums text-muted">
            {formatClock(recSec)}
          </span>
          <button
            type="button"
            aria-label="Stop recording"
            onClick={() => void toggleMic()}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-danger text-white"
          >
            <Square className="h-3.5 w-3.5 fill-current" />
          </button>
        </div>
      ) : (
        <div className="flex items-end gap-2">
          <textarea
            ref={inputRef}
            rows={1}
            value={draft}
            disabled={busy || writing}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void sendMessage(draft);
              }
            }}
            placeholder={
              empty
                ? "Start with the life you want…"
                : "Type, or tap the mic and talk…"
            }
            className="max-h-32 min-h-[40px] flex-1 resize-none bg-transparent px-2 py-2 text-[15px] text-foreground outline-none placeholder:text-muted"
          />
          <button
            type="button"
            aria-label="Dictate"
            disabled={busy || writing || dict.busy}
            onClick={() => void toggleMic()}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-foreground/70 hover:bg-background disabled:opacity-40"
          >
            <Mic className="h-5 w-5" />
          </button>
          <button
            type="button"
            aria-label="Send"
            disabled={!draft.trim() || busy || writing}
            onClick={() => void sendMessage(draft)}
            className="accent-fill-gradient flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-on-accent disabled:opacity-40"
          >
            <ArrowUp className="h-5 w-5" strokeWidth={2.5} />
          </button>
        </div>
      )}
      {dict.error || error ? (
        <p className="px-2 text-xs text-danger" role="alert">
          {dict.error || error}
        </p>
      ) : null}
    </div>
  );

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
      <ProgressSegments filled={nCore} total={STORY_CHAT_CORE_COUNT} />
    </button>
  ) : null;

  const thread = (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pb-2">
      {empty ? (
        <div className={`${CARD} flex flex-col gap-4 px-6 py-8 sm:px-8`}>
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
                Say it or type it, in any order. Start anywhere — where you live,
                what you do, how your days feel…
              </p>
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
                  inputRef.current?.focus();
                }}
                className="rounded-full border border-border bg-background px-3.5 py-2 text-sm font-medium text-foreground hover:border-accent/40"
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between gap-2 px-1">
            <h2 className="font-display text-xl text-foreground" style={SERIF}>
              Your story
            </h2>
            {overflowMenu}
          </div>
          {progressCard}
          <div className="flex flex-col gap-3">
            {intake.messages.map((m) =>
              m.role === "user" ? (
                <div
                  key={m.id}
                  className="max-w-[min(100%,34rem)] self-end rounded-2xl rounded-br-md bg-[color-mix(in_srgb,var(--gold)_18%,white)] px-4 py-3 text-[15px] leading-relaxed text-foreground"
                >
                  {m.text}
                </div>
              ) : (
                <AssistantBubble
                  key={m.id}
                  message={m}
                  showSkip={
                    Boolean(intake.askingId) &&
                    m.id === lastAssistant?.id &&
                    !allCore &&
                    !busy
                  }
                  onSkip={skipCurrent}
                />
              ),
            )}
            {busy ? (
              <p className="text-sm text-muted">Listening…</p>
            ) : null}
            {showReady ? (
              <ReadyCard
                writing={writing}
                onWrite={() => void writeStory()}
                onKeep={() => setKeptAdding(true)}
              />
            ) : null}
          </div>
        </>
      )}
      <div ref={bottomRef} />
    </div>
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
            {thread}
            {composer}
          </div>
          {!empty ? rail : null}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl min-w-0 flex-col gap-3 px-4 pb-[calc(72px+env(safe-area-inset-bottom,0px))] pt-4">
      {thread}
      <div className="sticky bottom-0 z-20 bg-background/95 pb-2 pt-1 backdrop-blur">
        {composer}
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
