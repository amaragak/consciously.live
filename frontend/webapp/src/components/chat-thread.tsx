/**
 * Shared chat UI shell. Feature code owns send/stream + domain chrome;
 * this owns scroll, bubbles, typing, and (optionally) the composer.
 *
 * Used by Chat, Create coach, Story, Shape, and Heal.
 *
 * Feature slots (consciously-chat-feature-slots):
 * - Progress strip → `header`
 * - Empty state → `empty`
 * - Cards under messages → `threadFooter` / `renderMessageFooter`
 * - Composer placeholder / options → composer props + `aboveComposer` / `belowComposer` / `composerAbove`
 * - Desktop right-hand panel → parent sibling (not inlined; keeps ChatThread message-column only)
 */

import {
  useEffect,
  useRef,
  type ReactNode,
  type Ref,
  type RefObject,
  type UIEventHandler,
} from "react";
import {
  ChatThreadMessage,
  splitChatBubbles,
} from "@/components/chat-thread-message";
import { ChatTypingIndicator } from "@/components/chat-typing-indicator";
import { StreamingChatComposer } from "@/components/streaming-chat-composer";
import { ASSISTANT_CHAT_PANEL_CLASSIC_STYLE } from "@/lib/assistant-chat-ui-flags";

export type ChatThreadItem = {
  id?: string;
  role: "user" | "assistant";
  text: string;
};

export type ChatThreadProps = {
  messages: ChatThreadItem[];
  /** Typing dots under the thread. */
  showTyping?: boolean;
  typingLabel?: string;

  classicBubbles?: boolean;
  textSize?: string;

  /** When messages are empty (and not typing-only), show this instead of the list. */
  empty?: ReactNode;
  /** Force empty even if busy (default: empty when no messages). */
  showEmpty?: boolean;

  /** Above the scroll area (stepper, title row). */
  header?: ReactNode;
  /** After messages inside the scroll area (Ready card, Proceed pill). */
  threadFooter?: ReactNode;

  /**
   * Per-message chrome.
   * - `undefined` → default bubble
   * - `null` → skip (render nothing)
   * - node → full replacement
   */
  renderMessage?: (
    message: ChatThreadItem,
    index: number,
  ) => ReactNode | null | undefined;
  /** Above a default bubble (e.g. Shape style label). */
  renderBeforeMessage?: (
    message: ChatThreadItem,
    index: number,
  ) => ReactNode;
  /** Under a default bubble (sources, suggestions, skip). */
  renderMessageFooter?: (
    message: ChatThreadItem,
    index: number,
  ) => ReactNode;

  getMessageKey?: (message: ChatThreadItem, index: number) => string;

  // ── Composer (omit / hideComposer when the parent owns it) ─────────
  input?: string;
  onInputChange?: (text: string) => void;
  onSend?: (text: string) => void;
  composerBusy?: boolean;
  composerPlaceholder?: string;
  composerVariant?: "card" | "pill";
  composerStatus?: string | null;
  composerStatusTone?: "muted" | "danger";
  composerAbove?: ReactNode;
  /** Left of mic/send inside the card composer (Chat “+” context). */
  composerLeadingActions?: ReactNode;
  aboveComposer?: ReactNode;
  belowComposer?: ReactNode;
  hideComposer?: boolean;
  /**
   * `flex` — composer at the bottom of the column (Chat panel).
   * `fixed` — viewport-fixed above the tab bar (Heal / Story mobile).
   * `none` — no composer; parent renders it.
   */
  composerPlacement?: "flex" | "fixed" | "none";
  dockBottom?: number;
  composerContainerRef?: Ref<HTMLDivElement | null>;
  inputRef?: Ref<HTMLTextAreaElement | null>;

  scrollRef?: RefObject<HTMLDivElement | null>;
  onScroll?: UIEventHandler<HTMLDivElement>;
  messagesEndRef?: RefObject<HTMLDivElement | null>;
  bottomSentinelRef?: RefObject<HTMLDivElement | null>;

  className?: string;
  scrollClassName?: string;
  composerClassName?: string;
  /** Extra padding under the scroll content when composer is fixed. */
  fixedComposerPad?: boolean;
  /**
   * Padding inside the scroller (not on the flex shell). Use for fixed
   * composers so keyboard dock height grows scrollHeight instead of
   * crushing the flex child to zero height.
   */
  scrollBottomPadPx?: number;
};

function defaultParts(message: ChatThreadItem): string[] {
  if (message.role === "user") return [message.text];
  const split = splitChatBubbles(message.text);
  return split.length ? split : [message.text];
}

