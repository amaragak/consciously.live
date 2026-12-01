/**
 * Open the Chat “Your chats” left drawer (floating button / event).
 * Header history control removed in consciously-chat-past-chats-drawer.
 */

export const ASSISTANT_CHAT_HISTORY_OPEN_EVENT = "mm-assistant-chat-history-open";
export const ASSISTANT_CHAT_HISTORY_CHANGED_EVENT =
  "mm-assistant-chat-history-changed";

export function openAssistantChatHistorySheet(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(ASSISTANT_CHAT_HISTORY_OPEN_EVENT));
}

export function dispatchAssistantChatHistoryOpenChanged(open: boolean): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(ASSISTANT_CHAT_HISTORY_CHANGED_EVENT, { detail: open }),
  );
}
