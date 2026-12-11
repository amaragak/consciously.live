/**
 * Shared send / session-open logic for full Chat + floating mini-chat.
 */

import { guestBlocks, isSharedGuestSession } from "@/lib/shared-guest";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { streamAssistantChat, generateAssistantChatTitle, isProvisionalAssistantChatTitle } from "@/lib/assistant-chat-api";
import { executeAssistantActions, formatActionResultsForApiThread } from "@/lib/assistant-chat-actions";
import { scheduleAssistantChatCloudPush } from "@/lib/assistant-chat-cloud";
import {
  assistantChatAttachmentThreadTitle,
  assistantChatSeedTitle,
  buildAttachmentsSystemSupplement,
} from "@/lib/assistant-chat-context";
import {
  // DISABLED — chat context scope: index is not injected; attachments only.
  // buildAssistantChatIndex,
  compressApiThreadForCost,
} from "@/lib/assistant-chat-index";
import {
  ASSISTANT_HEAL_TALK_OPEN,
  // DISABLED — mode-only heal supplement; attachments path uses buildAttachmentsSystemSupplement
  // buildHealTalkSystemSupplement,
  healTalkThreadTitle,
} from "@/lib/assistant-chat-heal";
import {
  ASSISTANT_LIFE_AREA_IDEATE_OPEN,
  // DISABLED — mode-only life-area supplement; attachments path uses buildAttachmentsSystemSupplement
  // buildLifeAreaIdeateSystemSupplement,
  lifeAreaIdeateThreadTitle,
} from "@/lib/assistant-chat-life-area";
import { parseAssistantDisplayText } from "@/lib/assistant-chat-protocol";
import {
  journalSourceChips,
  type ChatSourceRef,
  type ChatSuggestion,
} from "@/lib/assistant-chat-suggest";
import {
  ASSISTANT_CHAT_STORE_CHANGED,
  assistantChatAttachmentKey,
  findChatThreadByPathSlug,
  loadAssistantChatStore,
  newAssistantChatThread,
  normalizeAssistantChatAttachments,
  pickAssistantChatFabResumeThread,
  saveAssistantChatStore,
  threadNeedsSessionOpen,
  upsertAssistantChatThread,
  type AssistantChatApiTurn,
  type AssistantChatAttachment,
  type AssistantChatThread,
  type AssistantChatThreadMode,
  type AssistantChatUiMessage,
} from "@/lib/assistant-chat-storage";
import { sanitizeAssistantChatTitle } from "@/lib/assistant-chat-title";

/** True when the title is still the seed (item name / New chat) or a message clip. */
function titleStillAwaitingUserRename(
  title: string,
  firstUserMessage: string,
  seedTitle: string | null,
): boolean {
  const t = title.trim();
  if (!t || t === "New chat") return true;
  if (seedTitle && t === seedTitle) return true;
  return isProvisionalAssistantChatTitle(t, firstUserMessage);
}

function persistThread(thread: AssistantChatThread): void {
  const prior = loadAssistantChatStore();
  const existing = prior.threads.find((t) => t.id === thread.id);
  // Always keep urlSlug/history from the stored thread when a partial persist
  // omits them — dropping the slug made /chat/<slug> miss the thread and the
  // workspace spawned a fresh “New chat” after the first Heal talk reply.
  const merged: AssistantChatThread = existing
    ? {
        ...existing,
        ...thread,
        urlSlug: thread.urlSlug ?? existing.urlSlug,
        ...(thread.urlSlugHistory ?? existing.urlSlugHistory
          ? {
              urlSlugHistory:
                thread.urlSlugHistory ?? existing.urlSlugHistory,
            }
          : {}),
      }
    : thread;
  const store = upsertAssistantChatThread(prior, merged);
  saveAssistantChatStore(store);
  scheduleAssistantChatCloudPush(store);
}

/** Replace seed / provisional titles with a Haiku summary from the user message. */
const haikuHealAttempted = new Set<string>();

async function healProvisionalThreadTitle(
  threadId: string,
  opts?: { setTitle?: (t: string) => void; activeId?: string | null },
): Promise<void> {
  if (haikuHealAttempted.has(threadId)) return;
  const store = loadAssistantChatStore();
  const thread = store.threads.find((t) => t.id === threadId);
  if (!thread || thread.titleManual) return;
  const firstUser = thread.messages.find((m) => m.role === "user" && m.text.trim());
  if (!firstUser) return;
  const seed = assistantChatSeedTitle(thread.attachments, thread.mode);
  if (!titleStillAwaitingUserRename(thread.title, firstUser.text, seed)) return;
  haikuHealAttempted.add(threadId);
  // Titles come only from what the user wrote — never Heal background / other chats.
  const smart = await generateAssistantChatTitle(firstUser.text);
  const cleaned = smart ? sanitizeAssistantChatTitle(smart) : "";
  if (!cleaned || /^skip$/i.test(cleaned)) return;
  const latest = loadAssistantChatStore().threads.find((t) => t.id === threadId);
  if (!latest || latest.titleManual) return;
  const latestSeed = assistantChatSeedTitle(latest.attachments, latest.mode);
  if (!titleStillAwaitingUserRename(latest.title, firstUser.text, latestSeed)) {
    return;
  }
  if (opts?.activeId === threadId) opts.setTitle?.(cleaned);
  // Title only — leave urlSlug alone so /chat/… does not remount mid-stream.
  persistThread({
    ...latest,
    title: cleaned,
    updatedAt: new Date().toISOString(),
  });
  scheduleAssistantChatCloudPush(loadAssistantChatStore());
}