export function ChatThread({
  messages,
  showTyping = false,
  typingLabel,
  classicBubbles = ASSISTANT_CHAT_PANEL_CLASSIC_STYLE,
  textSize = "text-base",
  empty,
  showEmpty,
  header,
  threadFooter,
  renderMessage,
  renderBeforeMessage,
  renderMessageFooter,
  getMessageKey,
  input = "",
  onInputChange,
  onSend,
  composerBusy = false,
  composerPlaceholder = "Type or talk…",
  composerVariant = "card",
  composerStatus = null,
  composerStatusTone = "muted",
  composerAbove,
  composerLeadingActions,
  aboveComposer,
  belowComposer,
  hideComposer = false,
  composerPlacement = "flex",
  dockBottom = 0,
  composerContainerRef,
  inputRef,
  scrollRef,
  onScroll,
  messagesEndRef,
  bottomSentinelRef,
  className = "",
  scrollClassName = "",
  composerClassName = "",
  fixedComposerPad = true,
  scrollBottomPadPx = 0,
}: ChatThreadProps) {
  const localScrollRef = useRef<HTMLDivElement | null>(null);
  const scroller = scrollRef ?? localScrollRef;
  const placement = hideComposer ? "none" : composerPlacement;
  const isEmpty =
    showEmpty ?? (messages.length === 0 && !showTyping);
  const showComposer =
    placement !== "none" && onSend && onInputChange;

  useEffect(() => {
    if (!showTyping && messages.length === 0) return;
    const el = scroller.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [messages, showTyping, scroller]);

  const messageList = (
    <div className="mt-auto flex w-full min-w-0 flex-col py-3">
      {messages.map((msg, i) => {
        const key = getMessageKey?.(msg, i) ?? msg.id ?? `${msg.role}-${i}`;
        const custom = renderMessage?.(msg, i);
        if (custom === null) return null;
        if (custom !== undefined) {
          return <div key={key}>{custom}</div>;
        }
        const next = messages[i + 1];
        const groupedWithNext = Boolean(next && next.role === msg.role);
        return (
          <div key={key} className="flex w-full min-w-0 flex-col">
            {renderBeforeMessage?.(msg, i)}
            <ChatThreadMessage
              role={msg.role}
              parts={defaultParts(msg)}
              classic={classicBubbles}
              textSize={textSize}
              groupedWithNext={groupedWithNext}
              suppressTail={!msg.text.trim()}
              footer={renderMessageFooter?.(msg, i)}
            />
          </div>
        );
      })}
      {showTyping ? (
        <ChatTypingIndicator
          label={typingLabel}
          className={
            typingLabel
              ? "mb-3 flex w-full items-center justify-start gap-2.5 px-1 py-2.5"
              : undefined
          }
        />
      ) : null}
      {threadFooter}
      <div ref={messagesEndRef ?? undefined} />
      <div
        ref={bottomSentinelRef ?? undefined}
        className="h-px w-full shrink-0"
        aria-hidden
      />
    </div>
  );

  const composer = showComposer ? (
    <div
      ref={composerContainerRef}
      className={
        placement === "fixed"
          ? `app-keyboard-dock fixed inset-x-0 z-30 px-4 sm:px-6 ${composerClassName}`.trim()
          : `relative z-[1] shrink-0 ${composerClassName}`.trim()
      }
      style={placement === "fixed" ? { bottom: dockBottom } : undefined}
      {...(placement === "fixed" ? { "data-composer-fixed": "1" } : {})}
    >
      <div
        className={
          placement === "fixed" ? "mx-auto w-full max-w-6xl" : undefined
        }
      >
        {aboveComposer}
        <StreamingChatComposer
          variant={composerVariant}
          value={input}
          onChange={onInputChange!}
          onSend={onSend!}
          busy={composerBusy}
          placeholder={composerPlaceholder}
          status={composerStatus}
          statusTone={composerStatusTone}
          above={composerAbove}
          leadingActions={composerLeadingActions}
          inputRef={inputRef}
        />
        {belowComposer}
      </div>
    </div>
  ) : null;

  const padBottom =
    placement === "fixed" && fixedComposerPad
      ? { paddingBottom: undefined as number | undefined }
      : undefined;
  // Parent often owns padding for fixed composers (Heal measures height).
  // When we own the fixed composer without a pad from outside, leave style alone.

  return (
    <div
      className={`relative flex min-h-0 min-w-0 flex-1 flex-col ${className}`.trim()}
      style={padBottom}
    >
      {header}
      <div
        ref={scroller}
        onScroll={onScroll}
        className={`relative flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden overflow-y-auto ${
          placement === "fixed" ? "app-keyboard-dock-pad " : ""
        }${scrollClassName}`.trim()}
        style={
          placement === "fixed" || scrollBottomPadPx > 0
            ? { paddingBottom: scrollBottomPadPx }
            : undefined
        }
      >
        {isEmpty && empty ? empty : messageList}
      </div>
      {placement === "flex" ? composer : null}
      {placement === "fixed" ? composer : null}
    </div>
  );
}
