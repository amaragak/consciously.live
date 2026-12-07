/**
 * Open the header chat panel from elsewhere in the app (life-area ideate, etc.).
 * The panel is a right drawer from `md` up and a full-screen sheet on phones.
 */

import { scheduleAssistantChatCloudPush } from "@/lib/assistant-chat-cloud";
import { healTalkThreadTitle } from "@/lib/assistant-chat-heal";
import {
  chatThreadHref,
  loadAssistantChatStore,
  newAssistantChatThread,
  saveAssistantChatStore,
  upsertAssistantChatThread,
  type AssistantChatThread,
} from "@/lib/assistant-chat-storage";
import { mvpFlagsSnapshot } from "@/lib/mvp-flags";

export const ASSISTANT_CHAT_OPEN_EVENT = "mm-assistant-chat-open";
export const ASSISTANT_CHAT_TOGGLE_EVENT = "mm-assistant-chat-toggle";
export const ASSISTANT_CHAT_OPEN_CHANGED_EVENT = "mm-assistant-chat-open-changed";

export function toggleAssistantChatPanel(): void {
  if (typeof window === "undefined") return;
  if (!mvpFlagsSnapshot().chat) return;
  window.dispatchEvent(new Event(ASSISTANT_CHAT_TOGGLE_EVENT));
}

const PENDING_LAUNCH_KEY = "mm-assistant-chat-pending-launch";

export type AssistantChatOpenDetail =
  | { kind: "default" }
  | { kind: "life_area_ideate"; lifeAreaId: string; seed?: string }
  | { kind: "heal_talk"; healItemId: string };

function parsePendingLaunch(raw: string): AssistantChatOpenDetail | null {
  try {
    const parsed = JSON.parse(raw) as AssistantChatOpenDetail;
    if (!parsed || typeof parsed !== "object" || !("kind" in parsed)) {
      return null;
    }
    if (parsed.kind === "life_area_ideate") {
      if (typeof parsed.lifeAreaId !== "string" || !parsed.lifeAreaId.trim()) {
        return null;
      }
      return parsed;
    }
    if (parsed.kind === "heal_talk") {
      if (typeof parsed.healItemId !== "string" || !parsed.healItemId.trim()) {
        return null;
      }
      return parsed;
    }
    if (parsed.kind === "default") return parsed;
    return null;
  } catch {
    return null;
  }
}

export function stashAssistantChatPendingLaunch(
  detail: AssistantChatOpenDetail,
): void {
  try {
    sessionStorage.setItem(PENDING_LAUNCH_KEY, JSON.stringify(detail));
  } catch {
    /* private mode */
  }
}

/** Peek without consuming — so /chat entry can defer to a pending launch. */
export function peekAssistantChatPendingLaunch(): AssistantChatOpenDetail | null {
  try {
    const raw = sessionStorage.getItem(PENDING_LAUNCH_KEY);
    if (!raw) return null;
    return parsePendingLaunch(raw);
  } catch {
    return null;
  }
}

export function consumeAssistantChatPendingLaunch(): AssistantChatOpenDetail | null {
  try {
    const raw = sessionStorage.getItem(PENDING_LAUNCH_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(PENDING_LAUNCH_KEY);
    return parsePendingLaunch(raw);
  } catch {
    return null;
  }
}

export function openAssistantChatFab(detail: AssistantChatOpenDetail): void {
  if (typeof window === "undefined") return;
  if (!mvpFlagsSnapshot().chat) return;
  window.dispatchEvent(
    new CustomEvent(ASSISTANT_CHAT_OPEN_EVENT, { detail }),
  );
}

/**
 * Seed a Heal talk thread synchronously and return its /chat/<slug> href.
 * Navigate here directly so the nested top bar (back + Chat / New chat) paints
 * with the page — never flash hub sun + “Chat” on bare /chat first.
 */
export function seedHealTalkChatThread(healItemId: string): AssistantChatThread {
  const id = healItemId.trim();
  const mode = { type: "heal_talk" as const, healItemId: id };
  const prior = loadAssistantChatStore();
  const thread = newAssistantChatThread(new Date(), {
    title: healTalkThreadTitle(id),
    mode,
    attachments: [{ kind: "heal", id }],
    siblings: prior.threads,
  });
  const store = upsertAssistantChatThread(prior, thread);
  saveAssistantChatStore(store);
  scheduleAssistantChatCloudPush(store);
  return thread;
}

export function healTalkChatHref(healItemId: string): string {
  return chatThreadHref(seedHealTalkChatThread(healItemId));
}
