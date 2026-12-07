/**
 * Chat item suggestions: propose (not create), dismissals, corrections,
 * source chips from tool reads (consciously-chat-suggest-items-cost-v2).
 */

import {
  readAccountLocalStorage,
  writeAccountLocalStorage,
} from "@/lib/account-scoped-storage";
/* DISABLED createFromSuggestion imports (consciously-chat-context-scope)
import { healItemHref } from "@/lib/entity-href";
import {
  createHealItem,
  patchHealItem,
  saveHealStore,
} from "@/lib/heal-store";
import { resolveThemeCanonical } from "@/lib/journal-theme-aliases";
import {
  journalEntryFirstLine,
  newJournalEntry,
  saveJournalStore,
  stripHtmlToText,
} from "@/lib/journal-storage";
import { createPlanDream } from "@/lib/plan-dreams";
import { addTrackerItem } from "@/lib/tracker-items";
import { lifeAreaHrefById } from "@/lib/entity-href";
*/
import { loadHealStore } from "@/lib/heal-store";
import {
  formatJournalEntryCrumbDate,
  journalEntryDateIso,
  loadJournalStore,
} from "@/lib/journal-storage";
import { isDemoIdeateDream } from "@/lib/ideate-demo-seed";
import { loadIdeateStore } from "@/lib/plan-ideate-store";
/* DISABLED createFromSuggestion: import { saveIdeateStore } from "@/lib/plan-ideate-store"; */

export type ChatSourceKind =
  | "journal"
  | "heal"
  | "life_area"
  | "tracker"
  | "meditation"
  | "theme";

export type ChatSourceRef = {
  kind: ChatSourceKind;
  id: string;
  label: string;
  href?: string;
};

export type ChatSuggestKind = "heal" | "tracker" | "life_area" | "journal";

export type ChatSuggestionState = "pending" | "created" | "dismissed";

export type ChatSuggestion = {
  id: string;
  kind: ChatSuggestKind;
  title: string;
  reason: string;
  /** Message ids / ordinals the model cited — validated client-side. */
  basedOnMessageIds: string[];
  basedOnJournalIds: string[];
  /** Tracker placement (model guess). */
  lifeAreaId?: string | null;
  lifeAreaTitle?: string | null;
  parentTaskId?: string | null;
  parentTaskTitle?: string | null;
  positionLabel?: string | null;
  /** Carrying-it keep-a-space (Set it up). */
  sensitive?: boolean;
  carryingKind?: string | null;
  state: ChatSuggestionState;
  createdItemId?: string | null;
  createdHref?: string | null;
  linkedEntryCount?: number;
};

const DISMISS_KEY = "mm_assistant_chat_suggest_dismissed_v1";
const CORRECTIONS_KEY = "mm_assistant_chat_tracker_corrections_v1";

export type TrackerPlacementCorrection = {
  title: string;
  lifeAreaId: string;
  lifeAreaTitle: string;
  parentTaskId: string | null;
  parentTaskTitle: string | null;
  at: string;
};

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = readAccountLocalStorage(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  if (typeof window === "undefined") return;
  try {
    writeAccountLocalStorage(key, JSON.stringify(value));
  } catch {
    /* */
  }
}

export function listDismissedSuggestionKeys(): string[] {
  const raw = readJson<{ keys?: string[] }>(DISMISS_KEY, {});
  return Array.isArray(raw.keys) ? raw.keys.filter((k) => typeof k === "string") : [];
}

export function dismissSuggestionKey(key: string): void {
  const keys = listDismissedSuggestionKeys();
  if (keys.includes(key)) return;
  writeJson(DISMISS_KEY, { keys: [key, ...keys].slice(0, 200) });
}

export function undismissSuggestionKey(key: string): void {
  writeJson(DISMISS_KEY, {
    keys: listDismissedSuggestionKeys().filter((k) => k !== key),
  });
}

export function suggestionDismissKey(kind: ChatSuggestKind, title: string): string {
  return `${kind}:${title.trim().toLowerCase().replace(/\s+/g, " ")}`;
}

export function listTrackerCorrections(): TrackerPlacementCorrection[] {
  const raw = readJson<{ rows?: TrackerPlacementCorrection[] }>(CORRECTIONS_KEY, {});
  return Array.isArray(raw.rows) ? raw.rows.slice(0, 20) : [];
}

