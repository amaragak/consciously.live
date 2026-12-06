import { BookOpen, ChevronDown, Heart, Sparkles, X } from "lucide-react";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { AssistantChatActionResults } from "@/components/assistant-chat-action-results";
import { AssistantChatHealChip } from "@/components/assistant-chat-heal-chip";
import {
  AssistantChatSourceChips,
  AssistantChatSuggestionCard,
} from "@/components/assistant-chat-suggestion-card";
import { ChatThread } from "@/components/chat-thread";
import { ASSISTANT_CHAT_PANEL_CLASSIC_STYLE } from "@/lib/assistant-chat-ui-flags";
import {
  buildCoachSuggestionOptions,
  COACH_SUGGESTION_TYPES,
  coachSuggestionTypeById,
  type CoachSuggestionTypeId,
} from "@/lib/assistant-chat-coach-suggestions";
import {
  isAssistantChatSessionOpenCue,
  type AssistantChatThreadMode,
  type AssistantChatUiMessage,
} from "@/lib/assistant-chat-storage";
import type { ChatSuggestion } from "@/lib/assistant-chat-suggest";

const EMPTY_HINT =
  "Talk through anything. Chat knows what you've written and can do things across the app for you.";

function MeditateIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="currentColor"
      aria-hidden
      className={className}
    >
      <circle cx="12" cy="6" r="2" />
      <path d="M21 16v-2c-2.24 0-4.16-.96-5.6-2.68l-1.34-1.6A1.98 1.98 0 0 0 12.53 9h-1.05c-.59 0-1.15.26-1.53.72l-1.34 1.6C7.16 13.04 5.24 14 3 14v2c2.77 0 5.19-1.17 7-3.25V15l-3.88 1.55c-.67.27-1.12.93-1.12 1.66C5 19.2 5.8 20 6.79 20H9v-.5a2.5 2.5 0 0 1 2.5-2.5h3c.28 0 .5.22.5.5s-.22.5-.5.5h-3c-.83 0-1.5.67-1.5 1.5v.5h7.21c.99 0 1.79-.8 1.79-1.79 0-.73-.45-1.39-1.12-1.66L14 15v-2.25c1.81 2.08 4.23 3.25 7 3.25z" />
    </svg>
  );
}

function typeIcon(id: CoachSuggestionTypeId): ReactNode {
  const cls = "size-3.5 shrink-0 text-accent";
  switch (id) {
    case "journal":
      return <BookOpen className={cls} strokeWidth={2} aria-hidden />;
    case "manifest":
      return <Sparkles className={cls} strokeWidth={2} aria-hidden />;
    case "heal":
      return <Heart className={cls} strokeWidth={2} aria-hidden />;
    case "meditate":
      return <MeditateIcon className={cls} />;
  }
}

type Props = {
  messages: AssistantChatUiMessage[];
  input: string;
  setInput: (v: string) => void;
  inputDraftRef: RefObject<string>;
  chatInputRef: RefObject<HTMLTextAreaElement | null>;
  scrollRef: RefObject<HTMLDivElement | null>;
  messagesEndRef: RefObject<HTMLDivElement | null>;
  isAtBottomRef: RefObject<boolean>;
  busy: boolean;
  opening: boolean;
  error: string | null;
  setError: (v: string | null) => void;
  onSend: (text?: string) => void;
  compact?: boolean;
  emptyHint?: string;
  /** Suggestion chips send as the first message. */
  onSuggestionSend?: (prompt: string) => void;
  /** Update a propose-* card (Create / Not now / Undo). */
  onUpdateSuggestion?: (
    messageIndex: number,
    suggestion: ChatSuggestion,
  ) => void;
  /** Heal talk-it-through attachment (consciously-heal-talk-it-through-chat). */
  mode?: AssistantChatThreadMode;
  onClearHealAttachment?: () => void;
};

