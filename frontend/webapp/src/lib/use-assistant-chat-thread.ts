/**
 * Shared send / session-open logic for full Chat + floating mini-chat.
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { streamAssistantChat, generateAssistantChatTitle, isProvisionalAssistantChatTitle } from "@/lib/assistant-chat-api";
import { executeAssistantActions, formatActionResultsForApiThread } from "@/lib/assistant-chat-actions";
import { scheduleAssistantChatCloudPush } from "@/lib/assistant-chat-cloud";
import {
  buildAssistantChatIndex,
  compressApiThreadForCost,
} from "@/lib/assistant-chat-index";
import {
  ASSISTANT_HEAL_TALK_OPEN,
  buildHealTalkSystemSupplement,
  healTalkThreadTitle,
} from "@/lib/assistant-chat-heal";
import {
  ASSISTANT_LIFE_AREA_IDEATE_OPEN,
  buildLifeAreaIdeateSystemSupplement,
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
  deriveAssistantChatTitle,
  ensureChatThreadUrlSlug,
  findChatThreadByPathSlug,
  loadAssistantChatStore,
  newAssistantChatThread,
  pickAssistantChatFabResumeThread,
  saveAssistantChatStore,
  threadNeedsSessionOpen,
  upsertAssistantChatThread,
  type AssistantChatApiTurn,
  type AssistantChatThread,
  type AssistantChatThreadMode,
  type AssistantChatUiMessage,
} from "@/lib/assistant-chat-storage";
import { sanitizeAssistantChatTitle } from "@/lib/assistant-chat-title";

function persistThread(thread: AssistantChatThread): void {
  const store = upsertAssistantChatThread(loadAssistantChatStore(), thread);
  saveAssistantChatStore(store);
  scheduleAssistantChatCloudPush(store);
}

/** Replace leftover first-message titles with a Haiku summary (once per thread). */
const haikuHealAttempted = new Set<string>();

async function healProvisionalThreadTitle(
  threadId: string,
  opts?: { setTitle?: (t: string) => void; activeId?: string | null },
): Promise<void> {
  if (haikuHealAttempted.has(threadId)) return;
  const store = loadAssistantChatStore();
  const thread = store.threads.find((t) => t.id === threadId);
  if (!thread || thread.titleManual) return;
  if (thread.mode?.type === "life_area_ideate") return;
  const firstUser = thread.messages.find((m) => m.role === "user" && m.text.trim());
  if (!firstUser) return;
  if (!isProvisionalAssistantChatTitle(thread.title, firstUser.text)) return;
  haikuHealAttempted.add(threadId);
  const smart = await generateAssistantChatTitle(firstUser.text);
  const cleaned = smart ? sanitizeAssistantChatTitle(smart) : "";
  if (!cleaned) return;
  const latest = loadAssistantChatStore().threads.find((t) => t.id === threadId);
  if (!latest || latest.titleManual) return;
  if (!isProvisionalAssistantChatTitle(latest.title, firstUser.text)) return;
  if (opts?.activeId === threadId) opts.setTitle?.(cleaned);
  persistThread({
    ...latest,
    title: cleaned,
    updatedAt: new Date().toISOString(),
  });
  const withSlug = ensureChatThreadUrlSlug(loadAssistantChatStore(), threadId);
  saveAssistantChatStore(withSlug);
  scheduleAssistantChatCloudPush(withSlug);
}

