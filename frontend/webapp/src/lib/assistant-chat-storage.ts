/**
 * Persisted Consciously Chat threads (localStorage + optional cloud sync).
 * Store is account-scoped (`mm_assistant_chat_store_v1:<email>`).
 */

import {
  readAccountLocalStorage,
  writeAccountLocalStorage,
} from "@/lib/account-scoped-storage";
import { deriveAssistantChatTitleProvisional } from "@/lib/assistant-chat-title";
import {
  contentTitleSlug,
  newUntitledSlugId,
  uniquifySlug,
} from "@/lib/readable-url";

export type AssistantChatActionResultItem = {
  id?: string;
  /** Small header (e.g. “Gratitudes”, “Journal”). */
  title: string;
  /** Optional date / secondary label shown opposite the header. */
  meta?: string;
  /** Strong middle line when there is no `lines` list (e.g. journal title). */
  subtitle?: string;
  /** Body preview — may be long; UI clamps with show-more. */
  body?: string;
  /** Structured list rows (gratitude lines, todos). Preferred over `body` when set. */
  lines?: string[];
  href?: string;
};

export type AssistantChatActionResult = {
  label: string;
  detail?: string;
  href?: string;
  linkLabel?: string;
  ok: boolean;
  /** Structured rows for list/get — rendered as content cards. */
  items?: AssistantChatActionResultItem[];
  sources?: import("@/lib/assistant-chat-suggest").ChatSourceRef[];
  suggestion?: import("@/lib/assistant-chat-suggest").ChatSuggestion;
};

export type AssistantChatMessageUsage = {
  inputTokens?: number;
  outputTokens?: number;
  cacheReadTokens?: number;
  cacheCreationTokens?: number;
  model?: string;
  usd?: number;
};

export type AssistantChatUiMessage = {
  role: "user" | "assistant";
  text: string;
  actionResults?: AssistantChatActionResult[];
  sources?: import("@/lib/assistant-chat-suggest").ChatSourceRef[];
  suggestions?: import("@/lib/assistant-chat-suggest").ChatSuggestion[];
  usage?: AssistantChatMessageUsage;
};

export type AssistantChatApiTurn = {
  role: "user" | "assistant";
  content: string;
};

export type AssistantChatThreadMode =
  | { type: "default" }
  | { type: "life_area_ideate"; lifeAreaId: string }
  | { type: "heal_talk"; healItemId: string };

/** Explicit context chips for a chat — only attached items reach the model. */
export type AssistantChatAttachment =
  | { kind: "heal"; id: string }
  | { kind: "life_area"; id: string }
  | { kind: "journal"; id: string };

export function assistantChatAttachmentKey(
  a: AssistantChatAttachment,
): string {
  return `${a.kind}:${a.id}`;
}

export function normalizeAssistantChatAttachments(
  raw: unknown,
  mode?: AssistantChatThreadMode,
): AssistantChatAttachment[] {
  const out: AssistantChatAttachment[] = [];
  const seen = new Set<string>();
  const push = (a: AssistantChatAttachment) => {
    const key = assistantChatAttachmentKey(a);
    if (seen.has(key)) return;
    seen.add(key);
    out.push(a);
  };
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (!item || typeof item !== "object") continue;
      const o = item as Record<string, unknown>;
      const id = typeof o.id === "string" ? o.id.trim() : "";
      if (!id) continue;
      if (o.kind === "heal" || o.kind === "life_area" || o.kind === "journal") {
        push({ kind: o.kind, id });
      }
    }
  }
  // Mode source must also appear in attachments (seed / migrate older threads).
  if (mode?.type === "heal_talk") {
    push({ kind: "heal", id: mode.healItemId });
  } else if (mode?.type === "life_area_ideate") {
    push({ kind: "life_area", id: mode.lifeAreaId });
  }
  return out;
}

export type AssistantChatThread = {
  id: string;
  createdAt: string;
  updatedAt: string;
  title: string;
  /** Readable `/chat/<slug>` segment; UUID stays as `id`. */
  urlSlug?: string;
  urlSlugHistory?: string[];
  /** When true, auto-rename from first message is skipped. */
  titleManual?: boolean;
  /**
   * When true, the floating FAB will not resume this thread (e.g. after
   * create_meditation). Full Chat sidebar still lists it.
   */
  excludeFromFabResume?: boolean;
  messages: AssistantChatUiMessage[];
  apiThread: AssistantChatApiTurn[];
  mode?: AssistantChatThreadMode;
  /** Context chips — heal / life area / journal. Source of truth for supplements. */
  attachments?: AssistantChatAttachment[];
};