function resolveSystemSupplement(
  mode: AssistantChatThreadMode | undefined,
  attachments: AssistantChatAttachment[] | undefined,
): string | undefined {
  // DISABLED — chat context scope: global index is not injected.
  // Context = attachments only (+ mode seed if somehow missing from attachments).
  // const parts: string[] = [buildAssistantChatIndex()];
  // if (mode?.type === "life_area_ideate") {
  //   const life = buildLifeAreaIdeateSystemSupplement(mode.lifeAreaId);
  //   if (life) parts.push(life);
  // } else if (mode?.type === "heal_talk") {
  //   const heal = buildHealTalkSystemSupplement(mode.healItemId);
  //   if (heal) parts.push(heal);
  // }
  // return parts.filter(Boolean).join("\n\n") || undefined;

  // Prefer attachments as source of truth; if mode is set but not attached, still include.
  const merged = normalizeAssistantChatAttachments(attachments, mode);
  return buildAttachmentsSystemSupplement(merged);
}

function openingCueForMode(mode: AssistantChatThreadMode | undefined): string | null {
  if (mode?.type === "life_area_ideate") return ASSISTANT_LIFE_AREA_IDEATE_OPEN;
  if (mode?.type === "heal_talk") return ASSISTANT_HEAL_TALK_OPEN;
  // Default chat: no LLM opening — empty chrome invites the first user message.
  return null;
}

function modeWantsSessionOpen(mode: AssistantChatThreadMode | undefined): boolean {
  return mode?.type === "life_area_ideate" || mode?.type === "heal_talk";
}

