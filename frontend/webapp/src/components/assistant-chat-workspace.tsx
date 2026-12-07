import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { AssistantChatCapabilitiesFab } from "@/components/assistant-chat-capabilities-fab";
import { AssistantChatConversation } from "@/components/assistant-chat-conversation";
import {
  ChatPanelShell,
  ChatRailPatternTile,
} from "@/components/chat-panel-shell";
import {
  clearAssistantChatRemoteSessionCache,
  markAssistantChatStorePulledThisSession,
  pullAssistantChatStoreFromCloud,
  scheduleAssistantChatCloudPush,
  wasAssistantChatStorePulledThisSession,
} from "@/lib/assistant-chat-cloud";
import {
  consumeAssistantChatPendingLaunch,
  peekAssistantChatPendingLaunch,
} from "@/lib/assistant-chat-launch";
import { AssistantChatHealChip } from "@/components/assistant-chat-heal-chip";
import { AssistantChatHistorySheet } from "@/components/assistant-chat-history-sheet";
import {
  ASSISTANT_CHAT_STORE_CHANGED,
  chatThreadHref,
  clearLegacyAssistantChatKeys,
  deleteAssistantChatThread,
  ensureChatThreadUrlSlug,
  findChatThreadByPathSlug,
  formatAssistantChatThreadDate,
  groupAssistantChatThreadsForSidebar,
  loadAssistantChatStore,
  loadSidebarCollapsed,
  pickChatEntryThread,
  renameAssistantChatThread,
  saveAssistantChatStore,
  saveSidebarCollapsed,
  threadPreview,
  type AssistantChatThread,
} from "@/lib/assistant-chat-storage";
import { collectChatThreadArtifacts } from "@/lib/assistant-chat-thread-artifacts";
import { Link } from "@/lib/spa-nav";
import {
  getMedimadeSessionJwt,
  isMedimadeSessionActive,
} from "@/lib/auth-session";
import { useAssistantChatThread } from "@/lib/use-assistant-chat-thread";
import { PrimaryCreateButton } from "@/components/primary-create-button";

function threadIdFromPath(pathname: string): string | null {
  const m = /^\/chat\/([^/]+)\/?$/.exec(pathname);
  if (!m?.[1] || m[1] === "my") return null;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return m[1];
  }
}

function IconChevron({
  className,
  dir,
}: {
  className?: string;
  dir: "left" | "right";
}) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {dir === "left" ? (
        <polyline points="15 18 9 12 15 6" />
      ) : (
        <polyline points="9 18 15 12 9 6" />
      )}
    </svg>
  );
}