export type AssistantChatStoreV1 = {
  version: 1;
  activeThreadId: string | null;
  threads: AssistantChatThread[];
};

const STORE_KEY = "mm_assistant_chat_store_v1";
const SIDEBAR_COLLAPSED_KEY = "mm_assistant_chat_sidebar_collapsed";
const LEGACY_KEYS = ["mm_assistant_chat_v1", "mm_assistant_chat_v2"] as const;

export const ASSISTANT_CHAT_STORE_CHANGED = "mm-assistant-chat-store-changed";

export const MAX_ASSISTANT_CHAT_THREADS = 40;
export const MAX_ASSISTANT_CHAT_MESSAGES = 80;

export function emptyAssistantChatStore(): AssistantChatStoreV1 {
  return { version: 1, activeThreadId: null, threads: [] };
}

function newId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `c_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export function clearLegacyAssistantChatKeys(): void {
  if (typeof window === "undefined") return;
  try {
    for (const key of LEGACY_KEYS) {
      window.localStorage.removeItem(key);
    }
  } catch {
    /* */
  }
}

/** @deprecated use clearLegacyAssistantChatKeys */
export function clearAssistantChatSession(): void {
  clearLegacyAssistantChatKeys();
}

function isUiMessage(x: unknown): x is AssistantChatUiMessage {
  if (!x || typeof x !== "object") return false;
  const o = x as Record<string, unknown>;
  return (
    (o.role === "user" || o.role === "assistant") &&
    typeof o.text === "string"
  );
}

function isApiTurn(x: unknown): x is AssistantChatApiTurn {
  if (!x || typeof x !== "object") return false;
  const o = x as Record<string, unknown>;
  return (
    (o.role === "user" || o.role === "assistant") &&
    typeof o.content === "string"
  );
}

function normalizeThread(raw: unknown): AssistantChatThread | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  if (
    typeof o.id !== "string" ||
    typeof o.createdAt !== "string" ||
    typeof o.updatedAt !== "string" ||
    typeof o.title !== "string"
  ) {
    return null;
  }
  const messages = Array.isArray(o.messages)
    ? o.messages.filter(isUiMessage).slice(-MAX_ASSISTANT_CHAT_MESSAGES)
    : [];
  const apiThread = Array.isArray(o.apiThread)
    ? o.apiThread.filter(isApiTurn).slice(-MAX_ASSISTANT_CHAT_MESSAGES * 2)
    : [];
  let mode: AssistantChatThreadMode | undefined;
  if (o.mode && typeof o.mode === "object") {
    const m = o.mode as Record<string, unknown>;
    if (
      m.type === "life_area_ideate" &&
      typeof m.lifeAreaId === "string" &&
      m.lifeAreaId.trim()
    ) {
      mode = { type: "life_area_ideate", lifeAreaId: m.lifeAreaId.trim() };
    } else if (
      m.type === "heal_talk" &&
      typeof m.healItemId === "string" &&
      m.healItemId.trim()
    ) {
      mode = { type: "heal_talk", healItemId: m.healItemId.trim() };
    }
  }
  const urlSlug =
    typeof o.urlSlug === "string" && o.urlSlug.trim()
      ? o.urlSlug.trim().slice(0, 80)
      : undefined;
  const urlSlugHistory = Array.isArray(o.urlSlugHistory)
    ? o.urlSlugHistory
        .filter((x): x is string => typeof x === "string" && Boolean(x.trim()))
        .map((x) => x.trim().slice(0, 80))
        .slice(0, 24)
    : undefined;
  const attachments = normalizeAssistantChatAttachments(o.attachments, mode);
  return {
    id: o.id,
    createdAt: o.createdAt,
    updatedAt: o.updatedAt,
    title: o.title.trim().slice(0, 120) || "New chat",
    ...(urlSlug ? { urlSlug } : {}),
    ...(urlSlugHistory?.length ? { urlSlugHistory } : {}),
    ...(o.titleManual === true ? { titleManual: true } : {}),
    ...(o.excludeFromFabResume === true ? { excludeFromFabResume: true } : {}),
    messages,
    apiThread,
    ...(mode ? { mode } : {}),
    ...(attachments.length ? { attachments } : {}),
  };
}

function chatSlugFromTitle(title: string): string {
  const base = contentTitleSlug(title);
  return base || newUntitledSlugId();
}

function takenChatSlugs(
  threads: AssistantChatThread[],
  exceptId?: string,
): Set<string> {
  const taken = new Set<string>();
  for (const t of threads) {
    if (exceptId && t.id === exceptId) continue;
    if (t.urlSlug) taken.add(t.urlSlug);
    for (const h of t.urlSlugHistory ?? []) taken.add(h);
  }
  return taken;
}

export function normalizeAssistantChatStore(raw: unknown): AssistantChatStoreV1 {
  if (!raw || typeof raw !== "object") return emptyAssistantChatStore();
  const o = raw as Record<string, unknown>;
  if (o.version !== 1 || !Array.isArray(o.threads)) {
    return emptyAssistantChatStore();
  }
  const threads = o.threads
    .map(normalizeThread)
    .filter((t): t is AssistantChatThread => Boolean(t))
    .sort(
      (a, b) =>
        new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
    )
    .slice(0, MAX_ASSISTANT_CHAT_THREADS);
  let activeThreadId =
    o.activeThreadId == null || typeof o.activeThreadId === "string"
      ? (o.activeThreadId as string | null)
      : null;
  if (activeThreadId && !threads.some((t) => t.id === activeThreadId)) {
    activeThreadId = threads[0]?.id ?? null;
  }
  return { version: 1, activeThreadId, threads };
}

function emitStoreChanged(): void {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new Event(ASSISTANT_CHAT_STORE_CHANGED));
  } catch {
    /* */
  }
}

export function loadAssistantChatStore(): AssistantChatStoreV1 {
  if (typeof window === "undefined") return emptyAssistantChatStore();
  clearLegacyAssistantChatKeys();
  try {
    const raw = readAccountLocalStorage(STORE_KEY);
    if (!raw) return emptyAssistantChatStore();
    return normalizeAssistantChatStore(JSON.parse(raw) as unknown);
  } catch {
    return emptyAssistantChatStore();
  }
}

export function saveAssistantChatStore(store: AssistantChatStoreV1): void {
  if (typeof window === "undefined") return;
  const normalized = normalizeAssistantChatStore(store);
  try {
    writeAccountLocalStorage(STORE_KEY, JSON.stringify(normalized));
  } catch {
    /* */
  }
  emitStoreChanged();
}

export function newAssistantChatThread(
  now = new Date(),
  opts?: {
    title?: string;
    mode?: AssistantChatThreadMode;
    attachments?: AssistantChatAttachment[];
    /** Existing threads — used to uniquify the readable slug. */
    siblings?: AssistantChatThread[];
  },
): AssistantChatThread {
  const iso = now.toISOString();
  const title = opts?.title?.trim().slice(0, 120) || "New chat";
  const urlSlug = uniquifySlug(
    chatSlugFromTitle(title),
    takenChatSlugs(opts?.siblings ?? []),
  );
  const attachments = normalizeAssistantChatAttachments(
    opts?.attachments,
    opts?.mode,
  );
  return {
    id: newId(),
    createdAt: iso,
    updatedAt: iso,
    title,
    urlSlug,
    messages: [],
    apiThread: [],
    ...(opts?.mode ? { mode: opts.mode } : {}),
    ...(attachments.length ? { attachments } : {}),
  };
}

export function chatThreadHref(
  thread: Pick<AssistantChatThread, "id" | "title" | "urlSlug">,
): string {
  const slug = thread.urlSlug || chatSlugFromTitle(thread.title);
  return `/chat/${encodeURIComponent(slug)}`;
}

export function findChatThreadByPathSlug(
  threads: AssistantChatThread[],
  raw: string,
): AssistantChatThread | null {
  const key = decodeURIComponent(raw).trim().toLowerCase();
  if (!key) return null;
  const byId = threads.find((t) => t.id === key || t.id.toLowerCase() === key);
  if (byId) return byId;
  return (
    threads.find((t) => t.urlSlug?.toLowerCase() === key) ??
    threads.find((t) =>
      (t.urlSlugHistory ?? []).some((h) => h.toLowerCase() === key),
    ) ??
    null
  );
}

/**
 * Ensure a slug exists. Do NOT rewrite the slug when the title auto-updates
 * (Haiku / first message) — that changed `/chat/…` mid-stream and remounted
 * into a fresh “New chat”. Manual rename still updates the slug itself.
 */
export function ensureChatThreadUrlSlug(
  store: AssistantChatStoreV1,
  threadId: string,
): AssistantChatStoreV1 {
  const idx = store.threads.findIndex((t) => t.id === threadId);
  if (idx < 0) return store;
  const thread = store.threads[idx]!;
  if (thread.urlSlug) return store;
  const desired = chatSlugFromTitle(thread.title);
  const nextSlug = uniquifySlug(
    desired,
    takenChatSlugs(store.threads, thread.id),
    thread.urlSlug,
  );
  const threads = store.threads.slice();
  threads[idx] = {
    ...thread,
    urlSlug: nextSlug,
  };
  return { ...store, threads };
}

export function upsertAssistantChatThread(
  store: AssistantChatStoreV1,
  thread: AssistantChatThread,
): AssistantChatStoreV1 {
  const next = normalizeThread(thread);
  if (!next) return store;
  const others = store.threads.filter((t) => t.id !== next.id);
  const threads = [next, ...others]
    .sort(
      (a, b) =>
        new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
    )
    .slice(0, MAX_ASSISTANT_CHAT_THREADS);
  return {
    version: 1,
    activeThreadId: next.id,
    threads,
  };
}

/**
 * Cloud pull adoption: local threads are never replaced.
 * Remote may only contribute thread ids that are not already on this device.
 * No updatedAt / message-count races — pull does not overwrite local content.
 */
export function adoptMissingRemoteAssistantChatThreads(
  local: AssistantChatStoreV1,
  remote: AssistantChatStoreV1,
): AssistantChatStoreV1 {
  const localIds = new Set(local.threads.map((t) => t.id));
  const missing = remote.threads.filter((t) => !localIds.has(t.id));
  if (missing.length === 0) {
    return {
      version: 1,
      activeThreadId:
        local.activeThreadId &&
        local.threads.some((t) => t.id === local.activeThreadId)
          ? local.activeThreadId
          : (local.threads[0]?.id ?? null),
      threads: local.threads,
    };
  }

  const threads = [...local.threads, ...missing]
    .sort(
      (a, b) =>
        new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
    )
    .slice(0, MAX_ASSISTANT_CHAT_THREADS);

  const activeThreadId =
    (local.activeThreadId && threads.some((t) => t.id === local.activeThreadId)
      ? local.activeThreadId
      : null) ??
    (threads[0]?.id ?? null);

  return { version: 1, activeThreadId, threads };
}

/** @deprecated Use adoptMissingRemoteAssistantChatThreads — pull must not race-merge. */
export function mergeAssistantChatStores(
  local: AssistantChatStoreV1,
  remote: AssistantChatStoreV1,
): AssistantChatStoreV1 {
  return adoptMissingRemoteAssistantChatThreads(local, remote);
}

export function deleteAssistantChatThread(
  store: AssistantChatStoreV1,
  threadId: string,
): AssistantChatStoreV1 {
  const threads = store.threads.filter((t) => t.id !== threadId);
  const activeThreadId =
    store.activeThreadId === threadId
      ? (threads[0]?.id ?? null)
      : store.activeThreadId &&
          threads.some((t) => t.id === store.activeThreadId)
        ? store.activeThreadId
        : (threads[0]?.id ?? null);
  return { version: 1, activeThreadId, threads };
}

export function deriveAssistantChatTitle(
  messages: AssistantChatUiMessage[],
): string {
  const firstUser = messages.find((m) => m.role === "user" && m.text.trim());
  if (!firstUser) return "New chat";
  // Provisional only — smart titles come from /api/assistant-chat/title.
  return deriveAssistantChatTitleProvisional(firstUser.text);
}

/** Rename a thread; marks title as user-owned so auto-derive won't overwrite. */
export function renameAssistantChatThread(
  store: AssistantChatStoreV1,
  threadId: string,
  title: string,
): AssistantChatStoreV1 {
  const nextTitle = title.trim().slice(0, 120) || "New chat";
  const threads = store.threads.map((t) => {
    if (t.id !== threadId) return t;
    const desired = chatSlugFromTitle(nextTitle);
    const nextSlug = uniquifySlug(
      desired,
      takenChatSlugs(store.threads, t.id),
      t.urlSlug,
    );
    const history = [...(t.urlSlugHistory ?? [])];
    if (t.urlSlug && t.urlSlug !== nextSlug && !history.includes(t.urlSlug)) {
      history.unshift(t.urlSlug);
    }
    return {
      ...t,
      title: nextTitle,
      titleManual: true,
      urlSlug: nextSlug,
      urlSlugHistory: history.slice(0, 24),
      updatedAt: new Date().toISOString(),
    };
  });
  return { ...store, threads };
}

export function threadPreview(thread: AssistantChatThread): string {
  for (let i = thread.messages.length - 1; i >= 0; i--) {
    const m = thread.messages[i]!;
    const t = m.text.trim().replace(/\s+/g, " ");
    if (t) return t.length > 80 ? `${t.slice(0, 79).trimEnd()}…` : t;
  }
  return "No messages yet";
}

export function formatAssistantChatThreadDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

export type AssistantChatSidebarGroup = {
  label: string;
  threads: AssistantChatThread[];
};

export function groupAssistantChatThreadsForSidebar(
  threads: AssistantChatThread[],
): AssistantChatSidebarGroup[] {
  const now = new Date();
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  ).getTime();
  const startOfYesterday = startOfToday - 86400000;
  const startOfWeek = startOfToday - 6 * 86400000;

  const buckets: Record<string, AssistantChatThread[]> = {
    Today: [],
    Yesterday: [],
    "This week": [],
    Earlier: [],
  };

  for (const t of threads) {
    const ts = new Date(t.updatedAt).getTime();
    if (ts >= startOfToday) buckets.Today!.push(t);
    else if (ts >= startOfYesterday) buckets.Yesterday!.push(t);
    else if (ts >= startOfWeek) buckets["This week"]!.push(t);
    else buckets.Earlier!.push(t);
  }

  return (["Today", "Yesterday", "This week", "Earlier"] as const)
    .map((label) => ({ label, threads: buckets[label]! }))
    .filter((g) => g.threads.length > 0);
}

export function loadSidebarCollapsed(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "1";
  } catch {
    return false;
  }
}

export function saveSidebarCollapsed(collapsed: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      SIDEBAR_COLLAPSED_KEY,
      collapsed ? "1" : "0",
    );
  } catch {
    /* */
  }
}

/** Hidden session-open cues — not real user turns. */
export function isAssistantChatSessionOpenCue(content: string): boolean {
  return (
    content === "[[SESSION_OPEN]]" ||
    content === "[[LIFE_AREA_IDEATE_OPEN]]" ||
    content === "[[HEAL_TALK_OPEN]]"
  );
}

/** True when the thread has no real user turns (opening-only or empty). */
export function threadNeedsSessionOpen(thread: AssistantChatThread): boolean {
  const hasUser = thread.apiThread.some((t) => {
    if (t.role !== "user") return false;
    if (isAssistantChatSessionOpenCue(t.content)) return false;
    return true;
  });
  if (hasUser) return false;
  if (thread.messages.length === 0) return true;
  return false;
}

/** True when the thread has at least one visible user bubble. */
export function threadHasRealUserMessage(thread: {
  messages: { role: string; text: string }[];
  apiThread: { role: string; content: string }[];
}): boolean {
  if (thread.messages.some((m) => m.role === "user" && m.text.trim())) {
    return true;
  }
  return thread.apiThread.some((t) => {
    if (t.role !== "user") return false;
    if (isAssistantChatSessionOpenCue(t.content)) return false;
    return Boolean(t.content.trim());
  });
}

/** FAB resumes a thread only if last activity was within this window. */
export const ASSISTANT_CHAT_FAB_RESUME_MAX_AGE_MS = 60 * 60 * 1000;

export function assistantChatThreadActivityMs(
  thread: AssistantChatThread,
): number {
  const updated = Date.parse(thread.updatedAt);
  if (Number.isFinite(updated)) return updated;
  const created = Date.parse(thread.createdAt);
  return Number.isFinite(created) ? created : 0;
}

/** Whether the FAB may reopen this thread (fresh + not create-handoff excluded). */
export function isAssistantChatThreadFabResumable(
  thread: AssistantChatThread,
  nowMs = Date.now(),
): boolean {
  if (thread.excludeFromFabResume) return false;
  const activity = assistantChatThreadActivityMs(thread);
  if (!activity) return false;
  return nowMs - activity <= ASSISTANT_CHAT_FAB_RESUME_MAX_AGE_MS;
}

/**
 * Most recently updated thread the FAB should resume, or null → start new.
 * Full Chat sidebar still lists every persisted thread.
 */
export function pickAssistantChatFabResumeThread(
  store: AssistantChatStoreV1,
  nowMs = Date.now(),
): AssistantChatThread | null {
  for (const thread of store.threads) {
    if (isAssistantChatThreadFabResumable(thread, nowMs)) return thread;
  }
  return null;
}

function localDayKey(ms: number): string {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * Chat tab entry: most recently touched thread from today (local), else null → new chat.
 */
export function pickChatEntryThread(
  store: AssistantChatStoreV1,
  nowMs = Date.now(),
): AssistantChatThread | null {
  const today = localDayKey(nowMs);
  let best: AssistantChatThread | null = null;
  let bestMs = 0;
  for (const thread of store.threads) {
    const activity = assistantChatThreadActivityMs(thread);
    if (!activity || localDayKey(activity) !== today) continue;
    if (activity >= bestMs) {
      best = thread;
      bestMs = activity;
    }
  }
  return best;
}