export function rememberTrackerCorrection(
  row: Omit<TrackerPlacementCorrection, "at">,
): void {
  const next: TrackerPlacementCorrection = {
    ...row,
    at: new Date().toISOString(),
  };
  const prev = listTrackerCorrections().filter(
    (r) =>
      !(
        r.title.trim().toLowerCase() === row.title.trim().toLowerCase() &&
        r.lifeAreaId === row.lifeAreaId
      ),
  );
  writeJson(CORRECTIONS_KEY, { rows: [next, ...prev].slice(0, 20) });
}

export function formatSuggestReason(input: {
  kind: ChatSuggestKind;
  chatMentionCount: number;
  journalIds: string[];
}): string {
  const journalN = input.journalIds.length;
  const chatBit =
    input.chatMentionCount <= 0
      ? ""
      : input.chatMentionCount === 1
        ? "Came up once in this chat"
        : `Came up ${input.chatMentionCount} times in this chat`;
  // Reasons refer only to this chat / attached context (context-scope).
  const journalBit =
    journalN <= 0
      ? ""
      : journalN === 1
        ? "and in 1 attached journal entry"
        : `and in ${journalN} attached journal entries`;
  const counts = [chatBit, journalBit].filter(Boolean).join(" ");
  if (input.kind === "heal") {
    return `${counts || "Came up in this chat"}. A Heal item gives it one place to work through and track over time.`;
  }
  if (input.kind === "tracker") {
    return counts
      ? `${counts}.`
      : "Came up in this chat.";
  }
  if (input.kind === "life_area") {
    return `${counts || "Came up in this chat"}.`;
  }
  return `${counts || "Came up in this chat"}. Save this conversation as a journal entry.`;
}

export function validateJournalIds(ids: string[]): string[] {
  const byId = new Map(loadJournalStore().entries.map((e) => [e.id, e]));
  return ids.filter((id) => byId.has(id));
}

export function existingItemCoversTitle(title: string): boolean {
  const t = title.trim().toLowerCase();
  if (!t) return true;
  const heal = loadHealStore().items.some(
    (item) =>
      item.status === "active" &&
      (item.title.toLowerCase() === t ||
        item.thoughtBehind?.thought?.toLowerCase().includes(t) ||
        item.journalThemeKey?.toLowerCase().includes(t)),
  );
  if (heal) return true;
  const ideate = loadIdeateStore();
  if (
    ideate.dreams.some(
      (d) => !isDemoIdeateDream(d) && d.title.toLowerCase() === t,
    )
  ) {
    return true;
  }
  const tracker = (ideate.trackerItems ?? []).some(
    (row) => row.title.trim().toLowerCase() === t,
  );
  return tracker;
}

