import { BookOpen, ChevronDown, Heart, Sparkles, X } from "lucide-react";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { AssistantChatActionResults } from "@/components/assistant-chat-action-results";
import { AssistantChatAddContextButton } from "@/components/assistant-chat-add-context";
import { AssistantChatContextRow } from "@/components/assistant-chat-context-chips";
// Was: mode-only Heal chip before attachments row (consciously-chat-context-scope).
// import { AssistantChatHealChip } from "@/components/assistant-chat-heal-chip";
import {
  AssistantChatSourceChips,
  AssistantChatSuggestionCard,
} from "@/components/assistant-chat-suggestion-card";
import { ChatThread } from "@/components/chat-thread";
import { useComposerDockBottom } from "@/hooks/use-composer-dock-bottom";
import { ASSISTANT_CHAT_PANEL_CLASSIC_STYLE } from "@/lib/assistant-chat-ui-flags";
import {
  buildCoachSuggestionOptions,
  COACH_SUGGESTION_TYPES,
  coachSuggestionTypeById,
  type CoachSuggestionTypeId,
} from "@/lib/assistant-chat-coach-suggestions";
import {
  // isAssistantChatSessionOpenCue,
  type AssistantChatAttachment,
  type AssistantChatThreadMode,
  type AssistantChatUiMessage,
} from "@/lib/assistant-chat-storage";
import type { ChatSuggestion } from "@/lib/assistant-chat-suggest";

const EMPTY_HINT =
  "Talk through anything. Chat uses what you attach and can open the app’s tools for you.";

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
  /** @deprecated Prefer attachments — kept for callers during context-scope rollout. */
  mode?: AssistantChatThreadMode;
  /** Explicit context chips (heal / life area / journal). */
  attachments?: AssistantChatAttachment[];
  onAddAttachment?: (att: AssistantChatAttachment) => void;
  onRemoveAttachment?: (att: AssistantChatAttachment) => void;
  /** @deprecated Use onRemoveAttachment — clears mode-sourced heal/life_area. */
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
  mode: _mode,
  attachments = [],
  onAddAttachment,
  onRemoveAttachment,
  onClearHealAttachment: _onClearHealAttachment,
}: Props) {
  void _mode;
  void _onClearHealAttachment;
  /**
   * Full Chat matches Story / Shape (modern): user bubbles only, assistant plain.
   * FAB mini-chat keeps classic bubbles.
   */
  const classicBubbles = compact ? true : ASSISTANT_CHAT_PANEL_CLASSIC_STYLE;
  /*
   * Full-page Chat: fixed composer + native keyboard dock (same as Heal).
   * Flex placement sat under KeyboardResize.None overlay — keyboard opened and
   * the composer (+ tab bar, which correctly hides) vanished.
   * FAB compact stays flex inside the drawer.
   */
  const useFixedComposer = !compact;
  const dockBottom = useComposerDockBottom(useFixedComposer);
  const composerRef = useRef<HTMLDivElement | null>(null);
  const [composerH, setComposerH] = useState(72);
  const showTyping =
    (opening && messages.length === 0) ||
    (busy && messages[messages.length - 1]?.role === "user");
  // Was: hide empty chrome while heal talk mode (chip-only empty).
  // const healTalkId =
  //   mode?.type === "heal_talk" ? mode.healItemId : null;
  // const hasRealUserMessage = messages.some(
  //   (m) =>
  //     m.role === "user" &&
  //     m.text.trim() &&
  //     !isAssistantChatSessionOpenCue(m.text),
  // );
  const showEmptyChrome = !opening && messages.length === 0 && !error;
  const [showNew, setShowNew] = useState(false);
  const [selectedType, setSelectedType] = useState<CoachSuggestionTypeId | null>(
    null,
  );

  useLayoutEffect(() => {
    if (!useFixedComposer) return;
    const el = composerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const sync = () => setComposerH(el.getBoundingClientRect().height);
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, [useFixedComposer, attachments.length, error, showEmptyChrome, selectedType]);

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

  // Was: removable heal chip above composer / pinned header chip (mode-only).
  // const removableHealChip =
  //   healTalkId && !hasRealUserMessage ? (
  //     <div className="mb-2 flex justify-start">
  //       <AssistantChatHealChip
  //         healItemId={healTalkId}
  //         removable
  //         onRemove={onClearHealAttachment}
  //       />
  //     </div>
  //   ) : null;
  // const pinnedHealChip =
  //   healTalkId && hasRealUserMessage ? (
  //     <div className={...}>
  //       <AssistantChatHealChip healItemId={healTalkId} asLink />
  //     </div>
  //   ) : null;

  /* Was: top “Context for this chat” bar under the floating chat-list button
     (consciously-chat-chips-in-composer — chips now live inside the composer).
  const contextHeader =
    attachments.length > 0 ? (
      <div
        className={`shrink-0 border-b border-border/50 bg-[color:var(--chat-panel-bg)]/90 py-2 backdrop-blur-[2px] ${
          compact ? "px-3" : "px-4 sm:px-5"
        }`}
      >
        <AssistantChatContextRow
          attachments={attachments}
          removable
          onRemove={onRemoveAttachment}
        />
      </div>
    ) : null;
  */

  const contextInComposer =
    attachments.length > 0 ? (
      <AssistantChatContextRow
        attachments={attachments}
        removable
        compact
        onRemove={onRemoveAttachment}
      />
    ) : null;

  // Scroll pad only — never pad the flex shell with keyboard height (that
  // crushed the chat column to ~0 and hid messages above the keyboard).
  const scrollBottomPadPx = useFixedComposer
    ? composerH + dockBottom + 12
    : 0;

  useEffect(() => {
    if (!useFixedComposer || dockBottom < 48) return;
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    isAtBottomRef.current = true;
  }, [dockBottom, useFixedComposer, scrollRef, isAtBottomRef]);

  return (
    <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
    <ChatThread
      className="relative z-[1] overflow-hidden bg-transparent"
      messages={messages}
      showTyping={showTyping}
      classicBubbles={classicBubbles}
      showEmpty={Boolean(empty)}
      empty={empty}
      scrollRef={scrollRef}
      messagesEndRef={messagesEndRef}
      scrollClassName={compact ? "px-3" : "px-4 sm:px-5"}
      composerPlacement={useFixedComposer ? "fixed" : "flex"}
      dockBottom={dockBottom}
      composerContainerRef={composerRef}
      fixedComposerPad={false}
      scrollBottomPadPx={scrollBottomPadPx}
      composerClassName={
        compact ? "px-3 pb-1.5 pt-2" : "px-4 pb-1.5 pt-2 sm:px-5"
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
      composerAbove={contextInComposer}
      composerLeadingActions={
        onAddAttachment ? (
          <AssistantChatAddContextButton
            busy={busy || opening}
            existing={attachments}
            onAdd={onAddAttachment}
          />
        ) : undefined
      }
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
          {/* Was: removableHealChip above composer when no user message yet. */}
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
    </div>
  );
}
