/**
 * Chat → Create / Journal / Heal / Manifest handoffs (consciously-chat-context-scope).
 * Chat never creates entities from suggestion cards — it stashes drafts and opens setup flows.
 */

import {
  chatThreadHref,
  loadAssistantChatStore,
  type AssistantChatThread,
} from "@/lib/assistant-chat-storage";
import { rememberCreateOpenOrigin } from "@/lib/create-open-origin";
import type { ChatSuggestion } from "@/lib/assistant-chat-suggest";

const CHAT_HANDOFF_KEY = "mm_assistant_chat_handoff_v1";
const SUGGEST_HEAL_KEY = "mm_assistant_suggest_heal_draft_v1";
const SUGGEST_TRACKER_KEY = "mm_assistant_suggest_tracker_draft_v1";
const SUGGEST_LIFE_AREA_KEY = "mm_assistant_suggest_life_area_draft_v1";
const SUGGEST_JOURNAL_KEY = "mm_assistant_suggest_journal_draft_v1";

export type ChatHandoffPayload = {
  v: 1;
  threadId: string;
  title: string;
  transcriptPlain: string;
};

export type SuggestHealDraft = {
  v: 1;
  title: string;
  sensitive?: boolean;
  carryingKind?: string | null;
  journalIds?: string[];
};

export type SuggestTrackerDraft = {
  v: 1;
  title: string;
  lifeAreaId?: string | null;
  parentTaskId?: string | null;
};

export type SuggestLifeAreaDraft = {
  v: 1;
  title: string;
};

export type SuggestJournalDraft = {
  v: 1;
  title: string;
  body: string;
};

function writeSession(key: string, value: unknown): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* */
  }
}

function readSession<T>(key: string): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function clearSession(key: string): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.removeItem(key);
  } catch {
    /* */
  }
}

export function transcriptPlainFromThread(thread: AssistantChatThread): string {
  return thread.messages
    .map((m) => {
      const role = m.role === "user" ? "You" : "Coach";
      const text = (m.text ?? "").trim();
      return text ? `${role}: ${text}` : "";
    })
    .filter(Boolean)
    .join("\n\n")
    .slice(0, 12_000);
}

export function stashChatHandoff(input: {
  threadId: string;
  title: string;
  transcriptPlain: string;
}): void {
  const threadId = input.threadId.trim();
  if (!threadId) return;
  const title = input.title.trim() || "Chat";
  const payload: ChatHandoffPayload = {
    v: 1,
    threadId,
    title,
    transcriptPlain: input.transcriptPlain.trim().slice(0, 12_000),
  };
  writeSession(CHAT_HANDOFF_KEY, payload);
  const store = loadAssistantChatStore();
  const thread = store.threads.find((t) => t.id === threadId);
  rememberCreateOpenOrigin({
    label: title,
    href: thread
      ? chatThreadHref(thread)
      : `/chat/${encodeURIComponent(threadId)}`,
  });
}

/** Stash the active (or given) chat thread for Create / play link cards. */
export function stashActiveChatHandoff(threadId?: string | null): void {
  const store = loadAssistantChatStore();
  const id = (threadId ?? store.activeThreadId ?? "").trim();
  if (!id) return;
  const thread = store.threads.find((t) => t.id === id);
  if (!thread) return;
  stashChatHandoff({
    threadId: thread.id,
    title: thread.title.trim() || "Chat",
    transcriptPlain: transcriptPlainFromThread(thread),
  });
}

export function peekChatHandoff(): ChatHandoffPayload | null {
  const raw = readSession<ChatHandoffPayload>(CHAT_HANDOFF_KEY);
  if (!raw || raw.v !== 1) return null;
  if (!raw.threadId?.trim()) return null;
  return {
    v: 1,
    threadId: raw.threadId.trim(),
    title: (raw.title ?? "").trim() || "Chat",
    transcriptPlain: (raw.transcriptPlain ?? "").trim(),
  };
}

export function consumeChatHandoff(): ChatHandoffPayload | null {
  const next = peekChatHandoff();
  clearSession(CHAT_HANDOFF_KEY);
  return next;
}

export function stashSuggestHealDraft(draft: Omit<SuggestHealDraft, "v">): void {
  writeSession(SUGGEST_HEAL_KEY, { v: 1 as const, ...draft });
}