function resolveSystemSupplement(
  mode: AssistantChatThreadMode | undefined,
): string | undefined {
  const parts: string[] = [buildAssistantChatIndex()];
  if (mode?.type === "life_area_ideate") {
    const life = buildLifeAreaIdeateSystemSupplement(mode.lifeAreaId);
    if (life) parts.push(life);
  } else if (mode?.type === "heal_talk") {
    const heal = buildHealTalkSystemSupplement(mode.healItemId);
    if (heal) parts.push(heal);
  }
  return parts.filter(Boolean).join("\n\n") || undefined;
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
      threadMetaRef.current = null;
      return null;
    }
    setActiveId(thread.id);
    setMessages(thread.messages);
    setApiThread(thread.apiThread);
    setTitle(thread.title);
    setMode(thread.mode);
    threadMetaRef.current = {
      createdAt: thread.createdAt,
      mode: thread.mode,
    };
    void healProvisionalThreadTitle(thread.id, {
      setTitle,
      activeId: thread.id,
    });
    return thread;
  }, []);

  const runSessionOpen = useCallback(
    async (thread: AssistantChatThread) => {
      const cue = openingCueForMode(thread.mode);
      if (!cue) return;

      const nonce = ++openNonceRef.current;
      setOpening(true);
      setError(null);

      const history: AssistantChatApiTurn[] = [
        { role: "user", content: cue },
      ];
      const systemSupplement = resolveSystemSupplement(thread.mode);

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
    threadMetaRef.current = { createdAt: thread.createdAt, mode: thread.mode };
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
      const prior = loadAssistantChatStore();
      const thread = newAssistantChatThread(new Date(), {
        title: lifeAreaIdeateThreadTitle(lifeAreaId),
        mode,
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
      threadMetaRef.current = { createdAt: thread.createdAt, mode };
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
      const prior = loadAssistantChatStore();
      const thread = newAssistantChatThread(new Date(), {
        title: healTalkThreadTitle(healItemId),
        mode,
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
      threadMetaRef.current = { createdAt: thread.createdAt, mode };
      await runSessionOpen(thread);
      return thread.id;
    },
    [runSessionOpen],
  );

  /** Drop heal attachment before the first user turn → plain chat. */
  const clearThreadMode = useCallback(() => {
    const id = activeIdRef.current;
    if (!id) return;
    const existing = loadAssistantChatStore().threads.find((t) => t.id === id);
    if (!existing?.mode) return;
    const { mode: _drop, ...rest } = existing;
    void _drop;
    persistThread({
      ...rest,
      updatedAt: new Date().toISOString(),
    });
    setMode(undefined);
    threadMetaRef.current = {
      createdAt: existing.createdAt,
      mode: undefined,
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

    let id = activeIdRef.current;
    let createdAt = threadMetaRef.current?.createdAt;
    let mode = threadMetaRef.current?.mode;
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
      priorMessages = [];
      priorApi = [];
      setActiveId(id);
      threadMetaRef.current = { createdAt, mode };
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
        threadMetaRef.current = {
          createdAt: existing.createdAt,
          mode: existing.mode,
        };
      }
    }

    if (!mode) {
      const existing = loadAssistantChatStore().threads.find((t) => t.id === id);
      mode = existing?.mode;
      if (existing) {
        threadMetaRef.current = {
          createdAt: existing.createdAt,
          mode: existing.mode,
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
    const midTitle = titleManual
      ? existingMid!.title
      : mode?.type === "life_area_ideate"
        ? lifeAreaIdeateThreadTitle(mode.lifeAreaId)
        : mode?.type === "heal_talk"
          ? // Keep Talk · name until Haiku returns (titled from conversation).
            existingMid?.title || healTalkThreadTitle(mode.healItemId)
          : deriveAssistantChatTitle(messagesAfterUser) || "New chat";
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
    });

    // Start Haiku title in parallel with the stream — await before final persist
    // so we never leave the first-message provisional title stuck.
    // heal_talk: allow Haiku (titled from conversation as usual).
    const shouldHaikuTitle =
      isFirstUserTurn &&
      !titleManual &&
      mode?.type !== "life_area_ideate";
    const titlePromise: Promise<string | null> = shouldHaikuTitle
      ? generateAssistantChatTitle(trimmed)
          .then((smart) => {
            const cleaned = smart ? sanitizeAssistantChatTitle(smart) : "";
            if (!cleaned) return null;
            // Live-update breadcrumb/sidebar as soon as Haiku returns.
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
    const systemSupplement = resolveSystemSupplement(mode);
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
          maxTools: 3,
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
          a.name === "create_meditation" ||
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
        : haikuTitle ||
          (storedTitle &&
          storedTitle !== "New chat" &&
          !isProvisionalAssistantChatTitle(storedTitle, trimmed)
            ? storedTitle
            : null) ||
          midTitle ||
          "New chat";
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
    selectThread,
    loadThreadById,
  };
}