export function useAssistantChatThread(opts: {
  threadId: string | null;
  /** When true, load `threadId` (full Chat). When false, FAB resume rules apply. */
  autoOpen: boolean;
}) {
  const { threadId, autoOpen } = opts;

  const [activeId, setActiveId] = useState<string | null>(threadId);
  const [messages, setMessages] = useState<AssistantChatUiMessage[]>([]);
  const [apiThread, setApiThread] = useState<AssistantChatApiTurn[]>([]);
  const [title, setTitle] = useState("New chat");
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [mode, setMode] = useState<AssistantChatThreadMode | undefined>(
    undefined,
  );
  const [attachments, setAttachments] = useState<AssistantChatAttachment[]>(
    [],
  );

  const inputDraftRef = useRef("");
  const chatInputRef = useRef<HTMLTextAreaElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const isAtBottomRef = useRef(true);
  const busyRef = useRef(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const openNonceRef = useRef(0);
  const threadMetaRef = useRef<{
    createdAt: string;
    mode?: AssistantChatThreadMode;
    attachments?: AssistantChatAttachment[];
  } | null>(null);
  const activeIdRef = useRef<string | null>(threadId);

  useEffect(() => {
    inputDraftRef.current = input;
  }, [input]);

  useEffect(() => {
    activeIdRef.current = activeId;
  }, [activeId]);

  const scrollToBottom = useCallback((force = false) => {
    const run = () => {
      if (!force && !isAtBottomRef.current) return;
      const el = scrollRef.current;
      if (el) {
        el.scrollTop = el.scrollHeight;
        isAtBottomRef.current = true;
        return;
      }
      messagesEndRef.current?.scrollIntoView({ behavior: "auto", block: "end" });
      isAtBottomRef.current = true;
    };
    // Double rAF: scroll container may not have final height on first paint
    // (FAB panel open, thread switch, markdown layout).
    requestAnimationFrame(() => {
      requestAnimationFrame(run);
    });
  }, []);

  const scrollToBottomIfPinned = useCallback(() => {
    scrollToBottom(false);
  }, [scrollToBottom]);

  useLayoutEffect(() => {
    scrollToBottomIfPinned();
  }, [messages, busy, opening, scrollToBottomIfPinned]);

  // Opening a thread (or switching) should always land on the latest message.
  useLayoutEffect(() => {
    isAtBottomRef.current = true;
    scrollToBottom(true);
  }, [activeId, scrollToBottom]);

  const loadThreadById = useCallback((id: string | null) => {
    const store = loadAssistantChatStore();
    isAtBottomRef.current = true;
    if (!id) {
      setActiveId(null);
      setMessages([]);
      setApiThread([]);
      setTitle("New chat");
      setMode(undefined);
      setAttachments([]);
      threadMetaRef.current = null;
      return null;
    }
    const thread = store.threads.find((t) => t.id === id) ?? null;
    if (!thread) {
      setActiveId(null);
      setMessages([]);
      setApiThread([]);
      setTitle("New chat");
      setMode(undefined);
      setAttachments([]);
      threadMetaRef.current = null;
      return null;
    }
    const atts = normalizeAssistantChatAttachments(
      thread.attachments,
      thread.mode,
    );
    setActiveId(thread.id);
    setMessages(thread.messages);
    setApiThread(thread.apiThread);
    setTitle(thread.title);
    setMode(thread.mode);
    setAttachments(atts);
    threadMetaRef.current = {
      createdAt: thread.createdAt,
      mode: thread.mode,
      attachments: atts,
    };
    void healProvisionalThreadTitle(thread.id, {
      setTitle,
      activeId: thread.id,
    });
    return thread;
  }, []);

  const runSessionOpen = useCallback(
    async (thread: AssistantChatThread) => {
      // Shared guest: no model call on its own — the guest sheet only opens on a tap.
      if (isSharedGuestSession()) return;
      const cue = openingCueForMode(thread.mode);
      if (!cue) return;

      const nonce = ++openNonceRef.current;
      setOpening(true);
      setError(null);

      const history: AssistantChatApiTurn[] = [
        { role: "user", content: cue },
      ];
      const systemSupplement = resolveSystemSupplement(
        thread.mode,
        thread.attachments,
      );

      let assistantStarted = false;
      let acc = "";

      try {
        const raw = await streamAssistantChat(
          {
            messages: history,
            ...(systemSupplement ? { systemSupplement } : {}),
          },
          (chunk) => {
            if (nonce !== openNonceRef.current) return;
            if (activeIdRef.current !== thread.id) return;
            acc += chunk;
            const { text } = parseAssistantDisplayText(acc);
            if (!assistantStarted) {
              assistantStarted = true;
              setMessages([{ role: "assistant", text }]);
            } else {
              setMessages([{ role: "assistant", text }]);
            }
            scrollToBottomIfPinned();
          },
        );

        if (nonce !== openNonceRef.current) return;
        if (activeIdRef.current !== thread.id) return;

        const parsed = parseAssistantDisplayText(raw);
        const nextApi: AssistantChatApiTurn[] = [
          { role: "user", content: cue },
          { role: "assistant", content: raw },
        ];
        const nextMessages: AssistantChatUiMessage[] = [
          { role: "assistant", text: parsed.text },
        ];
        setApiThread(nextApi);
        setMessages(nextMessages);

        const saved: AssistantChatThread = {
          ...thread,
          updatedAt: new Date().toISOString(),
          messages: nextMessages,
          apiThread: nextApi,
        };
        persistThread(saved);
      } catch (e) {
        if (nonce !== openNonceRef.current) return;
        if (activeIdRef.current !== thread.id) return;
        const msg = e instanceof Error ? e.message : "Could not open chat";
        setError(msg);
      } finally {
        if (nonce === openNonceRef.current) {
          setOpening(false);
          requestAnimationFrame(() => chatInputRef.current?.focus());
        }
      }
    },
    [scrollToBottomIfPinned],
  );

  const ensureThreadAndMaybeOpen = useCallback(async () => {
    let store = loadAssistantChatStore();
    let id: string | null | undefined;
    let thread: AssistantChatThread | undefined;

    if (!autoOpen) {
      // FAB: only resume a thread with recent activity (and not create-excluded).
      const resume = pickAssistantChatFabResumeThread(store);
      thread = resume ?? undefined;
      id = resume?.id;
    } else if (threadId) {
      thread = findChatThreadByPathSlug(store.threads, threadId) ?? undefined;
      id = thread?.id;
    } else {
      // Full Chat at /chat with no id — workspace creates a fresh thread.
      // Do not resume the last active chat.
      setHydrated(true);
      loadThreadById(null);
      return;
    }

    if (!thread && autoOpen && threadId) {
      // Invalid id — hydrate empty; workspace redirects.
      setHydrated(true);
      loadThreadById(null);
      return;
    }

    if (!thread || !id) {
      setHydrated(true);
      loadThreadById(null);
      return;
    }

    loadThreadById(id);
    setHydrated(true);

    if (modeWantsSessionOpen(thread.mode) && threadNeedsSessionOpen(thread)) {
      await runSessionOpen(thread);
    }
  }, [threadId, autoOpen, loadThreadById, runSessionOpen]);

  useEffect(() => {
    void ensureThreadAndMaybeOpen();
  }, [ensureThreadAndMaybeOpen]);

  // Account switch: drop in-memory thread so we never show another user's chat.
  useEffect(() => {
    const onSession = () => {
      openNonceRef.current += 1;
      busyRef.current = false;
      setBusy(false);
      setOpening(false);
      setError(null);
      setInput("");
      const id = activeIdRef.current;
      const store = loadAssistantChatStore();
      if (id && store.threads.some((t) => t.id === id)) {
        loadThreadById(id);
      } else {
        loadThreadById(null);
      }
    };
    window.addEventListener("medimade-session-changed", onSession);
    return () => window.removeEventListener("medimade-session-changed", onSession);
  }, [loadThreadById]);

  useEffect(() => {
    const onStore = () => {
      const id = activeIdRef.current;
      if (!id || busyRef.current || opening) return;
      const store = loadAssistantChatStore();
      const thread = store.threads.find((t) => t.id === id);
      if (!thread) return;
      // Don't clobber in-flight local edits while typing; only sync if idle.
      if (inputDraftRef.current.trim()) return;
      setMessages(thread.messages);
      setApiThread(thread.apiThread);
      setTitle(thread.title);
      setMode(thread.mode);
      const atts = normalizeAssistantChatAttachments(
        thread.attachments,
        thread.mode,
      );
      setAttachments(atts);
    };
    window.addEventListener(ASSISTANT_CHAT_STORE_CHANGED, onStore);
    return () => window.removeEventListener(ASSISTANT_CHAT_STORE_CHANGED, onStore);
  }, [opening]);

  const createNewThread = useCallback(async () => {
    if (busyRef.current) return null;
    openNonceRef.current += 1;
    setOpening(false);
    const prior = loadAssistantChatStore();
    const thread = newAssistantChatThread(new Date(), {
      siblings: prior.threads,
    });
    let store = upsertAssistantChatThread(prior, thread);
    // Avoid stacking blank “New chat” rows from repeated /chat entries.
    store = {
      ...store,
      threads: store.threads.filter(
        (t) =>
          t.id === thread.id ||
          t.messages.length > 0 ||
          Boolean(t.mode) ||
          (t.attachments?.length ?? 0) > 0 ||
          t.titleManual === true ||
          t.title.trim() !== "New chat",
      ),
    };
    saveAssistantChatStore(store);
    scheduleAssistantChatCloudPush(store);
    setActiveId(thread.id);
    setMessages([]);
    setApiThread([]);
    setTitle("New chat");
    setError(null);
    setInput("");
    setMode(thread.mode);
    setAttachments([]);
    threadMetaRef.current = {
      createdAt: thread.createdAt,
      mode: thread.mode,
      attachments: [],
    };
    requestAnimationFrame(() => chatInputRef.current?.focus());
    return thread.id;
  }, []);

  const startLifeAreaIdeate = useCallback(
    async (lifeAreaId: string) => {
      if (busyRef.current) return null;
      openNonceRef.current += 1;
      const mode: AssistantChatThreadMode = {
        type: "life_area_ideate",
        lifeAreaId,
      };
      const seedAttachments: AssistantChatAttachment[] = [
        { kind: "life_area", id: lifeAreaId },
      ];
      const prior = loadAssistantChatStore();
      const thread = newAssistantChatThread(new Date(), {
        title: lifeAreaIdeateThreadTitle(lifeAreaId),
        mode,
        attachments: seedAttachments,
        siblings: prior.threads,
      });
      const store = upsertAssistantChatThread(prior, thread);
      saveAssistantChatStore(store);
      scheduleAssistantChatCloudPush(store);
      setActiveId(thread.id);
      setMessages([]);
      setApiThread([]);
      setTitle(thread.title);
      setError(null);
      setInput("");
      setMode(mode);
      setAttachments(thread.attachments ?? seedAttachments);
      threadMetaRef.current = {
        createdAt: thread.createdAt,
        mode,
        attachments: thread.attachments ?? seedAttachments,
      };
      await runSessionOpen(thread);
      return thread.id;
    },
    [runSessionOpen],
  );

  const startHealTalk = useCallback(
    async (healItemId: string) => {
      if (busyRef.current) return null;
      openNonceRef.current += 1;
      const mode: AssistantChatThreadMode = {
        type: "heal_talk",
        healItemId,
      };
      const seedAttachments: AssistantChatAttachment[] = [
        { kind: "heal", id: healItemId },
      ];
      const prior = loadAssistantChatStore();
      // Seed with the Heal item name; Haiku retitles from the user's words later.
      const seedTitle = healTalkThreadTitle(healItemId);
      const thread = newAssistantChatThread(new Date(), {
        title: seedTitle,
        mode,
        attachments: seedAttachments,
        siblings: prior.threads,
      });
      const store = upsertAssistantChatThread(prior, thread);
      saveAssistantChatStore(store);
      scheduleAssistantChatCloudPush(store);
      setActiveId(thread.id);
      setMessages([]);
      setApiThread([]);
      setTitle(seedTitle);
      setError(null);
      setInput("");
      setMode(mode);
      setAttachments(thread.attachments ?? seedAttachments);
      threadMetaRef.current = {
        createdAt: thread.createdAt,
        mode,
        attachments: thread.attachments ?? seedAttachments,
      };
      await runSessionOpen(thread);
      return thread.id;
    },
    [runSessionOpen],
  );

  /**
   * Drop mode (+ matching heal/life_area attachment) → plain chat.
   * Kept in sync with removeAttachment for mode-sourced chips.
   */
  const clearThreadMode = useCallback(() => {
    const id = activeIdRef.current;
    if (!id) return;
    const existing = loadAssistantChatStore().threads.find((t) => t.id === id);
    if (!existing?.mode && !(existing?.attachments?.length)) return;
    const modeDrop = existing.mode;
    let nextAtts = normalizeAssistantChatAttachments(
      existing.attachments,
      undefined,
    );
    if (modeDrop?.type === "heal_talk") {
      nextAtts = nextAtts.filter(
        (a) => !(a.kind === "heal" && a.id === modeDrop.healItemId),
      );
    } else if (modeDrop?.type === "life_area_ideate") {
      nextAtts = nextAtts.filter(
        (a) =>
          !(a.kind === "life_area" && a.id === modeDrop.lifeAreaId),
      );
    }
    const { mode: _drop, attachments: _a, ...rest } = existing;
    void _drop;
    void _a;
    persistThread({
      ...rest,
      updatedAt: new Date().toISOString(),
      ...(nextAtts.length ? { attachments: nextAtts } : {}),
    });
    setMode(undefined);
    setAttachments(nextAtts);
    threadMetaRef.current = {
      createdAt: existing.createdAt,
      mode: undefined,
      attachments: nextAtts,
    };
  }, []);

  const addAttachment = useCallback((att: AssistantChatAttachment) => {
    const id = activeIdRef.current;
    if (!id) {
      // Ensure a thread exists so the chip can persist.
      const prior = loadAssistantChatStore();
      const seedTitle = assistantChatAttachmentThreadTitle(att);
      const thread = newAssistantChatThread(new Date(), {
        title: seedTitle,
        attachments: [att],
        siblings: prior.threads,
      });
      const store = upsertAssistantChatThread(prior, thread);
      saveAssistantChatStore(store);
      scheduleAssistantChatCloudPush(store);
      setActiveId(thread.id);
      setMessages([]);
      setApiThread([]);
      setTitle(thread.title);
      setMode(thread.mode);
      const atts = thread.attachments ?? [att];
      setAttachments(atts);
      threadMetaRef.current = {
        createdAt: thread.createdAt,
        mode: thread.mode,
        attachments: atts,
      };
      return;
    }
    const existing = loadAssistantChatStore().threads.find((t) => t.id === id);
    if (!existing) return;
    const prevAtts = existing.attachments ?? [];
    const nextAtts = normalizeAssistantChatAttachments(
      [...prevAtts, att],
      existing.mode,
    );
    if (
      nextAtts.length === prevAtts.length &&
      nextAtts.every(
        (a, i) =>
          assistantChatAttachmentKey(a) ===
          assistantChatAttachmentKey(prevAtts[i]!),
      )
    ) {
      return;
    }
    const hasUserMsg = existing.messages.some(
      (m) => m.role === "user" && m.text.trim(),
    );
    const canSeedTitle =
      !existing.titleManual &&
      !hasUserMsg &&
      (!existing.title.trim() || existing.title.trim() === "New chat");
    const nextTitle = canSeedTitle
      ? assistantChatAttachmentThreadTitle(att)
      : existing.title;
    persistThread({
      ...existing,
      title: nextTitle,
      attachments: nextAtts,
      updatedAt: new Date().toISOString(),
    });
    if (canSeedTitle) setTitle(nextTitle);
    setAttachments(nextAtts);
    threadMetaRef.current = {
      createdAt: existing.createdAt,
      mode: existing.mode,
      attachments: nextAtts,
    };
  }, []);

  const removeAttachment = useCallback((att: AssistantChatAttachment) => {
    const id = activeIdRef.current;
    if (!id) return;
    const existing = loadAssistantChatStore().threads.find((t) => t.id === id);
    if (!existing) return;
    const key = assistantChatAttachmentKey(att);
    const nextAtts = normalizeAssistantChatAttachments(
      (existing.attachments ?? []).filter(
        (a) => assistantChatAttachmentKey(a) !== key,
      ),
      undefined,
    );
    let nextMode = existing.mode;
    if (
      nextMode?.type === "heal_talk" &&
      att.kind === "heal" &&
      att.id === nextMode.healItemId
    ) {
      nextMode = undefined;
    } else if (
      nextMode?.type === "life_area_ideate" &&
      att.kind === "life_area" &&
      att.id === nextMode.lifeAreaId
    ) {
      nextMode = undefined;
    }
    // Re-seed mode attachment if mode still set and we only removed something else.
    const finalAtts = normalizeAssistantChatAttachments(nextAtts, nextMode);
    const { mode: _m, attachments: _a, ...rest } = existing;
    void _m;
    void _a;
    persistThread({
      ...rest,
      updatedAt: new Date().toISOString(),
      ...(nextMode ? { mode: nextMode } : {}),
      ...(finalAtts.length ? { attachments: finalAtts } : {}),
    });
    setMode(nextMode);
    setAttachments(finalAtts);
    threadMetaRef.current = {
      createdAt: existing.createdAt,
      mode: nextMode,
      attachments: finalAtts,
    };
  }, []);

  const selectThread = useCallback(
    (id: string) => {
      if (busyRef.current) return;
      openNonceRef.current += 1;
      setOpening(false);
      setBusy(false);
      busyRef.current = false;
      setError(null);
      setInput("");
      const thread = loadThreadById(id);
      if (modeWantsSessionOpen(thread?.mode) && thread && threadNeedsSessionOpen(thread)) {
        void runSessionOpen(thread);
      }
      const store = loadAssistantChatStore();
      saveAssistantChatStore({ ...store, activeThreadId: id });
      scheduleAssistantChatCloudPush({ ...store, activeThreadId: id });
    },
    [loadThreadById, runSessionOpen],
  );

  const send = useCallback(async (overrideText?: string) => {
    const trimmed = (overrideText ?? inputDraftRef.current ?? input).trim();
    if (!trimmed || busyRef.current || opening) return;
    // Shared guest: chat is an AI call — open the sign-up sheet instead.
    if (guestBlocks("chat")) return;

    let id = activeIdRef.current;
    let createdAt = threadMetaRef.current?.createdAt;
    let mode = threadMetaRef.current?.mode;
    let threadAttachments =
      threadMetaRef.current?.attachments ?? ([] as AssistantChatAttachment[]);
    let priorMessages: AssistantChatUiMessage[] = messages;
    let priorApi: AssistantChatApiTurn[] = apiThread;

    if (!id) {
      const prior = loadAssistantChatStore();
      const thread = newAssistantChatThread(new Date(), {
        siblings: prior.threads,
      });
      const store = upsertAssistantChatThread(prior, thread);
      saveAssistantChatStore(store);
      scheduleAssistantChatCloudPush();
      id = thread.id;
      createdAt = thread.createdAt;
      mode = thread.mode;
      threadAttachments = thread.attachments ?? [];
      priorMessages = [];
      priorApi = [];
      setActiveId(id);
      setAttachments(threadAttachments);
      threadMetaRef.current = {
        createdAt,
        mode,
        attachments: threadAttachments,
      };
      setApiThread([]);
      setMessages([]);
    } else {
      // Prefer persisted thread as source of truth (avoids stale React state).
      const existing = loadAssistantChatStore().threads.find((t) => t.id === id);
      if (existing) {
        priorMessages = existing.messages;
        priorApi = existing.apiThread;
        createdAt = existing.createdAt;
        mode = existing.mode ?? mode;
        threadAttachments = normalizeAssistantChatAttachments(
          existing.attachments,
          existing.mode,
        );
        threadMetaRef.current = {
          createdAt: existing.createdAt,
          mode: existing.mode,
          attachments: threadAttachments,
        };
      }
    }

    if (!mode) {
      const existing = loadAssistantChatStore().threads.find((t) => t.id === id);
      mode = existing?.mode;
      if (existing) {
        threadAttachments = normalizeAssistantChatAttachments(
          existing.attachments,
          existing.mode,
        );
        threadMetaRef.current = {
          createdAt: existing.createdAt,
          mode: existing.mode,
          attachments: threadAttachments,
        };
        createdAt = existing.createdAt;
      }
    }

    busyRef.current = true;
    setBusy(true);
    setError(null);
    setInput("");
    inputDraftRef.current = "";

    const history: AssistantChatApiTurn[] = [
      ...priorApi,
      { role: "user", content: trimmed },
    ];

    const userMsg: AssistantChatUiMessage = { role: "user", text: trimmed };
    const messagesAfterUser = [...priorMessages, userMsg];
    setMessages(messagesAfterUser);
    setApiThread(history);

    // Persist immediately so a refresh / navigation cannot lose the turn.
    const existingMid = loadAssistantChatStore().threads.find((t) => t.id === id);
    const titleManual = existingMid?.titleManual === true;
    const isFirstUserTurn = !priorMessages.some(
      (m) => m.role === "user" && m.text.trim(),
    );
    // Keep seed title (item name / “New chat”) until Haiku renames from the user.
    const seedTitle =
      assistantChatSeedTitle(threadAttachments, mode) ||
      (mode?.type === "heal_talk"
        ? healTalkThreadTitle(mode.healItemId)
        : mode?.type === "life_area_ideate"
          ? lifeAreaIdeateThreadTitle(mode.lifeAreaId)
          : null);
    const midTitle = titleManual
      ? existingMid!.title
      : existingMid?.title?.trim() && existingMid.title.trim() !== "New chat"
        ? existingMid.title
        : seedTitle || "New chat";
    if (!titleManual) setTitle(midTitle);
    persistThread({
      id,
      createdAt: createdAt ?? new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      title: midTitle,
      ...(titleManual ? { titleManual: true } : {}),
      ...(existingMid?.excludeFromFabResume
        ? { excludeFromFabResume: true }
        : {}),
      messages: messagesAfterUser,
      apiThread: history,
      ...(mode ? { mode } : {}),
      ...(threadAttachments.length ? { attachments: threadAttachments } : {}),
    });

    // Haiku titles from the user's words only. Unclear/crude → SKIP → keep seed.
    const shouldHaikuTitle = isFirstUserTurn && !titleManual;
    const titlePromise: Promise<string | null> = shouldHaikuTitle
      ? generateAssistantChatTitle(trimmed)
          .then((smart) => {
            const cleaned = smart ? sanitizeAssistantChatTitle(smart) : "";
            if (!cleaned || /^skip$/i.test(cleaned)) return null;
            // Live-update breadcrumb/sidebar as soon as Haiku returns.
            // Keep urlSlug stable — rewriting it remounted /chat mid-stream.
            const store = loadAssistantChatStore();
            const thread = store.threads.find((t) => t.id === id);
            if (thread && !thread.titleManual) {
              if (activeIdRef.current === id) setTitle(cleaned);
              persistThread({
                ...thread,
                title: cleaned,
                updatedAt: new Date().toISOString(),
              });
            }
            return cleaned;
          })
          .catch(() => null)
      : Promise.resolve(null);

    let assistantStarted = false;
    let acc = "";
    let messageUsage: AssistantChatUiMessage["usage"];
    const systemSupplement = resolveSystemSupplement(mode, threadAttachments);
    const sendThreadId = id;

    try {
      const raw = await streamAssistantChat(
        {
          messages: compressApiThreadForCost(history),
          ...(systemSupplement ? { systemSupplement } : {}),
        },
        (chunk) => {
          if (activeIdRef.current !== sendThreadId) return;
          acc += chunk;
          const { text } = parseAssistantDisplayText(acc);
          if (!assistantStarted) {
            assistantStarted = true;
            setMessages((prev) => [...prev, { role: "assistant", text }]);
          } else {
            setMessages((prev) => {
              const next = [...prev];
              const last = next[next.length - 1];
              if (last?.role === "assistant") {
                next[next.length - 1] = { ...last, text };
              }
              return next;
            });
          }
          scrollToBottomIfPinned();
        },
        (usage) => {
          messageUsage = {
            inputTokens: usage.inputTokens,
            outputTokens: usage.outputTokens,
            cacheReadTokens: usage.cacheReadTokens,
            cacheCreationTokens: usage.cacheCreationTokens,
            model: usage.model ?? undefined,
          };
        },
      );

      const parsed = parseAssistantDisplayText(raw);
      let actionResults: AssistantChatUiMessage["actionResults"];
      let sources: ChatSourceRef[] | undefined;
      let suggestions: ChatSuggestion[] | undefined;
      let apiAssistantContent = raw;
      try {
        // One suggestion kind per chat: drop duplicate propose_* of same kind.
        const seenKinds = new Set<string>();
        const priorKinds = new Set(
          messagesAfterUser
            .filter((m) => m.role === "assistant")
            .flatMap((m) => m.suggestions ?? [])
            .map((s) => s.kind),
        );
        const filteredActions = parsed.actions.filter((a) => {
          if (!a.name.startsWith("propose_")) return true;
          const kind = a.name.replace("propose_", "");
          if (priorKinds.has(kind as ChatSuggestion["kind"])) return false;
          if (seenKinds.has(kind)) return false;
          seenKinds.add(kind);
          return true;
        });
        const results = await executeAssistantActions(filteredActions, {
          maxTools: 1,
        });
        actionResults = results
          .filter((r) => !r.suggestion)
          .map((r) => ({
            label: r.label,
            detail: r.detail,
            href: r.href,
            linkLabel: r.linkLabel,
            ok: r.ok,
            ...(r.items?.length ? { items: r.items } : {}),
            ...(r.sources?.length ? { sources: r.sources } : {}),
          }));
        const sug = results
          .map((r) => r.suggestion)
          .filter((s): s is ChatSuggestion => Boolean(s));
        suggestions = sug.length ? sug : undefined;
        const srcMap = new Map<string, ChatSourceRef>();
        for (const r of results) {
          for (const s of r.sources ?? []) srcMap.set(`${s.kind}:${s.id}`, s);
          if (r.suggestion) {
            for (const s of journalSourceChips(r.suggestion.basedOnJournalIds)) {
              srcMap.set(`${s.kind}:${s.id}`, s);
            }
          }
        }
        sources = srcMap.size ? [...srcMap.values()] : undefined;
        const resultCtx = formatActionResultsForApiThread(results);
        if (resultCtx) {
          apiAssistantContent = `${raw.trimEnd()}\n\n${resultCtx}`;
        }
      } catch {
        actionResults = undefined;
      }

      const handedOffToCreate = parsed.actions.some(
        (a) =>
          // DISABLED — chat context scope part 1
          // a.name === "create_meditation" ||
          a.name === "navigate_create_by_type" ||
          a.name === "navigate_create_from_journal" ||
          a.name === "navigate_create_from_idea",
      );

      const nextApi: AssistantChatApiTurn[] = [
        ...history,
        { role: "assistant", content: apiAssistantContent },
      ];
      const nextMessages: AssistantChatUiMessage[] = [
        ...messagesAfterUser,
        {
          role: "assistant",
          text: parsed.text,
          ...(actionResults?.length ? { actionResults } : {}),
          ...(sources?.length ? { sources } : {}),
          ...(suggestions?.length ? { suggestions } : {}),
          ...(messageUsage ? { usage: messageUsage } : {}),
        },
      ];

      if (activeIdRef.current === sendThreadId) {
        setMessages(nextMessages);
        setApiThread(nextApi);
      }

      const existing = loadAssistantChatStore().threads.find(
        (t) => t.id === sendThreadId,
      );
      const manual = existing?.titleManual === true;
      const excludeFromFabResume =
        existing?.excludeFromFabResume === true || handedOffToCreate;

      const haikuTitle = shouldHaikuTitle ? await titlePromise : null;
      const storedTitle =
        loadAssistantChatStore().threads.find((t) => t.id === sendThreadId)
          ?.title ?? existing?.title;
      const nextTitle = manual
        ? (storedTitle ?? existing!.title)
        : haikuTitle || storedTitle || midTitle || "New chat";
      if (activeIdRef.current === sendThreadId) setTitle(nextTitle);

      // Always persist for this send's thread — even if UI moved to another chat.
      persistThread({
        id: sendThreadId,
        createdAt: createdAt ?? new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        title: nextTitle,
        ...(manual ? { titleManual: true } : {}),
        ...(excludeFromFabResume ? { excludeFromFabResume: true } : {}),
        messages: nextMessages,
        apiThread: nextApi,
        ...(mode ? { mode } : {}),
        ...(threadAttachments.length
          ? { attachments: threadAttachments }
          : {}),
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Could not reach assistant";
      if (activeIdRef.current === sendThreadId) {
        setError(msg);
        setMessages((prev) => [
          ...prev,
          { role: "assistant", text: `Sorry — ${msg}` },
        ]);
      }
      // Keep the user turn that was already persisted. Still try to land Haiku title.
      if (shouldHaikuTitle) {
        const haikuTitle = await titlePromise;
        if (haikuTitle) {
          const thread = loadAssistantChatStore().threads.find(
            (t) => t.id === sendThreadId,
          );
          if (thread && !thread.titleManual) {
            if (activeIdRef.current === sendThreadId) setTitle(haikuTitle);
            persistThread({
              ...thread,
              title: haikuTitle,
              updatedAt: new Date().toISOString(),
            });
          }
        }
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
      requestAnimationFrame(() => chatInputRef.current?.focus());
    }
  }, [input, messages, apiThread, opening, scrollToBottomIfPinned]);

  const updateSuggestion = useCallback(
    (messageIndex: number, suggestion: ChatSuggestion) => {
      setMessages((prev) => {
        const next = prev.map((msg, i) => {
          if (i !== messageIndex || msg.role !== "assistant") return msg;
          const suggestions = (msg.suggestions ?? []).map((s) =>
            s.id === suggestion.id ? suggestion : s,
          );
          return { ...msg, suggestions };
        });
        const id = activeIdRef.current;
        if (id) {
          const existing = loadAssistantChatStore().threads.find((t) => t.id === id);
          if (existing) {
            persistThread({
              ...existing,
              messages: next,
              updatedAt: new Date().toISOString(),
            });
          }
        }
        return next;
      });
    },
    [],
  );

  return {
    hydrated,
    activeId,
    title,
    messages,
    input,
    setInput,
    inputDraftRef,
    chatInputRef,
    messagesEndRef,
    isAtBottomRef,
    scrollRef,
    scrollToBottom,
    busy,
    opening,
    error,
    setError,
    send,
    updateSuggestion,
    createNewThread,
    startLifeAreaIdeate,
    startHealTalk,
    clearThreadMode,
    mode,
    attachments,
    addAttachment,
    removeAttachment,
    selectThread,
    loadThreadById,
  };
}