export function AssistantChatConversation({
  messages,
  input,
  setInput,
  inputDraftRef,
  chatInputRef,
  scrollRef,
  messagesEndRef,
  isAtBottomRef,
  busy,
  opening,
  error,
  setError,
  onSend,
  compact = false,
  emptyHint = EMPTY_HINT,
  onSuggestionSend,
  onUpdateSuggestion,
  mode,
  onClearHealAttachment,
}: Props) {
  /**
   * Full Chat matches Story / Shape (modern): user bubbles only, assistant plain.
   * FAB mini-chat keeps classic bubbles.
   */
  const classicBubbles = compact ? true : ASSISTANT_CHAT_PANEL_CLASSIC_STYLE;
  const showTyping =
    (opening && messages.length === 0) ||
    (busy && messages[messages.length - 1]?.role === "user");
  const healTalkId =
    mode?.type === "heal_talk" ? mode.healItemId : null;
  const hasRealUserMessage = messages.some(
    (m) =>
      m.role === "user" &&
      m.text.trim() &&
      !isAssistantChatSessionOpenCue(m.text),
  );
  const showEmptyChrome =
    !opening && messages.length === 0 && !error && !healTalkId;
  const [showNew, setShowNew] = useState(false);
  const [selectedType, setSelectedType] = useState<CoachSuggestionTypeId | null>(
    null,
  );

  useEffect(() => {
    if (!showEmptyChrome) setSelectedType(null);
  }, [showEmptyChrome]);

  const selectedMeta = coachSuggestionTypeById(selectedType);
  const typeOptions = useMemo(
    () =>
      showEmptyChrome && onSuggestionSend && selectedType
        ? buildCoachSuggestionOptions(selectedType)
        : [],
    [showEmptyChrome, onSuggestionSend, selectedType],
  );

  useLayoutEffect(() => {
    isAtBottomRef.current = true;
    setShowNew(false);
    const run = () => {
      const el = scrollRef.current;
      if (el) {
        el.scrollTop = el.scrollHeight;
        isAtBottomRef.current = true;
      }
    };
    requestAnimationFrame(() => {
      requestAnimationFrame(run);
    });
  }, [isAtBottomRef, scrollRef]);

  useEffect(() => {
    if (!isAtBottomRef.current && messages.length > 0) setShowNew(true);
  }, [messages.length, busy, showTyping, isAtBottomRef]);

  const composerPlaceholder = selectedMeta?.placeholder ?? "Type or talk…";

  const empty =
    showEmptyChrome && !selectedType ? (
      <div className="flex min-h-full flex-1 flex-col items-center justify-center px-2 py-6">
        <div className="w-full max-w-md text-center">
          <p className="font-display text-[1.75rem] font-medium tracking-tight text-foreground sm:text-[2rem]">
            What&apos;s on your mind?
          </p>
          <p className="mt-2 text-[14px] leading-relaxed text-muted">
            {emptyHint}
          </p>
          {onSuggestionSend ? (
            <div className="mt-5 flex flex-col items-center gap-2">
              {COACH_SUGGESTION_TYPES.map((type) => (
                <button
                  key={type.id}
                  type="button"
                  disabled={busy || opening}
                  onClick={() => setSelectedType(type.id)}
                  className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3.5 py-2 text-[13px] font-semibold text-foreground shadow-[0_1px_3px_rgb(15_27_45_/_0.04)] transition-colors hover:border-accent/40 disabled:opacity-50"
                >
                  {typeIcon(type.id)}
                  {type.label}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    ) : showEmptyChrome && selectedType ? (
      <div className="min-h-full flex-1" aria-hidden />
    ) : undefined;

  const removableHealChip =
    healTalkId && !hasRealUserMessage ? (
      <div className="mb-2 flex justify-start">
        <AssistantChatHealChip
          healItemId={healTalkId}
          removable
          onRemove={onClearHealAttachment}
        />
      </div>
    ) : null;

  const pinnedHealChip =
    healTalkId && hasRealUserMessage ? (
      <div
        className={`shrink-0 border-b border-border/50 bg-[color:var(--chat-panel-bg)]/90 py-2 backdrop-blur-[2px] ${
          compact ? "px-3" : "px-4 sm:px-5"
        }`}
      >
        <AssistantChatHealChip healItemId={healTalkId} asLink />
      </div>
    ) : null;

  return (
    <ChatThread
      className="relative z-[1] overflow-hidden bg-transparent"
      messages={messages}
      showTyping={showTyping}
      classicBubbles={classicBubbles}
      showEmpty={Boolean(empty)}
      empty={empty}
      header={pinnedHealChip}
      scrollRef={scrollRef}
      messagesEndRef={messagesEndRef}
      scrollClassName={compact ? "px-3" : "px-4 sm:px-5"}
      composerPlacement="flex"
      composerClassName={
        compact ? "px-3 pb-2.5 pt-2" : "px-4 pb-3 pt-2 sm:px-5"
      }
      input={input}
      onInputChange={(text) => {
        setError(null);
        setInput(text);
        inputDraftRef.current = text;
      }}
      onSend={(text) => {
        setError(null);
        onSend(text);
      }}
      composerBusy={busy || opening}
      composerPlaceholder={composerPlaceholder}
      composerStatus={error}
      composerStatusTone={error ? "danger" : "muted"}
      inputRef={chatInputRef}
      onScroll={(e) => {
        const el = e.currentTarget;
        const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
        const atBottom = dist < 50;
        isAtBottomRef.current = atBottom;
        if (atBottom) setShowNew(false);
      }}
      renderMessageFooter={(msg, i) => {
        if (msg.role === "user") return null;
        const full = messages[i];
        if (!full) return null;
        return (
          <>
            {full.sources?.length ? (
              <AssistantChatSourceChips sources={full.sources} />
            ) : null}
            {full.actionResults?.length ? (
              <AssistantChatActionResults results={full.actionResults} />
            ) : null}
            {full.suggestions?.map((sug) => (
              <AssistantChatSuggestionCard
                key={sug.id}
                suggestion={sug}
                onChange={(next) => onUpdateSuggestion?.(i, next)}
              />
            ))}
          </>
        );
      }}
      aboveComposer={
        <>
          {removableHealChip}
          {showEmptyChrome && selectedMeta && onSuggestionSend ? (
            <div className="mb-2.5 flex max-h-[min(42vh,22rem)] flex-col gap-2">
              <div className="flex justify-center">
                <div className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-accent/35 bg-card py-1.5 pl-3.5 pr-1.5 text-[13px] font-semibold text-foreground shadow-[0_1px_3px_rgb(15_27_45_/_0.04)]">
                  {typeIcon(selectedMeta.id)}
                  <span className="min-w-0 truncate">{selectedMeta.label}</span>
                  <button
                    type="button"
                    aria-label="Back to suggestions"
                    onClick={() => setSelectedType(null)}
                    className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted transition-colors hover:bg-background hover:text-foreground"
                  >
                    <X className="size-3.5" strokeWidth={2.25} aria-hidden />
                  </button>
                </div>
              </div>

              {typeOptions.length === 0 ? (
                <p className="px-1 py-2 text-center text-[13px] text-muted">
                  {selectedMeta.emptyMessage || "Nothing here yet"}
                </p>
              ) : (
                <ul className="min-h-0 flex-1 space-y-0.5 overflow-y-auto">
                  {typeOptions.map((opt) => (
                    <li key={opt.id}>
                      <button
                        type="button"
                        disabled={busy || opening}
                        onClick={() => onSuggestionSend(opt.prompt)}
                        className="flex w-full items-baseline justify-between gap-3 rounded-xl px-2.5 py-2.5 text-left transition-colors hover:bg-card/80 disabled:opacity-50"
                      >
                        <span className="min-w-0 text-[13px] font-semibold text-foreground">
                          {opt.label}
                        </span>
                        {opt.reason ? (
                          <span className="max-w-[42%] shrink-0 truncate text-right text-[12px] text-muted">
                            {opt.reason}
                          </span>
                        ) : null}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : null}

          {showNew ? (
            <button
              type="button"
              onClick={() => {
                const el = scrollRef.current;
                if (el) el.scrollTop = el.scrollHeight;
                isAtBottomRef.current = true;
                setShowNew(false);
              }}
              className="absolute bottom-full left-1/2 mb-2 flex -translate-x-1/2 items-center gap-1 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground shadow-md"
            >
              <ChevronDown
                className="h-3.5 w-3.5"
                strokeWidth={2.5}
                aria-hidden
              />
              New
            </button>
          ) : null}
        </>
      }
    />
  );
}