export function AssistantChatWorkspace() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const routeThreadId = threadIdFromPath(pathname || "/chat");
  /* Mobile chat list page removed (consciously-chat-entry-fixes) — always compose.
  const mobileComposeChrome = Boolean(routeThreadId);
  */
  const [historyOpen, setHistoryOpen] = useState(false);

  const [storeThreads, setStoreThreads] = useState<AssistantChatThread[]>([]);
  const [collapsed, setCollapsed] = useState(false);
  const [cloudReady, setCloudReady] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const renameInputRef = useRef<HTMLInputElement | null>(null);

  const chat = useAssistantChatThread({
    threadId: routeThreadId,
    autoOpen: true,
  });

  const refreshSidebar = useCallback(() => {
    setStoreThreads(loadAssistantChatStore().threads);
  }, []);

  const newHandledRef = useRef(false);

  useEffect(() => {
    if (!chat.hydrated) return;
    const pending = consumeAssistantChatPendingLaunch();
    if (!pending) return;
    // Block the /chat “today’s chat” entry effect from racing a launched thread.
    newHandledRef.current = true;
    if (pending.kind === "life_area_ideate") {
      void chat.startLifeAreaIdeate(pending.lifeAreaId).then((id) => {
        if (!id) return;
        const ensured = ensureChatThreadUrlSlug(loadAssistantChatStore(), id);
        saveAssistantChatStore(ensured);
        const thread = ensured.threads.find((t) => t.id === id);
        if (thread) navigate(chatThreadHref(thread), { replace: true });
      });
      return;
    }
    if (pending.kind === "heal_talk") {
      void chat.startHealTalk(pending.healItemId).then((id) => {
        if (!id) return;
        const ensured = ensureChatThreadUrlSlug(loadAssistantChatStore(), id);
        saveAssistantChatStore(ensured);
        const thread = ensured.threads.find((t) => t.id === id);
        if (thread) navigate(chatThreadHref(thread), { replace: true });
      });
    }
  }, [chat.hydrated, chat.startLifeAreaIdeate, chat.startHealTalk, navigate]);

  useEffect(() => {
    clearLegacyAssistantChatKeys();
    setCollapsed(loadSidebarCollapsed());
    refreshSidebar();
  }, [refreshSidebar]);

  useEffect(() => {
    const onChange = () => refreshSidebar();
    window.addEventListener(ASSISTANT_CHAT_STORE_CHANGED, onChange);
    const onStorage = (ev: StorageEvent) => {
      if (
        ev.key !== null &&
        ev.key !== "mm_assistant_chat_store_v1" &&
        !ev.key.startsWith("mm_assistant_chat_store_v1:")
      ) {
        return;
      }
      refreshSidebar();
    };
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(ASSISTANT_CHAT_STORE_CHANGED, onChange);
      window.removeEventListener("storage", onStorage);
    };
  }, [refreshSidebar]);

  // Cloud pull once per session when signed in.
  useEffect(() => {
    const sync = () => {
      const signedIn =
        isMedimadeSessionActive() && Boolean(getMedimadeSessionJwt());
      if (!signedIn) {
        clearAssistantChatRemoteSessionCache();
        setCloudReady(true);
        refreshSidebar();
        return;
      }
      // wasPulled is keyed by session email — account switch forces a new pull.
      if (wasAssistantChatStorePulledThisSession()) {
        setCloudReady(true);
        refreshSidebar();
        return;
      }
      void pullAssistantChatStoreFromCloud()
        .then((remote) => {
          if (remote) refreshSidebar();
          else markAssistantChatStorePulledThisSession();
        })
        .catch(() => {
          markAssistantChatStorePulledThisSession();
        })
        .finally(() => setCloudReady(true));
    };
    sync();
    window.addEventListener("medimade-session-changed", sync);
    return () => window.removeEventListener("medimade-session-changed", sync);
  }, [refreshSidebar]);

  // Landing on /chat → today's chat if any, else a new chat. Never the list page.
  // ?new=1 forces a fresh thread.
  useEffect(() => {
    if (!cloudReady || !chat.hydrated) return;
    if (routeThreadId) {
      newHandledRef.current = false;
      return;
    }
    if (pathname !== "/chat" && pathname !== "/chat/") return;
    // Pending launch (Heal talk / life-area) owns this entry — don't open today's chat.
    if (peekAssistantChatPendingLaunch()) return;
    if (newHandledRef.current) return;
    newHandledRef.current = true;
    let cancelled = false;
    void (async () => {
      const forceNew =
        searchParams.get("new") === "1" || searchParams.get("new") === "true";
      const entry = forceNew
        ? null
        : pickChatEntryThread(loadAssistantChatStore());
      if (entry) {
        if (cancelled) {
          newHandledRef.current = false;
          return;
        }
        chat.selectThread(entry.id);
        const ensured = ensureChatThreadUrlSlug(
          loadAssistantChatStore(),
          entry.id,
        );
        saveAssistantChatStore(ensured);
        const thread = ensured.threads.find((t) => t.id === entry.id) ?? entry;
        navigate(chatThreadHref(thread), { replace: true });
        return;
      }
      const id = await chat.createNewThread();
      if (cancelled || !id) {
        newHandledRef.current = false;
        return;
      }
      const ensured = ensureChatThreadUrlSlug(loadAssistantChatStore(), id);
      saveAssistantChatStore(ensured);
      const thread = ensured.threads.find((t) => t.id === id);
      navigate(thread ? chatThreadHref(thread) : "/chat", { replace: true });
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cloudReady, chat.hydrated, pathname, routeThreadId, searchParams]);

  // Invalid / legacy UUID path → canonical slug or fresh chat
  useEffect(() => {
    if (!chat.hydrated || !routeThreadId) return;
    // Never spawn a blank chat while a reply is streaming — that looked like
    // the Heal talk “closed and opened New chat” mid-answer.
    if (chat.busy || chat.opening) return;
    const store = loadAssistantChatStore();
    const found = findChatThreadByPathSlug(store.threads, routeThreadId);
    if (!found) {
      // Prefer the active thread over spawning a blank chat — a miss usually
      // means a stale/partial persist dropped urlSlug (Heal talk first reply).
      const active =
        chat.activeId &&
        store.threads.find((t) => t.id === chat.activeId);
      if (active) {
        const ensured = ensureChatThreadUrlSlug(store, active.id);
        if (ensured !== store) saveAssistantChatStore(ensured);
        const thread =
          ensured.threads.find((t) => t.id === active.id) ?? active;
        navigate(chatThreadHref(thread), { replace: true });
        return;
      }
      void (async () => {
        if (chat.busy || chat.opening) return;
        const id = await chat.createNewThread();
        if (!id) {
          navigate("/chat", { replace: true });
          return;
        }
        const ensured = ensureChatThreadUrlSlug(loadAssistantChatStore(), id);
        saveAssistantChatStore(ensured);
        const thread = ensured.threads.find((t) => t.id === id);
        navigate(thread ? chatThreadHref(thread) : "/chat", { replace: true });
      })();
      return;
    }
    if (chat.activeId !== found.id) chat.selectThread(found.id);
    const ensured = ensureChatThreadUrlSlug(store, found.id);
    const thread = ensured.threads.find((t) => t.id === found.id) ?? found;
    if (ensured !== store) saveAssistantChatStore(ensured);
    const href = chatThreadHref(thread);
    if (pathname !== href) navigate(href, { replace: true });
  }, [
    chat,
    chat.hydrated,
    chat.activeId,
    chat.busy,
    chat.opening,
    routeThreadId,
    navigate,
    pathname,
  ]);

  const groups = useMemo(
    () => groupAssistantChatThreadsForSidebar(storeThreads),
    [storeThreads],
  );

  const threadArtifacts = useMemo(
    () => collectChatThreadArtifacts(chat.messages),
    [chat.messages],
  );

  /* Recent list removed from empty chat (consciously-chat-entry-fixes) — history sheet instead.
  const recentForEmpty = useMemo(
    () =>
      storeThreads
        .slice()
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .slice(0, 6),
    [storeThreads],
  );
  */

  const onNewChat = useCallback(async () => {
    const id = await chat.createNewThread();
    if (!id) return;
    const ensured = ensureChatThreadUrlSlug(loadAssistantChatStore(), id);
    saveAssistantChatStore(ensured);
    const thread = ensured.threads.find((t) => t.id === id);
    if (thread) navigate(chatThreadHref(thread));
  }, [chat, navigate]);

  const onSelect = useCallback(
    (id: string) => {
      chat.selectThread(id);
      const ensured = ensureChatThreadUrlSlug(loadAssistantChatStore(), id);
      saveAssistantChatStore(ensured);
      const thread = ensured.threads.find((t) => t.id === id);
      if (thread) navigate(chatThreadHref(thread));
    },
    [chat, navigate],
  );

  const onDelete = useCallback(
    (id: string) => {
      const next = deleteAssistantChatThread(loadAssistantChatStore(), id);
      saveAssistantChatStore(next);
      scheduleAssistantChatCloudPush(next);
      refreshSidebar();
      if (chat.activeId === id) {
        const fallback = next.activeThreadId;
        if (fallback) {
          chat.selectThread(fallback);
          const ensured = ensureChatThreadUrlSlug(next, fallback);
          saveAssistantChatStore(ensured);
          const thread = ensured.threads.find((t) => t.id === fallback);
          if (thread) navigate(chatThreadHref(thread));
        } else {
          void onNewChat();
        }
      }
    },
    [chat, onNewChat, refreshSidebar, navigate],
  );

  const beginRename = useCallback((t: AssistantChatThread) => {
    setRenamingId(t.id);
    setRenameDraft(t.title === "New chat" ? "" : t.title);
    requestAnimationFrame(() => {
      renameInputRef.current?.focus();
      renameInputRef.current?.select();
    });
  }, []);

  const commitRename = useCallback(() => {
    if (!renamingId) return;
    const next = renameAssistantChatThread(
      loadAssistantChatStore(),
      renamingId,
      renameDraft,
    );
    saveAssistantChatStore(next);
    scheduleAssistantChatCloudPush(next);
    refreshSidebar();
    setRenamingId(null);
    setRenameDraft("");
  }, [renamingId, renameDraft, refreshSidebar]);

  const toggleCollapsed = useCallback(() => {
    setCollapsed((c) => {
      const next = !c;
      saveSidebarCollapsed(next);
      return next;
    });
  }, []);

  return (
    <div className="flex min-h-0 w-full min-w-0 flex-1 overflow-hidden bg-transparent">
      <ChatPanelShell className="min-w-0 flex-1 border-r-0 max-md:max-w-none">
        <AssistantChatCapabilitiesFab />

        {/* Mobile: Claude-style past-chats control (consciously-chat-past-chats-drawer). */}
        {!historyOpen ? (
          <button
            type="button"
            aria-label="Your chats"
            title="Your chats"
            onClick={() => setHistoryOpen(true)}
            className="pointer-events-auto absolute left-3 top-1.5 z-[50] inline-flex size-10 cursor-pointer items-center justify-center rounded-full border border-border bg-card text-foreground shadow-[0_6px_18px_rgb(15_27_45_/_0.12)] md:hidden"
          >
            <span className="flex w-[14px] flex-col gap-[5px]" aria-hidden>
              <span className="h-[1.5px] w-full rounded-full bg-current" />
              <span className="h-[1.5px] w-[10px] rounded-full bg-current" />
            </span>
          </button>
        ) : null}

        <div className="relative z-[1] flex min-h-0 min-w-0 flex-1 overflow-hidden md:flex-row">
          {/* Collapsed rail (desktop) */}
          {collapsed ? (
            <aside className="relative z-[1] hidden shrink-0 flex-col items-center gap-2 overflow-hidden border-r-[0.5px] border-sidebar-border bg-surface-rail px-1.5 py-3 md:flex">
              <ChatRailPatternTile />
              <button
                type="button"
                onClick={toggleCollapsed}
                aria-label="Expand chat list"
                className="relative z-[1] flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-border bg-background text-muted hover:text-foreground"
              >
                <IconChevron dir="right" />
              </button>
              <PrimaryCreateButton
                variant="compact"
                onClick={() => void onNewChat()}
                disabled={chat.busy || chat.opening}
                aria-label="New chat"
                className="relative z-[1]"
              />
            </aside>
          ) : (
            <aside
              className="relative z-[1] hidden min-h-0 flex-col gap-3 overflow-hidden border-b-[0.5px] border-sidebar-border bg-surface-rail px-3 pb-3 pt-3 md:flex md:w-[180px] md:shrink-0 md:self-stretch md:border-b-0 md:border-r-[0.5px] lg:w-[220px] xl:w-[260px]"
            >
              {/* Mobile list (TODAY / EARLIER cards) commented out —
                  consciously-chat-entry-fixes: Chat opens a thread; history is a sheet.
              className was: mobileComposeChrome ? "max-sm:hidden" : "max-sm:h-fit …"
              */}
              <ChatRailPatternTile />
              <div className="relative z-[1] flex items-center gap-2">
                <button
                  type="button"
                  onClick={toggleCollapsed}
                  aria-label="Collapse chat list"
                  className="hidden h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-border bg-background text-muted hover:text-foreground md:flex"
                >
                  <IconChevron dir="left" />
                </button>
                <PrimaryCreateButton
                  onClick={() => void onNewChat()}
                  disabled={chat.busy || chat.opening}
                  className="min-w-0 flex-1"
                >
                  New chat
                </PrimaryCreateButton>
              </div>

              <nav className="relative z-[1] min-h-0 flex-1 space-y-5 overflow-y-auto pr-1 [scrollbar-gutter:stable]">
                {groups.length === 0 ? (
                  <p className="px-1 text-xs text-muted">No chats yet</p>
                ) : (
                  groups.map((group) => (
                    <div key={group.label}>
                      <p className="mb-1.5 px-1 text-[10px] font-semibold uppercase tracking-wide text-muted">
                        {group.label}
                      </p>
                      <ul className="space-y-1.5">
                        {group.threads.map((t) => {
                          const isActive = t.id === chat.activeId;
                          const isRenaming = renamingId === t.id;
                          const metaMuted = isActive
                            ? "text-faint"
                            : "text-muted";
                          return (
                            <li key={t.id} className="group relative">
                              {isRenaming ? (
                                <form
                                  className="rounded-xl border border-border border-l-[3px] border-l-selected bg-card px-3 py-2 shadow-sm"
                                  onSubmit={(e) => {
                                    e.preventDefault();
                                    commitRename();
                                  }}
                                >
                                  <input
                                    ref={renameInputRef}
                                    value={renameDraft}
                                    onChange={(e) =>
                                      setRenameDraft(e.target.value)
                                    }
                                    onBlur={() => commitRename()}
                                    onKeyDown={(e) => {
                                      if (e.key === "Escape") {
                                        e.preventDefault();
                                        setRenamingId(null);
                                      }
                                    }}
                                    aria-label="Chat name"
                                    placeholder="Chat name"
                                    className="w-full rounded-md border border-border bg-background px-2 py-1 text-base font-semibold outline-none ring-accent/30 focus:ring-2"
                                  />
                                </form>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => onSelect(t.id)}
                                    onDoubleClick={(e) => {
                                      e.preventDefault();
                                      beginRename(t);
                                    }}
                                    className={`w-full cursor-pointer rounded-xl border px-3 py-2.5 pr-14 text-left transition-colors ${
                                      isActive
                                        ? "border-border border-l-[3px] border-l-selected bg-card text-foreground shadow-sm"
                                        : "border-border bg-card text-foreground hover:border-accent/40 dark:bg-background"
                                    }`}
                                  >
                                    <span className="line-clamp-2 text-sm font-semibold">
                                      {t.title}
                                    </span>
                                    {t.mode?.type === "heal_talk" ? (
                                      <span className="mt-1.5 block">
                                        <AssistantChatHealChip
                                          healItemId={t.mode.healItemId}
                                        />
                                      </span>
                                    ) : null}
                                    <span className="mt-0.5 line-clamp-2 text-xs text-muted">
                                      {threadPreview(t)}
                                    </span>
                                    <div
                                      className={`mt-2 border-t pt-2 text-[10px] leading-snug ${
                                        isActive
                                          ? "border-border-subtle"
                                          : "border-border"
                                      } ${metaMuted}`}
                                    >
                                      <time dateTime={t.updatedAt}>
                                        {formatAssistantChatThreadDate(
                                          t.updatedAt,
                                        )}
                                      </time>
                                    </div>
                                  </button>
                                  <div className="absolute right-1 top-1 flex gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                                    <button
                                      type="button"
                                      aria-label={`Rename ${t.title}`}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        beginRename(t);
                                      }}
                                      className="rounded-md px-1.5 py-0.5 text-[10px] font-medium text-muted hover:bg-accent-soft/50 hover:text-foreground"
                                    >
                                      Rename
                                    </button>
                                    <button
                                      type="button"
                                      aria-label={`Delete ${t.title}`}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onDelete(t.id);
                                      }}
                                      className="rounded-md px-1.5 py-0.5 text-[10px] font-medium text-danger hover:bg-danger/10"
                                    >
                                      Delete
                                    </button>
                                  </div>
                                </>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ))
                )}
              </nav>
            </aside>
          )}

          <section className="relative z-[1] flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
            <AssistantChatConversation
              messages={chat.messages}
              input={chat.input}
              setInput={chat.setInput}
              inputDraftRef={chat.inputDraftRef}
              chatInputRef={chat.chatInputRef}
              scrollRef={chat.scrollRef}
              messagesEndRef={chat.messagesEndRef}
              isAtBottomRef={chat.isAtBottomRef}
              busy={chat.busy}
              opening={chat.opening}
              error={chat.error}
              setError={chat.setError}
              onSend={(text) => void chat.send(text)}
              onSuggestionSend={(prompt) => void chat.send(prompt)}
              onUpdateSuggestion={chat.updateSuggestion}
              mode={chat.mode}
              attachments={chat.attachments}
              onAddAttachment={chat.addAttachment}
              onRemoveAttachment={chat.removeAttachment}
              onClearHealAttachment={chat.clearThreadMode}
            />
          </section>

          <AssistantChatHistorySheet
            activeId={chat.activeId}
            open={historyOpen}
            onOpenChange={setHistoryOpen}
            onNewChat={() => void onNewChat()}
            onSelect={onSelect}
          />

          {/* Desktop “In this chat” — recycles actionResults already stored on turns. */}
          {routeThreadId && chat.messages.length > 0 ? (
            <aside className="relative z-[1] hidden min-h-0 w-[220px] shrink-0 flex-col overflow-hidden border-l-[0.5px] border-sidebar-border bg-surface-rail px-3 py-3 lg:flex xl:w-[260px]">
              <ChatRailPatternTile />
              <div className="relative z-[1]">
                <p className="font-display text-[17px] text-foreground">
                  In this chat
                </p>
                <p className="mt-1 text-[12px] leading-snug text-muted">
                  Attached context and open links. Click to open.
                </p>
              </div>
              <ul className="relative z-[1] mt-4 min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
                {threadArtifacts.length === 0 ? (
                  <li className="text-[12px] text-muted">
                    Attachments and open links will show up here.
                  </li>
                ) : (
                  threadArtifacts.map((a) => (
                    <li key={a.key}>
                      {a.href ? (
                        <Link
                          href={a.href}
                          className="block rounded-xl border border-border bg-card px-3 py-2.5 hover:border-accent/40"
                        >
                          <span className="text-[10px] font-semibold uppercase tracking-[1.2px] text-muted">
                            {a.eyebrow}
                          </span>
                          <span className="mt-0.5 block text-[13px] font-semibold text-foreground">
                            {a.title}
                          </span>
                        </Link>
                      ) : (
                        <div className="rounded-xl border border-border bg-card px-3 py-2.5">
                          <span className="text-[10px] font-semibold uppercase tracking-[1.2px] text-muted">
                            {a.eyebrow}
                          </span>
                          <span className="mt-0.5 block text-[13px] font-semibold text-foreground">
                            {a.title}
                          </span>
                        </div>
                      )}
                    </li>
                  ))
                )}
              </ul>
            </aside>
          ) : null}
        </div>
      </ChatPanelShell>
      <div
        className="journal-editor-pattern-gutter pointer-events-none hidden min-h-0 min-w-0 flex-1 md:block"
        aria-hidden
      />
    </div>
  );
}
