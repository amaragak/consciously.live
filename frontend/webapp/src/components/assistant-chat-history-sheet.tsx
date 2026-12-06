/**
 * “Your chats” left drawer (consciously-chat-past-chats-drawer).
 * Replaces the bottom sheet from chat-entry-fixes.
 * Open/close motion + scrim match Create picker shells.
 */

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Search } from "lucide-react";
import { AssistantChatHealChip } from "@/components/assistant-chat-heal-chip";
import { PrimaryCreateButton } from "@/components/primary-create-button";
import {
  ASSISTANT_CHAT_HISTORY_OPEN_EVENT,
  dispatchAssistantChatHistoryOpenChanged,
} from "@/lib/assistant-chat-history-launch";
import {
  ASSISTANT_CHAT_STORE_CHANGED,
  formatAssistantChatThreadDate,
  loadAssistantChatStore,
  threadPreview,
  type AssistantChatThread,
} from "@/lib/assistant-chat-storage";
import {
  APP_OVERLAY_PANEL_MOTION_CLASS,
  APP_OVERLAY_SCRIM_CLASS,
  overlayDurationClass,
  useOverlayEnterExit,
} from "@/hooks/use-overlay-enter-exit";

type Props = {
  activeId: string | null;
  onNewChat: () => void;
  onSelect: (id: string) => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};

export function AssistantChatHistorySheet({
  activeId,
  onNewChat,
  onSelect,
  open: controlledOpen,
  onOpenChange,
}: Props) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const open = controlledOpen ?? uncontrolledOpen;
  const setOpen = (next: boolean) => {
    onOpenChange?.(next);
    if (controlledOpen === undefined) setUncontrolledOpen(next);
  };
  const { mounted, entered } = useOverlayEnterExit(open, "side");
  const motionMs = overlayDurationClass(entered, "side");
  const [query, setQuery] = useState("");
  const [threads, setThreads] = useState<AssistantChatThread[]>(() =>
    loadAssistantChatStore().threads,
  );

  useEffect(() => {
    const sync = () => setThreads(loadAssistantChatStore().threads);
    window.addEventListener(ASSISTANT_CHAT_STORE_CHANGED, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(ASSISTANT_CHAT_STORE_CHANGED, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  useEffect(() => {
    const onOpenEvt = () => setOpen(true);
    window.addEventListener(ASSISTANT_CHAT_HISTORY_OPEN_EVENT, onOpenEvt);
    return () =>
      window.removeEventListener(ASSISTANT_CHAT_HISTORY_OPEN_EVENT, onOpenEvt);
  }, []);

  useEffect(() => {
    dispatchAssistantChatHistoryOpenChanged(open);
  }, [open]);

  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  useEffect(() => {
    if (!mounted) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mounted]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const sorted = threads
      .slice()
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    if (!q) return sorted;
    return sorted.filter((t) => {
      if (t.title.toLowerCase().includes(q)) return true;
      return t.messages.some((m) => m.text.toLowerCase().includes(q));
    });
  }, [threads, query]);

  if (!mounted || typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-[160] md:hidden">
      <button
        type="button"
        aria-label="Dismiss"
        className={`absolute inset-0 cursor-pointer ${APP_OVERLAY_SCRIM_CLASS} ${motionMs} ${
          entered ? "opacity-100" : "opacity-0"
        }`}
        onClick={() => setOpen(false)}
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Your chats"
        className={`absolute inset-y-0 left-0 flex w-[min(100vw-2.5rem,20rem)] max-w-full flex-col bg-card pt-[env(safe-area-inset-top,0px)] shadow-[8px_0_32px_rgb(15_27_45_/_0.18)] ${APP_OVERLAY_PANEL_MOTION_CLASS} ${motionMs} ${
          entered ? "translate-x-0" : "-translate-x-full"
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 px-4 pb-1 pt-3.5">
          <p className="font-display text-[20px] text-foreground">Your chats</p>
          <PrimaryCreateButton
            onClick={() => {
              setOpen(false);
              onNewChat();
            }}
            className="shrink-0 !rounded-full !px-3.5 !py-2 text-[13px]"
          >
            New chat
          </PrimaryCreateButton>
        </div>

        <div className="px-4 pt-2.5">
          <label className="flex h-10 items-center gap-2 rounded-full border border-border bg-background px-3">
            <Search className="size-4 shrink-0 text-muted" aria-hidden />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search chats"
              className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted"
            />
          </label>
        </div>

        <ul className="mt-2 min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {filtered.length === 0 ? (
            <li className="px-3 py-6 text-center text-[13px] text-muted">
              {query.trim() ? "No chats match." : "No chats yet."}
            </li>
          ) : (
            filtered.map((t) => {
              const active = t.id === activeId;
              return (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      onSelect(t.id);
                    }}
                    className={`flex w-full flex-col gap-0.5 rounded-xl px-3 py-2.5 text-left ${
                      active ? "bg-accent-soft" : "hover:bg-background"
                    }`}
                  >
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="min-w-0 truncate text-[14px] font-semibold text-foreground">
                        {t.title}
                      </span>
                      <time
                        dateTime={t.updatedAt}
                        className="shrink-0 text-[11px] text-muted"
                      >
                        {formatAssistantChatThreadDate(t.updatedAt)}
                      </time>
                    </span>
                    {t.mode?.type === "heal_talk" ? (
                      <span className="mt-1">
                        <AssistantChatHealChip
                          healItemId={t.mode.healItemId}
                        />
                      </span>
                    ) : null}
                    <span className="line-clamp-1 text-[12px] text-muted">
                      {threadPreview(t) || "No messages yet"}
                    </span>
                  </button>
                </li>
              );
            })
          )}
        </ul>
      </aside>
    </div>,
    document.body,
  );
}

/* Previous bottom-sheet / right-panel history UI (consciously-chat-entry-fixes)
   — superseded by the left drawer above.

export function AssistantChatHistorySheetBottom({
  activeId,
  onNewChat,
  onSelect,
  open,
  onOpenChange,
}: Props) {
  // …bottom sheet with grabber, full-width New chat, search, list…
  return null;
}
*/