export function buildProposeSuggestion(input: {
  kind: ChatSuggestKind;
  title: string;
  reasonFromModel?: string;
  journalIdsCsv?: string;
  messageIdsCsv?: string;
  lifeAreaId?: string;
  lifeAreaTitle?: string;
  parentTaskId?: string;
  parentTaskTitle?: string;
  chatMentionCount?: number;
  sensitive?: boolean;
  carryingKind?: string;
}): ChatSuggestion | null {
  const title = input.title.trim();
  if (!title) return null;
  const key = suggestionDismissKey(input.kind, title);
  if (listDismissedSuggestionKeys().includes(key)) return null;
  if (existingItemCoversTitle(title)) return null;

  const journalIds = validateJournalIds(
    (input.journalIdsCsv || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  );
  const messageIds = (input.messageIdsCsv || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const chatCount = Math.max(
    input.chatMentionCount ?? 0,
    messageIds.length,
    1,
  );
  // Recurrence rule: ≥2 in chat, or 1 in chat + journal
  if (chatCount < 2 && journalIds.length < 1) return null;
  // Never suggest a carrying-it item from journal-only evidence.
  if (input.kind === "heal" && input.sensitive && chatCount < 2) return null;

  let lifeAreaId = input.lifeAreaId?.trim() || null;
  let lifeAreaTitle = input.lifeAreaTitle?.trim() || null;
  let parentTaskId = input.parentTaskId?.trim() || null;
  let parentTaskTitle = input.parentTaskTitle?.trim() || null;

  if (input.kind === "tracker") {
    const correction = listTrackerCorrections().find(
      (c) => c.title.trim().toLowerCase() === title.toLowerCase(),
    );
    if (correction) {
      lifeAreaId = correction.lifeAreaId;
      lifeAreaTitle = correction.lifeAreaTitle;
      parentTaskId = correction.parentTaskId;
      parentTaskTitle = correction.parentTaskTitle;
    } else if (!lifeAreaId && lifeAreaTitle) {
      const dream = loadIdeateStore().dreams.find(
        (d) =>
          !isDemoIdeateDream(d) &&
          d.title.toLowerCase() === lifeAreaTitle!.toLowerCase(),
      );
      if (dream) lifeAreaId = dream.id;
    }
  }

  const positionLabel =
    input.kind === "tracker" && lifeAreaTitle
      ? parentTaskTitle
        ? `${lifeAreaTitle} › ${parentTaskTitle}`
        : `${lifeAreaTitle} › To do`
      : null;

  return {
    id:
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? `sug_${crypto.randomUUID()}`
        : `sug_${Date.now()}`,
    kind: input.kind,
    title,
    reason: formatSuggestReason({
      kind: input.kind,
      chatMentionCount: chatCount,
      journalIds,
    }),
    basedOnMessageIds: messageIds,
    basedOnJournalIds: journalIds,
    lifeAreaId,
    lifeAreaTitle,
    parentTaskId,
    parentTaskTitle,
    positionLabel,
    sensitive: input.kind === "heal" && input.sensitive === true,
    carryingKind:
      input.kind === "heal" && input.carryingKind
        ? input.carryingKind.trim()
        : null,
    state: "pending",
  };
}

/**
 * DISABLED (consciously-chat-context-scope): Chat no longer creates entities
 * from suggestion cards. Use openSuggestionSetupHref / Set it up instead.
 */
export function createFromSuggestion(
  sug: ChatSuggestion,
  _opts?: {
    lifeAreaId?: string | null;
    parentTaskId?: string | null;
    threadId?: string | null;
  },
): ChatSuggestion {
  void _opts;
  // Was: create heal / life area / journal / tracker entity in-card, then
  // return state "created". Kept for reference — do not re-enable without
  // reverting context-scope.
  // if (sug.kind === "heal") { … createHealItem … }
  // if (sug.kind === "life_area") { … createPlanDream … }
  // if (sug.kind === "journal") { … newJournalEntry … }
  // tracker: addTrackerItem …
  return sug;
}

/* DISABLED — createFromSuggestion body (consciously-chat-context-scope)
export function createFromSuggestion_DISABLED(
  sug: ChatSuggestion,
  opts?: {
    lifeAreaId?: string | null;
    parentTaskId?: string | null;
    threadId?: string | null;
  },
): ChatSuggestion {
  if (sug.kind === "heal") {
    const carrying = sug.sensitive === true;
    const kindRaw = (sug.carryingKind ?? "").trim().toLowerCase();
    const carryingType =
      kindRaw === "assault" ||
      kindRaw === "abuse" ||
      kindRaw === "loss" ||
      kindRaw === "illness"
        ? kindRaw
        : carrying
          ? "other"
          : null;
    let store = createHealItem(loadHealStore(), {
      type: carryingType ?? "other",
      title: sug.title,
      since: null,
      aboutText: "",
      photoDataUrl: null,
      journalThemeKey:
        carrying || !sug.title ? null : resolveThemeCanonical(sug.title),
      sensitive: carrying,
    });
    const item = store.items[0]!;
    const journalIds = validateJournalIds(sug.basedOnJournalIds);
    store = patchHealItem(store, item.id, {
      journalEntryIds: journalIds,
      aiEnabled: true,
    });
    const entries = loadJournalStore().entries;
    const first = journalIds
      .map((id) => entries.find((e) => e.id === id))
      .find(Boolean);
    if (first) {
      const line =
        journalEntryFirstLine(first.contentHtml) ||
        stripHtmlToText(first.contentHtml);
      if (line.trim()) {
        store = patchHealItem(store, item.id, { aboutText: line.trim().slice(0, 800) });
      }
    }
    saveHealStore(store);
    return {
      ...sug,
      state: "created",
      createdItemId: item.id,
      createdHref: healItemHref(item),
      linkedEntryCount: journalIds.length,
    };
  }

  if (sug.kind === "life_area") {
    const dream = createPlanDream({ title: sug.title });
    const ideate = loadIdeateStore();
    saveIdeateStore({ ...ideate, dreams: [dream, ...ideate.dreams] });
    return {
      ...sug,
      state: "created",
      createdItemId: dream.id,
      createdHref: lifeAreaHrefById(dream.id),
      linkedEntryCount: sug.basedOnJournalIds.length,
    };
  }

  if (sug.kind === "journal") {
    const store = loadJournalStore();
    const body = [
      `From chat${opts?.threadId ? "" : ""}.`,
      "",
      sug.reason,
    ].join("\n");
    const entry = newJournalEntry({
      title: sug.title,
      contentHtml: `<p>${body.replace(/\n/g, "</p><p>")}</p>`,
    });
    saveJournalStore({ ...store, entries: [entry, ...store.entries] });
    return {
      ...sug,
      state: "created",
      createdItemId: entry.id,
      createdHref: `/journal/entries/${encodeURIComponent(entry.id)}`,
      linkedEntryCount: 0,
    };
  }

  const lifeAreaId = opts?.lifeAreaId || sug.lifeAreaId;
  if (!lifeAreaId) return sug;
  const ideate = loadIdeateStore();
  const dream = ideate.dreams.find((d) => d.id === lifeAreaId);
  if (!dream) return sug;

  const parentId = opts?.parentTaskId || sug.parentTaskId || null;
  const added = addTrackerItem(ideate, {
    lifeAreaId,
    title: sug.title,
    kind: "task",
    parentId,
  });
  saveIdeateStore(added.store);

  const parentTitle =
    parentId
      ? (added.store.trackerItems ?? []).find((t) => t.id === parentId)?.title ||
        sug.parentTaskTitle
      : "To do";

  rememberTrackerCorrection({
    title: sug.title,
    lifeAreaId,
    lifeAreaTitle: dream.title,
    parentTaskId: parentId,
    parentTaskTitle: parentTitle ?? null,
  });

  return {
    ...sug,
    state: "created",
    createdItemId: added.id,
    createdHref: lifeAreaHrefById(lifeAreaId),
    lifeAreaId,
    lifeAreaTitle: dream.title,
    parentTaskId: parentId,
    parentTaskTitle: parentTitle ?? null,
    positionLabel: `${dream.title} › ${parentTitle || "To do"}`,
    linkedEntryCount: sug.basedOnJournalIds.length,
  };
}
*/

export function suggestKindLabel(kind: ChatSuggestKind): string {
  if (kind === "heal") return "Heal";
  if (kind === "tracker") return "Tracker";
  if (kind === "life_area") return "Life area";
  return "Journal";
}

export function createButtonLabel(
  _kind: ChatSuggestKind,
  _opts?: { sensitive?: boolean },
): string {
  void _kind;
  void _opts;
  // Always open the feature setup flow (consciously-chat-context-scope).
  // Was: heal → "Create Heal item" / "Set it up"; tracker → "Add to Tracker";
  // life_area → "Create life area"; journal → "Save as journal entry".
  return "Set it up";
}

export function journalSourceChips(ids: string[]): ChatSourceRef[] {
  const byId = new Map(loadJournalStore().entries.map((e) => [e.id, e]));
  const out: ChatSourceRef[] = [];
  for (const id of ids) {
    const e = byId.get(id);
    if (!e) continue;
    const date = formatJournalEntryCrumbDate(journalEntryDateIso(e));
    out.push({
      kind: "journal",
      id,
      label: date ? `Journal ${date}` : "Journal",
      href: `/journal/entries/${encodeURIComponent(id)}`,
    });
  }
  return out;
}

export function lifeAreaPickerOptions(): Array<{
  lifeAreaId: string;
  lifeAreaTitle: string;
  parents: Array<{ id: string | null; title: string }>;
}> {
  const store = loadIdeateStore();
  const items = store.trackerItems ?? [];
  return store.dreams
    .filter((d) => !isDemoIdeateDream(d) && !d.completedAt)
    .map((d) => {
      const tops = items.filter((t) => t.lifeAreaId === d.id && !t.parentId);
      return {
        lifeAreaId: d.id,
        lifeAreaTitle: d.title,
        parents: [
          { id: null, title: "To do" },
          ...tops.map((t) => ({ id: t.id, title: t.title })),
        ],
      };
    });
}

/** Attach source metadata for a successful get_* tool result. */
export function sourceFromActionName(
  name: string,
  item: { id?: string; title?: string; subtitle?: string; href?: string; meta?: string },
): ChatSourceRef | null {
  const id = item.id?.trim();
  if (!id) return null;
  if (name === "get_journal_entry" || name === "list_journal_entries") {
    return {
      kind: "journal",
      id,
      label: item.meta ? `Journal ${item.meta}` : item.subtitle || "Journal",
      href: item.href,
    };
  }
  if (name === "get_life_area" || name === "list_life_areas") {
    return {
      kind: "life_area",
      id,
      label: item.subtitle || item.title || "Life area",
      href: item.href,
    };
  }
  if (name === "get_meditation" || name === "list_library") {
    return {
      kind: "meditation",
      id,
      label: item.subtitle || item.title || "Meditation",
      href: item.href,
    };
  }
  if (name === "list_todos" || name === "get_ideate_store") {
    return {
      kind: "tracker",
      id,
      label: item.subtitle || item.title || "Tracker",
      href: item.href,
    };
  }
  return null;
}