export function consumeSuggestHealDraft(): SuggestHealDraft | null {
  const raw = readSession<SuggestHealDraft>(SUGGEST_HEAL_KEY);
  clearSession(SUGGEST_HEAL_KEY);
  if (!raw || raw.v !== 1 || !raw.title?.trim()) return null;
  return raw;
}

export function stashSuggestTrackerDraft(
  draft: Omit<SuggestTrackerDraft, "v">,
): void {
  writeSession(SUGGEST_TRACKER_KEY, { v: 1 as const, ...draft });
}

export function consumeSuggestTrackerDraft(): SuggestTrackerDraft | null {
  const raw = readSession<SuggestTrackerDraft>(SUGGEST_TRACKER_KEY);
  clearSession(SUGGEST_TRACKER_KEY);
  if (!raw || raw.v !== 1 || !raw.title?.trim()) return null;
  return raw;
}

export function peekSuggestTrackerDraft(): SuggestTrackerDraft | null {
  const raw = readSession<SuggestTrackerDraft>(SUGGEST_TRACKER_KEY);
  if (!raw || raw.v !== 1 || !raw.title?.trim()) return null;
  return raw;
}

export function stashSuggestLifeAreaDraft(
  draft: Omit<SuggestLifeAreaDraft, "v">,
): void {
  writeSession(SUGGEST_LIFE_AREA_KEY, { v: 1 as const, ...draft });
}

export function consumeSuggestLifeAreaDraft(): SuggestLifeAreaDraft | null {
  const raw = readSession<SuggestLifeAreaDraft>(SUGGEST_LIFE_AREA_KEY);
  clearSession(SUGGEST_LIFE_AREA_KEY);
  if (!raw || raw.v !== 1 || !raw.title?.trim()) return null;
  return raw;
}

export function stashSuggestJournalDraft(
  draft: Omit<SuggestJournalDraft, "v">,
): void {
  writeSession(SUGGEST_JOURNAL_KEY, { v: 1 as const, ...draft });
}

export function consumeSuggestJournalDraft(): SuggestJournalDraft | null {
  const raw = readSession<SuggestJournalDraft>(SUGGEST_JOURNAL_KEY);
  clearSession(SUGGEST_JOURNAL_KEY);
  if (!raw || raw.v !== 1 || !raw.title?.trim()) return null;
  return raw;
}

/** Prefill + route for Set it up — never creates the entity. */
export function openSuggestionSetupHref(suggestion: ChatSuggestion): string {
  if (suggestion.kind === "heal") {
    stashSuggestHealDraft({
      title: suggestion.title,
      sensitive: suggestion.sensitive === true,
      carryingKind: suggestion.carryingKind ?? null,
      journalIds: suggestion.basedOnJournalIds ?? [],
    });
    const q = new URLSearchParams();
    q.set("seed", suggestion.title.trim());
    if (suggestion.sensitive) q.set("sensitive", "1");
    if (suggestion.carryingKind?.trim()) {
      q.set("carryingKind", suggestion.carryingKind.trim());
    }
    return `/heal/new?${q.toString()}`;
  }

  if (suggestion.kind === "tracker") {
    stashSuggestTrackerDraft({
      title: suggestion.title,
      lifeAreaId: suggestion.lifeAreaId ?? null,
      parentTaskId: suggestion.parentTaskId ?? null,
    });
    const q = new URLSearchParams();
    q.set("add", "1");
    q.set("title", suggestion.title.trim());
    if (suggestion.lifeAreaId) {
      q.set("lifeAreaId", suggestion.lifeAreaId);
    }
    // All-tracker page: title prefill + optional auto-add when lifeAreaId known.
    return `/manifest/tracker?${q.toString()}`;
  }

  if (suggestion.kind === "life_area") {
    stashSuggestLifeAreaDraft({ title: suggestion.title });
    const q = new URLSearchParams();
    q.set("new", "1");
    q.set("title", suggestion.title.trim());
    return `/manifest?${q.toString()}`;
  }

  // journal
  const body = [
    suggestion.reason?.trim() || "",
    "",
    "(From chat — edit before saving.)",
  ]
    .filter((line, i, arr) => !(line === "" && arr[i - 1] === ""))
    .join("\n")
    .trim();
  stashSuggestJournalDraft({
    title: suggestion.title,
    body,
  });
  return "/journal/entries?new=1";
}
