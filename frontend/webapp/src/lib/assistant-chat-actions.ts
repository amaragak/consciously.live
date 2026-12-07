import { createMeditationHref } from "@/lib/create-meditation-path";
import { getMedimadeSessionDisplayName, getMedimadeSessionJwt } from "@/lib/auth-session";
import { fillLetterNamePlaceholder } from "@/lib/insight-wellbeing";
import {
  readAccountSessionStorage,
  writeAccountSessionStorage,
} from "@/lib/account-scoped-storage";
import {
  dispatchFocusChatControl,
  readFocusChatRunningHint,
} from "@/lib/focus-chat-control";
import {
  focusMyHrefFromIdeate,
  writeFocusSessionHandoff,
} from "@/lib/focus-session-handoff";
import { loadIdeateVisionBoardStore } from "@/lib/ideate-vision-board";
import { isDemoIdeateDream } from "@/lib/ideate-demo-seed";
import { lifeAreaHref, lifeAreaHrefById } from "@/lib/entity-href";
import {
  deriveEntryTitle,
  entriesForCloudPut,
  findGratitudeEntryForLocalDate,
  formatJournalEntryDate,
  gratitudeLinesToHtml,
  gratitudeTitleForDate,
  isGratitudeEntry,
  journalEntryHref,
  loadJournalStore,
  localDateKey,
  newGratitudeJournalEntry,
  newJournalEntry,
  normalizeGratitudeLines,
  saveJournalStore,
  stripHtmlToText,
  type JournalEntry,
  type JournalStoreV2,
} from "@/lib/journal-storage";
import {
  fetchDashboardDailyStatus,
  fetchJournalInsightsRemote,
  fetchJournalWeeklyReflectionRemote,
  listBackgroundAudio,
  listJournalWeeklyLettersRemote,
  listLibraryMeditations,
  listLibraryPrograms,
  patchMeditationArchived,
  patchMeditationFavourite,
  patchMeditationPublic,
  putDashboardDailyManualCheck,
  putJournalStoreRemote,
  runJournalInsightsRemote,
} from "@/lib/medimade-api";
import {
  loadMixerPresetStore,
  newMixerPreset,
  saveMixerPresetStore,
} from "@/lib/mixer-preset-storage";
import { createPlanDream } from "@/lib/plan-dreams";
import {
  createSubtask,
  createTodo,
  loadIdeateStore,
  saveIdeateStore,
  upsertDream,
  upsertSubtask,
  upsertTodo,
  deleteTodo,
  type IdeateStoreV2,
} from "@/lib/plan-ideate-store";
import type { AssistantAction } from "@/lib/assistant-chat-protocol";

/** Shapes for disabled ACTION helpers kept in this file (union members commented out in protocol). */
type DisabledActionExtract<N extends string> = Extract<
  | { name: "add_gratitude"; lines: string[] }
  | {
      name: "update_gratitude";
      match?: string;
      index?: number;
      id?: string;
      date?: string;
      text: string;
    }
  | { name: "add_journal_entry"; title?: string; body: string }
  | {
      name: "update_journal_entry";
      id?: string;
      match?: string;
      title?: string;
      body: string;
    }
  | { name: "list_gratitudes"; limit?: number }
  | { name: "get_gratitude"; id?: string; date?: string }
  | { name: "list_journal_entries"; folderId?: string; limit?: number }
  | { name: "get_journal_entry"; id: string }
  | { name: "get_weekly_reflection"; weekKey?: string }
  | {
      name: "add_todo";
      title: string;
      lifeAreaId?: string;
      lifeAreaTitle?: string;
      parentTaskId?: string;
      parentTaskTitle?: string;
    }
  | { name: "get_life_area"; id?: string; title?: string }
  | { name: "create_life_area"; title: string; description?: string }
  | { name: "put_life_area"; id: string; title?: string; description?: string }
  | {
      name: "list_todos";
      lifeAreaId?: string;
      lifeAreaTitle?: string;
      openOnly?: boolean;
    }
  | {
      name: "put_todo";
      todoId?: string;
      match?: string;
      title?: string;
      checked?: boolean;
      parentTaskTitle?: string;
      lifeAreaId?: string;
      lifeAreaTitle?: string;
    }
  | {
      name: "delete_todo";
      todoId?: string;
      title?: string;
      parentTaskTitle?: string;
      lifeAreaId?: string;
      lifeAreaTitle?: string;
    }
  | { name: "create_meditation"; summary?: string; style?: string }
  | { name: "list_library"; favouritesOnly?: boolean; limit?: number }
  | { name: "get_meditation"; sk: string }
  | { name: "put_meditation_favourite"; sk: string; favourite: boolean }
  | { name: "put_meditation_archived"; sk: string; archived: boolean }
  | { name: "put_meditation_public"; sk: string; isPublic: boolean }
  | {
      name: "put_sound_mix";
      id?: string;
      mixName: string;
      natureKey?: string;
      musicKey?: string;
      drumsKey?: string;
      noiseKey?: string;
      natureGain?: number;
      musicGain?: number;
      drumsGain?: number;
      noiseGain?: number;
    }
  | { name: "start_focus"; minutes?: number; todoId?: string }
  | {
      name: "put_daily_check";
      key: "gratitude" | "meditation" | "lifeArea";
      done: boolean;
    },
  { name: N }
>;
import {
  buildProposeSuggestion,
  journalSourceChips,
  type ChatSourceRef,
  type ChatSuggestion,
} from "@/lib/assistant-chat-suggest";

export type AssistantActionResultItem = {
  id?: string;
  title: string;
  body?: string;
  meta?: string;
  subtitle?: string;
  lines?: string[];
  href?: string;
};

export type AssistantActionResult = {
  ok: boolean;
  /** Short confirmation shown in chat (e.g. “Saved to today’s gratitudes”). */
  label: string;
  /** Optional quote / title of what was saved. */
  detail?: string;
  /** Optional deep link into the app. */
  href?: string;
  /** Link button copy when `href` is set. */
  linkLabel?: string;
  /** Structured rows for list/get results. */
  items?: AssistantActionResultItem[];
  /** Tool-read sources for chips (not model-reported). */
  sources?: ChatSourceRef[];
  /** Propose-* suggestion card payload. */
  suggestion?: ChatSuggestion;
};

const LAST_CHAT_JOURNAL_ENTRY_KEY = "mm_assistant_last_journal_entry_id_v1";

function rememberChatJournalEntryId(id: string): void {
  if (typeof window === "undefined" || !id.trim()) return;
  try {
    writeAccountSessionStorage(LAST_CHAT_JOURNAL_ENTRY_KEY, id.trim());
  } catch {
    /* */
  }
}

function lastChatJournalEntryId(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return readAccountSessionStorage(LAST_CHAT_JOURNAL_ENTRY_KEY)?.trim() || null;
  } catch {
    return null;
  }
}

function syncJournalCloud(store: JournalStoreV2): void {
  if (!getMedimadeSessionJwt()) return;
  const cloudEntries = entriesForCloudPut(store.entries);
  // Never overwrite cloud with an empty PUT from chat helpers.
  if (cloudEntries.length === 0) return;
  const cloudStore: JournalStoreV2 = {
    ...store,
    entries: cloudEntries,
    activeEntryId:
      store.activeEntryId &&
      cloudEntries.some((e) => e.id === store.activeEntryId)
        ? store.activeEntryId
        : (cloudEntries[0]?.id ?? null),
  };
  void putJournalStoreRemote(cloudStore).catch(() => {
    /* cloud can catch up later */
  });
}

function resolveLifeArea(
  store: IdeateStoreV2,
  action: DisabledActionExtract<"add_todo">,
) {
  // Explicit id wins even for guest demos the user is actively planning.
  if (action.lifeAreaId) {
    const byId = store.dreams.find((d) => d.id === action.lifeAreaId);
    if (byId) return byId;
  }
  const dreams = store.dreams.filter((d) => !isDemoIdeateDream(d));
  const needle = (action.lifeAreaTitle ?? "").trim().toLowerCase();
  if (!needle) return null;
  const pool = dreams.length ? dreams : store.dreams;
  const exact = pool.find((d) => d.title.trim().toLowerCase() === needle);
  if (exact) return exact;
  const partial = pool.find((d) => {
    const t = d.title.trim().toLowerCase();
    return t.includes(needle) || needle.includes(t);
  });
  return partial ?? null;
}

function resolveParentTask(
  store: IdeateStoreV2,
  lifeAreaId: string,
  action: DisabledActionExtract<"add_todo">,
) {
  const parentId = (action.parentTaskId ?? "").trim();
  if (parentId) {
    const byId = store.subtasks.find(
      (s) => s.id === parentId && s.projectId === lifeAreaId,
    );
    if (byId) return byId;
  }
  const needle = (action.parentTaskTitle ?? "").trim().toLowerCase();
  if (!needle) return null;
  const inArea = store.subtasks.filter((s) => s.projectId === lifeAreaId);
  const exact = inArea.find((s) => s.title.trim().toLowerCase() === needle);
  if (exact) return exact;
  return (
    inArea.find((s) => {
      const t = s.title.trim().toLowerCase();
      return t.includes(needle) || needle.includes(t);
    }) ?? null
  );
}

function lifeAreaTasksHref(lifeAreaId: string, taskId: string): string {
  return `${lifeAreaHrefById(lifeAreaId)}?tab=steps&task=${encodeURIComponent(taskId)}`;
}

/** Resolve a checklist To Do by id or title (optional parent / life-area scope). */
function resolveChecklistTodo(
  store: IdeateStoreV2,
  opts: {
    todoId?: string;
    title?: string;
    parentTaskTitle?: string;
    lifeAreaId?: string;
    lifeAreaTitle?: string;
  },
) {
  const byId = (opts.todoId ?? "").trim();
  if (byId) {
    const hit = store.todos.find((t) => t.id === byId);
    if (hit) return hit;
  }
  const needle = (opts.title ?? "").trim().toLowerCase();
  if (!needle) return null;

  let pool = store.todos;
  const area = resolveLifeAreaFlexible(store, {
    lifeAreaId: opts.lifeAreaId,
    lifeAreaTitle: opts.lifeAreaTitle,
  });
  if (area) {
    const goalIds = new Set(
      store.subtasks.filter((s) => s.projectId === area.id).map((s) => s.id),
    );
    pool = pool.filter((t) => goalIds.has(t.subtaskId));
  }
  const parentNeedle = (opts.parentTaskTitle ?? "").trim().toLowerCase();
  if (parentNeedle) {
    const parentIds = new Set(
      store.subtasks
        .filter((s) => {
          const t = s.title.trim().toLowerCase();
          return t === parentNeedle || t.includes(parentNeedle) || parentNeedle.includes(t);
        })
        .map((s) => s.id),
    );
    pool = pool.filter((t) => parentIds.has(t.subtaskId));
  }

  const exact = pool.find((t) => t.title.trim().toLowerCase() === needle);
  if (exact) return exact;
  return (
    pool.find((row) => {
      const t = row.title.trim().toLowerCase();
      return t.includes(needle) || needle.includes(t);
    }) ?? null
  );
}

function gratitudeResultItem(entry: JournalEntry): AssistantActionResultItem {
  const lines = normalizeGratitudeLines(entry.gratitude)
    .map((l) => l.trim())
    .filter(Boolean);
  return {
    id: entry.id,
    title: "Gratitudes",
    meta: formatJournalEntryDate(entry.entryDate || entry.createdAt),
    lines: lines.length ? lines : ["Empty"],
    href: journalEntryHref(entry),
  };
}

function gratitudeResultFromEntry(
  entry: JournalEntry,
  label: string,
): AssistantActionResult {
  return {
    ok: true,
    label,
    items: [gratitudeResultItem(entry)],
  };
}

function persistGratitudeEntry(
  base: JournalEntry | null,
  nextLines: string[],
  opts: { label: string },
): AssistantActionResult {
  const lines = normalizeGratitudeLines(nextLines);
  if (!lines.some((l) => l.trim())) {
    return { ok: false, label: "No gratitude text to add" };
  }

  let store = loadJournalStore();
  const now = new Date();
  const entry: JournalEntry = base
    ? {
        ...base,
        gratitude: lines,
        contentHtml: gratitudeLinesToHtml(lines),
        title: gratitudeTitleForDate(
          Number.isNaN(new Date(base.createdAt).getTime())
            ? now
            : new Date(base.createdAt),
        ),
        updatedAt: now.toISOString(),
      }
    : {
        ...newGratitudeJournalEntry(now),
        gratitude: lines,
        contentHtml: gratitudeLinesToHtml(lines),
      };

  const idx = store.entries.findIndex((e) => e.id === entry.id);
  const entries =
    idx === -1
      ? [entry, ...store.entries]
      : store.entries.map((e, i) => (i === idx ? entry : e));
  store = { ...store, entries, activeEntryId: entry.id };
  saveJournalStore(store, { source: "assistant-chat" });
  syncJournalCloud(store);

  return gratitudeResultFromEntry(entry, opts.label);
}

function persistTodayGratitude(
  nextLines: string[],
  opts: { label: string },
): AssistantActionResult {
  const store = loadJournalStore();
  const existing = findGratitudeEntryForLocalDate(store.entries, localDateKey());
  return persistGratitudeEntry(existing ?? null, nextLines, opts);
}

function resolveGratitudeEntryForUpdate(action: {
  id?: string;
  date?: string;
  match?: string;
  index?: number;
}): JournalEntry | undefined {
  const store = loadJournalStore();
  if (action.id) {
    return store.entries.find(
      (e) => e.id === action.id && isGratitudeEntry(e),
    );
  }
  if (action.date) {
    return (
      findGratitudeEntryForLocalDate(store.entries, action.date) ?? undefined
    );
  }

  const today = findGratitudeEntryForLocalDate(store.entries, localDateKey());
  const recent = [...store.entries]
    .filter(isGratitudeEntry)
    .sort(
      (a, b) =>
        new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
    );

  const match = (action.match ?? "").trim();
  if (match) {
    if (today) {
      const lines = normalizeGratitudeLines(today.gratitude);
      if (findGratitudeMatchIndex(lines, match) >= 0) return today;
    }
    for (const e of recent) {
      const lines = normalizeGratitudeLines(e.gratitude);
      if (findGratitudeMatchIndex(lines, match) >= 0) return e;
    }
  }

  if (action.index != null && action.index >= 1) {
    if (today) {
      const filled = normalizeGratitudeLines(today.gratitude).filter((l) =>
        l.trim(),
      );
      if (action.index <= filled.length) return today;
    }
    for (const e of recent) {
      const filled = normalizeGratitudeLines(e.gratitude).filter((l) =>
        l.trim(),
      );
      if (action.index <= filled.length) return e;
    }
  }

  return today ?? recent[0];
}

/** Fill empty slots first; append beyond 3 when full. Never overwrite filled lines. */
export function mergeGratitudeAdditions(
  prevRaw: unknown,
  incoming: string[],
): string[] {
  const next = normalizeGratitudeLines(prevRaw);
  const existingLower = new Set(
    next.map((s) => s.trim().toLowerCase()).filter(Boolean),
  );

  for (const raw of incoming) {
    const line = raw.trim();
    if (!line) continue;
    const key = line.toLowerCase();
    if (existingLower.has(key)) continue;

    const emptyIdx = next.findIndex((s) => !s.trim());
    if (emptyIdx >= 0) {
      next[emptyIdx] = line;
      existingLower.add(key);
      continue;
    }
    next.push(line);
    existingLower.add(key);
  }
  return normalizeGratitudeLines(next);
}

function findGratitudeMatchIndex(lines: string[], match: string): number {
  const needle = match.trim().toLowerCase();
  if (!needle) return -1;
  const exact = lines.findIndex((s) => s.trim().toLowerCase() === needle);
  if (exact >= 0) return exact;

  let best = -1;
  let bestScore = Number.POSITIVE_INFINITY;
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i]!.trim().toLowerCase();
    if (!t) continue;
    if (t.includes(needle)) {
      // Prefer the shortest line that still contains the prior phrase.
      if (t.length < bestScore) {
        best = i;
        bestScore = t.length;
      }
    } else if (needle.includes(t) && t.length >= 2) {
      // Match param is longer than a short stored line — still a hit.
      const score = 1000 - t.length;
      if (score < bestScore) {
        best = i;
        bestScore = score;
      }
    }
  }
  return best;
}

function previewSnippet(text: string, max = 72): string {
  const t = text.trim().replace(/\s+/g, " ");
  if (t.length <= max) return t;
  return `${t.slice(0, max - 1).trimEnd()}…`;
}

function applyGratitudeAdd(
  action: DisabledActionExtract<"add_gratitude">,
): AssistantActionResult {
  const store = loadJournalStore();
  const today = localDateKey();
  const existing = findGratitudeEntryForLocalDate(store.entries, today);
  const next = mergeGratitudeAdditions(existing?.gratitude, action.lines);
  const prev = normalizeGratitudeLines(existing?.gratitude);
  const changed =
    next.length !== prev.length || next.some((l, i) => l !== prev[i]);
  if (!changed && existing) {
    return gratitudeResultFromEntry(existing, "Already in today’s gratitudes");
  }
  return persistTodayGratitude(next, {
    label: "Saved to today’s gratitudes",
  });
}

function applyGratitudeUpdate(
  action: DisabledActionExtract<"update_gratitude">,
): AssistantActionResult {
  const text = action.text.trim();
  if (!text) return { ok: false, label: "No gratitude text to update" };

  const existing = resolveGratitudeEntryForUpdate(action);
  if (!existing) {
    // No entry to edit — treat as a fresh add rather than inventing overwrite.
    return applyGratitudeAdd({ name: "add_gratitude", lines: [text] });
  }

  const lines = normalizeGratitudeLines(existing.gratitude);
  const filled = lines
    .map((l, i) => ({ l: l.trim(), i }))
    .filter((x) => x.l);

  let idx = -1;
  if (action.index != null && action.index >= 1) {
    const hit = filled[action.index - 1];
    idx = hit ? hit.i : -1;
  }
  if (idx < 0 && action.match) {
    idx = findGratitudeMatchIndex(lines, action.match);
  }

  if (idx < 0) {
    return { ok: false, label: "Couldn't find that gratitude line" };
  }

  if (lines[idx]!.trim() === text) {
    return gratitudeResultFromEntry(existing, "Gratitude already up to date");
  }

  const next = [...lines];
  next[idx] = text;
  return persistGratitudeEntry(existing, next, {
    label: "Updated",
  });
}

function plainTextToJournalHtml(text: string): string {
  const paras = text
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((block) =>
      block
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
        .join(" "),
    )
    .map((p) => p.trim())
    .filter(Boolean);
  if (!paras.length) return "<p></p>";
  return paras
    .map(
      (p) =>
        `<p>${p
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")}</p>`,
    )
    .join("");
}

function applyJournalEntry(
  action: DisabledActionExtract<"add_journal_entry">,
): AssistantActionResult {
  const body = action.body.trim();
  if (!body) return { ok: false, label: "No journal text to save" };

  const contentHtml = plainTextToJournalHtml(body);
  const title =
    (action.title ?? "").trim() || deriveEntryTitle(contentHtml) || "Journal entry";

  const entry = newJournalEntry({
    title: title.slice(0, 120),
    contentHtml,
  });

  let store = loadJournalStore();
  store = {
    ...store,
    entries: [entry, ...store.entries],
    activeEntryId: entry.id,
  };
  saveJournalStore(store, { source: "assistant-chat" });
  rememberChatJournalEntryId(entry.id);
  syncJournalCloud(store);

  return {
    ok: true,
    label: "Saved journal entry",
    items: [
      {
        id: entry.id,
        title: "Journal",
        meta: formatJournalEntryDate(entry.entryDate || entry.createdAt),
        subtitle: title.slice(0, 120),
        body: stripHtmlToText(contentHtml).trim() || undefined,
        href: journalEntryHref(entry),
      },
    ],
  };
}

function freeformJournalEntries(entries: JournalEntry[]): JournalEntry[] {
  return entries.filter((e) => !isGratitudeEntry(e));
}

function findJournalEntryForUpdate(
  entries: JournalEntry[],
  action: DisabledActionExtract<"update_journal_entry">,
): JournalEntry | null {
  const freeform = freeformJournalEntries(entries);
  if (!freeform.length) return null;

  if (action.id) {
    const byId = freeform.find((e) => e.id === action.id);
    if (byId) return byId;
  }

  const remembered = lastChatJournalEntryId();
  if (remembered) {
    const byRemembered = freeform.find((e) => e.id === remembered);
    if (byRemembered) return byRemembered;
  }

  const match = (action.match ?? "").trim().toLowerCase();
  if (match) {
    const scored = freeform
      .map((e) => {
        const hay = `${e.title}\n${stripHtmlToText(e.contentHtml)}`
          .trim()
          .toLowerCase();
        if (!hay.includes(match)) return null;
        return { e, score: hay.length };
      })
      .filter((x): x is { e: JournalEntry; score: number } => Boolean(x))
      .sort((a, b) => a.score - b.score);
    if (scored[0]) return scored[0].e;
  }

  // Fall back to the most recently updated freeform entry from this chat flow.
  return [...freeform].sort(
    (a, b) =>
      new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  )[0] ?? null;
}

function applyJournalUpdate(
  action: DisabledActionExtract<"update_journal_entry">,
): AssistantActionResult {
  const body = action.body.trim();
  if (!body) return { ok: false, label: "No journal text to update" };

  let store = loadJournalStore();
  const existing = findJournalEntryForUpdate(store.entries, action);
  if (!existing) {
    // No prior freeform entry — create rather than inventing an update.
    return applyJournalEntry({
      name: "add_journal_entry",
      body,
      ...(action.title ? { title: action.title } : {}),
    });
  }

  const contentHtml = plainTextToJournalHtml(body);
  const title =
    (action.title ?? "").trim() ||
    deriveEntryTitle(contentHtml) ||
    existing.title ||
    "Journal entry";

  const entry: JournalEntry = {
    ...existing,
    title: title.slice(0, 120),
    contentHtml,
    updatedAt: new Date().toISOString(),
  };

  store = {
    ...store,
    entries: store.entries.map((e) => (e.id === entry.id ? entry : e)),
    activeEntryId: entry.id,
  };
  saveJournalStore(store, { source: "assistant-chat" });
  rememberChatJournalEntryId(entry.id);
  syncJournalCloud(store);

  return {
    ok: true,
    label: "Updated",
    items: [
      {
        id: entry.id,
        title: "Journal",
        meta: formatJournalEntryDate(entry.entryDate || entry.createdAt),
        subtitle: entry.title || "Untitled",
        body: stripHtmlToText(entry.contentHtml).trim() || undefined,
        href: journalEntryHref(entry),
      },
    ],
  };
}

function applyTodo(
  action: DisabledActionExtract<"add_todo">,
): AssistantActionResult {
  const title = action.title.trim();
  if (!title) return { ok: false, label: "Missing goal title" };

  let store = loadIdeateStore();
  const area = resolveLifeArea(store, action);
  if (!area) {
    const names = store.dreams
      .filter((d) => !isDemoIdeateDream(d))
      .map((d) => d.title.trim())
      .filter(Boolean)
      .slice(0, 6);
    const hint = names.length
      ? ` Try one of: ${names.join(", ")}.`
      : " Add a life area in Manifest first.";
    return {
      ok: false,
      label: `Couldn't find that life area.${hint}`,
    };
  }

  const wantsChecklistItem = Boolean(
    (action.parentTaskId ?? "").trim() ||
      (action.parentTaskTitle ?? "").trim(),
  );

  if (wantsChecklistItem) {
    const parent = resolveParentTask(store, area.id, action);
    if (!parent) {
      return {
        ok: false,
        label:
          "Couldn't find that parent goal. Add the goal first, then To Dos under it.",
      };
    }
    const siblings = store.todos.filter((t) => t.subtaskId === parent.id);
    const order =
      siblings.reduce((m, t) => Math.max(m, t.order), -1) + 1;
    const todo = createTodo(parent.id, title, order);
    store = upsertTodo(store, todo);
    saveIdeateStore(store);
    return {
      ok: true,
      label: `Added To Do under ${parent.title.trim() || "goal"}`,
      detail: previewSnippet(title),
      href: lifeAreaTasksHref(area.id, parent.id),
      linkLabel: "Open goal",
      items: [
        {
          id: todo.id,
          title: todo.title.trim() || "To Do",
          meta: parent.title.trim() || "goal",
          body: `Under ${parent.title.trim() || "goal"}`,
          href: lifeAreaTasksHref(area.id, parent.id),
        },
      ],
    };
  }

  // Ideate UI “goal” = IdeateSubtask (not a nested checklist To Do).
  const subtask = createSubtask(area.id, title);
  store = upsertSubtask(store, subtask);
  saveIdeateStore(store);

  return {
    ok: true,
    label: `Added goal to ${area.title.trim() || "life area"}`,
    detail: previewSnippet(title),
    href: lifeAreaTasksHref(area.id, subtask.id),
    linkLabel: "Open life area",
    items: [
      {
        id: subtask.id,
        title: subtask.title.trim() || "Goal",
        meta: "Goal",
        href: lifeAreaTasksHref(area.id, subtask.id),
      },
    ],
  };
}

function applyCreateMeditation(
  action: DisabledActionExtract<"create_meditation">,
): AssistantActionResult {
  const href = createMeditationHref({ path: "freeflow" });
  return {
    ok: true,
    label: "Create Meditation is ready",
    ...(action.summary?.trim()
      ? { detail: previewSnippet(action.summary) }
      : {}),
    href,
    linkLabel: "Open Create",
  };
}

function applyListGratitudes(
  action: DisabledActionExtract<"list_gratitudes">,
): AssistantActionResult {
  const store = loadJournalStore();
  const limit = Math.min(20, Math.max(1, action.limit ?? 7));
  const rows = store.entries
    .filter(isGratitudeEntry)
    .sort(
      (a, b) =>
        new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
    )
    .slice(0, limit);
  if (!rows.length) {
    return {
      ok: true,
      label: "No gratitudes yet",
      href: "/journal/gratitudes",
      linkLabel: "Open journal",
    };
  }
  return {
    ok: true,
    label: "Gratitudes",
    items: rows.map((e) => gratitudeResultItem(e)),
  };
}

function applyGetGratitude(
  action: DisabledActionExtract<"get_gratitude">,
): AssistantActionResult {
  const store = loadJournalStore();
  let entry: JournalEntry | undefined;
  if (action.id) {
    entry = store.entries.find(
      (e) => e.id === action.id && isGratitudeEntry(e),
    );
  } else if (action.date) {
    entry =
      findGratitudeEntryForLocalDate(store.entries, action.date) ?? undefined;
  }
  if (!entry) {
    return { ok: false, label: "Couldn't find that gratitude" };
  }
  return gratitudeResultFromEntry(entry, "Gratitudes");
}

function applyListJournalEntries(
  action: DisabledActionExtract<"list_journal_entries">,
): AssistantActionResult {
  const store = loadJournalStore();
  const limit = Math.min(20, Math.max(1, action.limit ?? 8));
  let rows = freeformJournalEntries(store.entries);
  if (action.folderId) {
    rows = rows.filter((e) => e.folderId === action.folderId);
  }
  rows = [...rows]
    .sort(
      (a, b) =>
        new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
    )
    .slice(0, limit);
  if (!rows.length) {
    return {
      ok: true,
      label: "No journal entries yet",
      href: "/journal/entries",
      linkLabel: "Open journal",
    };
  }
  return {
    ok: true,
    label: "Journal",
    items: rows.map((e) => ({
      id: e.id,
      title: "Journal",
      meta: formatJournalEntryDate(e.createdAt),
      subtitle: e.title || "Untitled",
      body: stripHtmlToText(e.contentHtml).trim() || undefined,
      href: journalEntryHref(e),
    })),
  };
}

function applyGetJournalEntry(
  action: DisabledActionExtract<"get_journal_entry">,
): AssistantActionResult {
  const store = loadJournalStore();
  const entry = freeformJournalEntries(store.entries).find(
    (e) => e.id === action.id,
  );
  if (!entry) return { ok: false, label: "Couldn't find that journal entry" };
  const item = {
    id: entry.id,
    title: "Journal",
    meta: formatJournalEntryDate(entry.entryDate || entry.createdAt),
    subtitle: entry.title || "Untitled",
    body: stripHtmlToText(entry.contentHtml).trim() || undefined,
    href: journalEntryHref(entry),
  };
  return {
    ok: true,
    label: "Journal",
    items: [item],
    sources: [
      {
        kind: "journal",
        id: entry.id,
        label: item.meta ? `Journal ${item.meta}` : "Journal",
        href: item.href,
      },
    ],
  };
}

async function applyGetJournalInsights(): Promise<AssistantActionResult> {
  try {
    const insights = await fetchJournalInsightsRemote();
    if (!insights?.topics?.length) {
      return {
        ok: true,
        label: "No journal insights yet",
        href: "/journal/insights",
        linkLabel: "Open insights",
      };
    }
    return {
      ok: true,
      label: "Journal insights",
      items: insights.topics.slice(0, 6).map((t) => ({
        id: t.topicId,
        title: t.topicId.replace(/_/g, " "),
        meta: "Insight",
        body: stripHtmlToText(t.summaryMarkdown).replace(/[#*_`]/g, "").trim(),
        href: "/journal/insights",
      })),
    };
  } catch (e) {
    return {
      ok: false,
      label: e instanceof Error ? e.message : "Couldn't load insights",
    };
  }
}

async function applyRunJournalInsights(): Promise<AssistantActionResult> {
  try {
    const insights = await runJournalInsightsRemote({ mode: "update" });
    if (!insights.topics?.length) {
      return {
        ok: true,
        label: "Refreshed journal insights",
        href: "/journal/insights",
        linkLabel: "Open insights",
      };
    }
    return {
      ok: true,
      label: "Refreshed journal insights",
      items: insights.topics.slice(0, 6).map((t) => ({
        id: t.topicId,
        title: t.topicId.replace(/_/g, " "),
        meta: "Insight",
        body: stripHtmlToText(t.summaryMarkdown).replace(/[#*_`]/g, "").trim(),
        href: "/journal/insights",
      })),
    };
  } catch (e) {
    return {
      ok: false,
      label: e instanceof Error ? e.message : "Couldn't refresh insights",
    };
  }
}

async function applyListWeeklyLetters(): Promise<AssistantActionResult> {
  try {
    const { letters } = await listJournalWeeklyLettersRemote();
    if (!letters.length) {
      return {
        ok: true,
        label: "No weekly letters yet",
        href: "/journal/insights",
        linkLabel: "Open weekly",
      };
    }
    return {
      ok: true,
      label: `${letters.length} weekly letter${letters.length === 1 ? "" : "s"}`,
      items: letters.slice(0, 8).map((l) => ({
        id: l.weekKey,
        title: l.weekKey,
        meta: "Weekly letter",
        body:
          l.weekStart && l.weekEnd
            ? `${l.weekStart} → ${l.weekEnd}`
            : undefined,
        href: `/journal/insights/${encodeURIComponent(l.weekKey)}`,
      })),
    };
  } catch (e) {
    return {
      ok: false,
      label: e instanceof Error ? e.message : "Couldn't list weekly letters",
    };
  }
}

async function applyGetWeeklyReflection(
  action: DisabledActionExtract<"get_weekly_reflection">,
): Promise<AssistantActionResult> {
  try {
    const res = await fetchJournalWeeklyReflectionRemote(
      action.weekKey ? { week: action.weekKey } : undefined,
    );
    if (!res.reflection) {
      return {
        ok: true,
        label: "No weekly reflection for that week",
        href: "/journal/insights",
        linkLabel: "Open weekly",
      };
    }
    const href = res.weekKey
      ? `/journal/insights/${encodeURIComponent(res.weekKey)}`
      : "/journal/insights";
    return {
      ok: true,
      label: "Weekly reflection",
      items: [
        {
          id: res.weekKey || "week",
          title: res.weekKey || "This week",
          meta: "Weekly letter",
          body: fillLetterNamePlaceholder(
            res.reflection.letterMarkdown,
            getMedimadeSessionDisplayName(),
          )
            .replace(/[#*_`]/g, "")
            .trim(),
          href,
        },
      ],
    };
  } catch (e) {
    return {
      ok: false,
      label: e instanceof Error ? e.message : "Couldn't load weekly reflection",
    };
  }
}

function resolveLifeAreaFlexible(
  store: IdeateStoreV2,
  opts: { lifeAreaId?: string; lifeAreaTitle?: string; id?: string; title?: string },
) {
  const id = (opts.lifeAreaId ?? opts.id ?? "").trim();
  if (id) {
    const byId = store.dreams.find((d) => d.id === id);
    if (byId) return byId;
  }
  const needle = (opts.lifeAreaTitle ?? opts.title ?? "").trim().toLowerCase();
  if (!needle) return null;
  const dreams = store.dreams.filter((d) => !isDemoIdeateDream(d));
  const pool = dreams.length ? dreams : store.dreams;
  const exact = pool.find((d) => d.title.trim().toLowerCase() === needle);
  if (exact) return exact;
  return (
    pool.find((d) => {
      const t = d.title.trim().toLowerCase();
      return t.includes(needle) || needle.includes(t);
    }) ?? null
  );
}

function applyListLifeAreas(): AssistantActionResult {
  const store = loadIdeateStore();
  const areas = store.dreams.filter((d) => !isDemoIdeateDream(d));
  if (!areas.length) {
    return {
      ok: true,
      label: "No life areas yet",
      href: "/manifest",
      linkLabel: "Open Manifest",
    };
  }
  return {
    ok: true,
    label: `${areas.length} life area${areas.length === 1 ? "" : "s"}`,
    items: areas.map((d) => {
      const goals = store.subtasks.filter((s) => s.projectId === d.id);
      const openTodos = store.todos.filter(
        (t) => !t.isChecked && goals.some((g) => g.id === t.subtaskId),
      );
      return {
        id: d.id,
        title: d.title.trim() || "Untitled",
        meta: "Life area",
        body: `${goals.length} goal${goals.length === 1 ? "" : "s"} · ${openTodos.length} open To Do${openTodos.length === 1 ? "" : "s"}`,
        href: lifeAreaHref(d),
      };
    }),
  };
}

function applyGetLifeArea(
  action: DisabledActionExtract<"get_life_area">,
): AssistantActionResult {
  const store = loadIdeateStore();
  const area = resolveLifeAreaFlexible(store, action);
  if (!area) return { ok: false, label: "Couldn't find that life area" };
  const goals = store.subtasks.filter((s) => s.projectId === area.id);
  const openTodos = store.todos.filter(
    (t) =>
      !t.isChecked &&
      goals.some((g) => g.id === t.subtaskId),
  );
  return {
    ok: true,
    label: "Life area",
    items: [
      {
        id: area.id,
        title: area.title.trim() || "Untitled",
        meta: "Life area",
        body: [
          area.dreamText?.trim() || undefined,
          `${goals.length} goal${goals.length === 1 ? "" : "s"} · ${openTodos.length} open To Do${openTodos.length === 1 ? "" : "s"}`,
        ]
          .filter(Boolean)
          .join("\n\n"),
        href: lifeAreaHref(area),
      },
    ],
  };
}

function applyCreateLifeArea(
  action: DisabledActionExtract<"create_life_area">,
): AssistantActionResult {
  const title = action.title.trim();
  if (!title) return { ok: false, label: "Missing life area title" };
  let store = loadIdeateStore();
  const dream = createPlanDream({
    title,
    ...(action.description?.trim()
      ? { dreamText: action.description.trim(), firstThought: action.description.trim() }
      : {}),
  });
  store = upsertDream(store, dream);
  saveIdeateStore(store);
  return {
    ok: true,
    label: "Created life area",
    detail: previewSnippet(title),
    href: lifeAreaHref(dream),
    linkLabel: "Open",
  };
}

function applyPutLifeArea(
  action: DisabledActionExtract<"put_life_area">,
): AssistantActionResult {
  let store = loadIdeateStore();
  const existing = store.dreams.find((d) => d.id === action.id);
  if (!existing) return { ok: false, label: "Couldn't find that life area" };
  const next = {
    ...existing,
    ...(action.title?.trim() ? { title: action.title.trim() } : {}),
    ...(action.description?.trim()
      ? {
          dreamText: action.description.trim(),
          firstThought: action.description.trim(),
        }
      : {}),
    updatedAt: new Date().toISOString(),
  };
  store = upsertDream(store, next);
  saveIdeateStore(store);
  return {
    ok: true,
    label: "Updated life area",
    detail: previewSnippet(next.title),
    href: lifeAreaHref(next),
    linkLabel: "Open",
  };
}

function applyListTodos(
  action: DisabledActionExtract<"list_todos">,
): AssistantActionResult {
  const store = loadIdeateStore();
  const area = resolveLifeAreaFlexible(store, action);
  if (!area && (action.lifeAreaId || action.lifeAreaTitle)) {
    return { ok: false, label: "Couldn't find that life area" };
  }
  const goals = area
    ? store.subtasks.filter((s) => s.projectId === area.id)
    : store.subtasks;
  const goalIds = new Set(goals.map((g) => g.id));
  let todos = store.todos.filter((t) => goalIds.has(t.subtaskId));
  if (action.openOnly) todos = todos.filter((t) => !t.isChecked);
  if (!todos.length) {
    return {
      ok: true,
      label: "No To Dos found",
      href: area
        ? `${lifeAreaHref(area)}?tab=steps`
        : "/manifest",
      linkLabel: "Open Manifest",
    };
  }
  return {
    ok: true,
    label: `${todos.length} To Do${todos.length === 1 ? "" : "s"}`,
    items: todos.slice(0, 12).map((t) => {
      const parent = store.subtasks.find((s) => s.id === t.subtaskId);
      return {
        id: t.id,
        title: t.title.trim() || "To Do",
        meta: t.isChecked ? "Done" : parent?.title?.trim() || "To Do",
        body: parent
          ? `Under ${parent.title.trim() || "goal"}`
          : undefined,
        href: parent
          ? lifeAreaTasksHref(parent.projectId, parent.id)
          : area
            ? `${lifeAreaHref(area)}?tab=steps`
            : "/manifest",
      };
    }),
  };
}

function applyPutTodo(
  action: DisabledActionExtract<"put_todo">,
): AssistantActionResult {
  let store = loadIdeateStore();
  const findNeedle = (
    action.match ??
    (!action.todoId ? action.title : undefined) ??
    ""
  ).trim();

  let todo = resolveChecklistTodo(store, {
    todoId: action.todoId,
    title: findNeedle || undefined,
    lifeAreaId: action.lifeAreaId,
    lifeAreaTitle: action.lifeAreaTitle,
  });

  if (!todo) {
    const goalId = (action.todoId ?? "").trim();
    const goal = goalId
      ? store.subtasks.find((s) => s.id === goalId)
      : null;
    if (!goal) return { ok: false, label: "Couldn't find that To Do" };
    const next = {
      ...goal,
      ...(action.title?.trim() ? { title: action.title.trim() } : {}),
      ...(action.checked != null
        ? {
            status: action.checked
              ? ("done" as const)
              : ("not_started" as const),
          }
        : {}),
      updatedAt: new Date().toISOString(),
    };
    store = upsertSubtask(store, next);
    saveIdeateStore(store);
    return {
      ok: true,
      label: "Updated goal",
      detail: previewSnippet(next.title),
      href: lifeAreaTasksHref(goal.projectId, goal.id),
      linkLabel: "Open",
    };
  }

  let nextParentId = todo.subtaskId;
  const moveTo = (action.parentTaskTitle ?? "").trim();
  if (moveTo) {
    const currentParent = store.subtasks.find((s) => s.id === todo!.subtaskId);
    const areaId =
      currentParent?.projectId ||
      resolveLifeAreaFlexible(store, {
        lifeAreaId: action.lifeAreaId,
        lifeAreaTitle: action.lifeAreaTitle,
      })?.id;
    if (!areaId) {
      return { ok: false, label: "Couldn't find that life area for the move" };
    }
    const parent = resolveParentTask(store, areaId, {
      name: "add_todo",
      title: "_",
      parentTaskTitle: moveTo,
      lifeAreaId: areaId,
    });
    if (!parent) {
      return {
        ok: false,
        label:
          "Couldn't find that parent goal. Add the goal first, then move the To Do under it.",
      };
    }
    nextParentId = parent.id;
  }

  const rename =
    action.match && action.title?.trim()
      ? action.title.trim()
      : action.todoId && action.title?.trim()
        ? action.title.trim()
        : todo.title;

  const next = {
    ...todo,
    title: rename,
    subtaskId: nextParentId,
    ...(action.checked != null
      ? {
          isChecked: action.checked,
          checkedAt: action.checked ? new Date().toISOString() : null,
          wasUnchecked: action.checked ? false : true,
        }
      : {}),
  };
  store = upsertTodo(store, next);
  saveIdeateStore(store);
  const parent = store.subtasks.find((s) => s.id === next.subtaskId);
  const moved = nextParentId !== todo.subtaskId;
  return {
    ok: true,
    label:
      action.checked === true
        ? "Marked To Do done"
        : moved
          ? `Moved To Do under ${parent?.title.trim() || "goal"}`
          : "Updated To Do",
    detail: previewSnippet(next.title),
    href: parent
      ? lifeAreaTasksHref(parent.projectId, parent.id)
      : "/manifest",
    linkLabel: "Open",
  };
}

function applyDeleteTodo(
  action: DisabledActionExtract<"delete_todo">,
): AssistantActionResult {
  let store = loadIdeateStore();
  const todo = resolveChecklistTodo(store, {
    todoId: action.todoId,
    title: action.title,
    parentTaskTitle: action.parentTaskTitle,
    lifeAreaId: action.lifeAreaId,
    lifeAreaTitle: action.lifeAreaTitle,
  });
  if (!todo) return { ok: false, label: "Couldn't find that To Do" };
  const title = todo.title;
  const parent = store.subtasks.find((s) => s.id === todo.subtaskId);
  store = deleteTodo(store, todo.id);
  saveIdeateStore(store);
  return {
    ok: true,
    label: "Removed To Do",
    detail: previewSnippet(title),
    href: parent
      ? lifeAreaTasksHref(parent.projectId, parent.id)
      : "/manifest",
    linkLabel: "Open",
  };
}

function applyGetIdeateStore(): AssistantActionResult {
  const store = loadIdeateStore();
  const areas = store.dreams.filter((d) => !isDemoIdeateDream(d));
  const openTodos = store.todos.filter((t) => !t.isChecked).length;
  return {
    ok: true,
    label: "Manifest snapshot",
    items: [
      {
        title: "Manifest",
        meta: "Snapshot",
        body: `${areas.length} areas · ${store.subtasks.length} goals · ${openTodos} open To Dos`,
        href: "/manifest",
      },
      ...areas.slice(0, 6).map((d) => ({
        id: d.id,
        title: d.title.trim() || "Untitled",
        meta: "Life area",
        href: lifeAreaHref(d),
      })),
    ],
  };
}

async function applyPutIdeateStore(): Promise<AssistantActionResult> {
  try {
    if (!getMedimadeSessionJwt()) {
      return {
        ok: false,
        label: "Sign in to sync Manifest to the cloud",
      };
    }
    const { scheduleIdeateCloudPush } = await import("@/lib/ideate-cloud");
    scheduleIdeateCloudPush(0);
    return {
      ok: true,
      label: "Syncing Manifest to cloud",
      href: "/manifest",
      linkLabel: "Open Manifest",
    };
  } catch (e) {
    return {
      ok: false,
      label: e instanceof Error ? e.message : "Couldn't sync Manifest",
    };
  }
}

function applyListVisionBoard(): AssistantActionResult {
  const board = loadIdeateVisionBoardStore();
  const items = board.items ?? [];
  if (!items.length) {
    return {
      ok: true,
      label: "Vision board is empty",
      href: "/manifest/vision-board",
      linkLabel: "Open vision board",
    };
  }
  return {
    ok: true,
    label: `${items.length} vision item${items.length === 1 ? "" : "s"}`,
    items: items.slice(0, 10).map((i) => ({
      id: i.id,
      title: i.label?.trim() || "Vision item",
      meta: "Vision board",
      body: i.prompt?.trim() || undefined,
      href: "/manifest/vision-board",
    })),
  };
}

async function applyListLibrary(
  action: DisabledActionExtract<"list_library">,
): Promise<AssistantActionResult> {
  try {
    let items = await listLibraryMeditations();
    if (action.favouritesOnly) {
      items = items.filter((m) => m.favourite === true);
    }
    const limit = Math.min(20, Math.max(1, action.limit ?? 8));
    items = items.slice(0, limit);
    if (!items.length) {
      return {
        ok: true,
        label: action.favouritesOnly
          ? "No favourites yet"
          : "Library is empty",
        href: "/meditate/library/creations",
        linkLabel: "Open library",
      };
    }
    return {
      ok: true,
      label: `${items.length} meditation${items.length === 1 ? "" : "s"}`,
      items: items.map((m) => {
        const focus = m.sk || m.s3Key;
        return {
          id: focus,
          title: m.title || "Untitled",
          meta: [m.meditationStyle, m.favourite ? "Favourite" : null]
            .filter(Boolean)
            .join(" · ") || "Meditation",
          body: m.description?.trim() || undefined,
          href: `/meditate/library/creations?focus=${encodeURIComponent(focus)}`,
        };
      }),
    };
  } catch (e) {
    return {
      ok: false,
      label: e instanceof Error ? e.message : "Couldn't list library",
    };
  }
}

async function applyGetMeditation(
  action: DisabledActionExtract<"get_meditation">,
): Promise<AssistantActionResult> {
  try {
    const items = await listLibraryMeditations();
    const m = items.find(
      (x) => x.sk === action.sk || x.id === action.sk || x.s3Key === action.sk,
    );
    if (!m) return { ok: false, label: "Couldn't find that meditation" };
    const focus = m.sk || m.s3Key;
    return {
      ok: true,
      label: "Meditation",
      items: [
        {
          id: focus,
          title: m.title || "Meditation",
          meta: m.meditationStyle?.trim() || "Meditation",
          body: [m.description?.trim(), m.scriptText?.trim()?.slice(0, 600)]
            .filter(Boolean)
            .join("\n\n"),
          href: `/meditate/library/creations?focus=${encodeURIComponent(focus)}`,
        },
      ],
    };
  } catch (e) {
    return {
      ok: false,
      label: e instanceof Error ? e.message : "Couldn't load meditation",
    };
  }
}

async function applyPutMeditationFavourite(
  action: DisabledActionExtract<"put_meditation_favourite">,
): Promise<AssistantActionResult> {
  try {
    await patchMeditationFavourite(action.sk, action.favourite);
    return {
      ok: true,
      label: action.favourite ? "Added to favourites" : "Removed from favourites",
      href: `/meditate/library/creations?focus=${encodeURIComponent(action.sk)}`,
      linkLabel: "Open",
    };
  } catch (e) {
    return {
      ok: false,
      label: e instanceof Error ? e.message : "Couldn't update favourite",
    };
  }
}

async function applyPutMeditationArchived(
  action: DisabledActionExtract<"put_meditation_archived">,
): Promise<AssistantActionResult> {
  try {
    await patchMeditationArchived(action.sk, action.archived);
    return {
      ok: true,
      label: action.archived ? "Archived meditation" : "Restored meditation",
      href: "/meditate/library/creations",
      linkLabel: "Open library",
    };
  } catch (e) {
    return {
      ok: false,
      label: e instanceof Error ? e.message : "Couldn't update archive",
    };
  }
}

async function applyPutMeditationPublic(
  action: DisabledActionExtract<"put_meditation_public">,
): Promise<AssistantActionResult> {
  try {
    await patchMeditationPublic(action.sk, action.isPublic);
    return {
      ok: true,
      label: action.isPublic ? "Made meditation public" : "Made meditation private",
      href: `/meditate/library/creations?focus=${encodeURIComponent(action.sk)}`,
      linkLabel: "Open",
    };
  } catch (e) {
    return {
      ok: false,
      label: e instanceof Error ? e.message : "Couldn't update public flag",
    };
  }
}

function applyPlayMeditation(
  action: Extract<AssistantAction, { name: "play_meditation" }>,
): AssistantActionResult {
  const href = `/meditate/library/creations?focus=${encodeURIComponent(action.sk)}&play=1&fromChat=1`;
  return {
    ok: true,
    label: "Play this meditation",
    detail: "Opens library player with this chat attached",
    href,
    linkLabel: "Play",
  };
}

async function applyListPrograms(): Promise<AssistantActionResult> {
  try {
    const programs = await listLibraryPrograms();
    if (!programs.length) {
      return {
        ok: true,
        label: "No programs yet",
        href: "/meditate/library/creations",
        linkLabel: "Open library",
      };
    }
    return {
      ok: true,
      label: `${programs.length} program${programs.length === 1 ? "" : "s"}`,
      items: programs.slice(0, 8).map((p) => ({
        id: p.id,
        title: p.title || p.id,
        meta: "Program",
        body: p.description?.trim() || undefined,
        href: "/meditate/library/creations",
      })),
    };
  } catch (e) {
    return {
      ok: false,
      label: e instanceof Error ? e.message : "Couldn't list programs",
    };
  }
}

function withFromChat(href: string): string {
  return `${href}${href.includes("?") ? "&" : "?"}fromChat=1`;
}

function applyNavigateCreateByType(
  action: Extract<AssistantAction, { name: "navigate_create_by_type" }>,
): AssistantActionResult {
  const href = withFromChat(createMeditationHref({ path: "style" }));
  return {
    ok: true,
    label: "Create a meditation from this",
    detail: action.style?.trim()
      ? previewSnippet(action.style)
      : "Opens Create with this chat attached",
    href,
    linkLabel: "Open",
  };
}

function applyNavigateCreateFromJournal(
  action: Extract<AssistantAction, { name: "navigate_create_from_journal" }>,
): AssistantActionResult {
  let href = createMeditationHref({ path: "journalReflect" });
  if (action.entryId?.trim()) {
    href += `${href.includes("?") ? "&" : "?"}entryId=${encodeURIComponent(action.entryId.trim())}`;
  }
  href = withFromChat(href);
  return {
    ok: true,
    label: "Create a meditation from this",
    detail: "Opens Create with this chat attached",
    href,
    linkLabel: "Open",
  };
}

function applyNavigateCreateFromIdea(
  action: Extract<AssistantAction, { name: "navigate_create_from_idea" }>,
): AssistantActionResult {
  let href = createMeditationHref({ path: "goal" });
  if (action.lifeAreaId?.trim()) {
    href += `${href.includes("?") ? "&" : "?"}lifeAreaId=${encodeURIComponent(action.lifeAreaId.trim())}`;
  }
  href = withFromChat(href);
  return {
    ok: true,
    label: "Create a meditation from this",
    detail: "Opens Create with this chat attached",
    href,
    linkLabel: "Open",
  };
}

async function applyListSounds(): Promise<AssistantActionResult> {
  try {
    const beds = await listBackgroundAudio();
    return {
      ok: true,
      label: "Background sounds",
      items: [
        {
          title: "Sounds library",
          meta: "Sounds",
          body: [
            `Nature ${beds.nature?.length ?? 0}`,
            `Music ${beds.music?.length ?? 0}`,
            `Drums ${beds.drums?.length ?? 0}`,
            `Noise ${beds.noise?.length ?? 0}`,
          ].join(" · "),
          href: "/meditate/sounds",
        },
      ],
    };
  } catch (e) {
    return {
      ok: false,
      label: e instanceof Error ? e.message : "Couldn't list sounds",
    };
  }
}

function applyListSoundMixes(): AssistantActionResult {
  const store = loadMixerPresetStore();
  if (!store.presets.length) {
    return {
      ok: true,
      label: "No saved mixes yet",
      href: "/meditate/sounds",
      linkLabel: "Open sounds",
    };
  }
  return {
    ok: true,
    label: `${store.presets.length} saved mix${store.presets.length === 1 ? "" : "es"}`,
    items: store.presets.map((p) => ({
      id: p.id,
      title: p.name,
      meta: "Sound mix",
      href: "/meditate/sounds",
    })),
  };
}

function applyPutSoundMix(
  action: DisabledActionExtract<"put_sound_mix">,
): AssistantActionResult {
  const store = loadMixerPresetStore();
  const existing = action.id
    ? store.presets.find((p) => p.id === action.id)
    : undefined;
  const now = new Date().toISOString();
  const base = existing ?? newMixerPreset(action.mixName);
  const next = {
    ...base,
    name: action.mixName.trim() || base.name,
    updatedAt: now,
    ...(action.natureKey != null ? { natureKey: action.natureKey } : {}),
    ...(action.musicKey != null ? { musicKey: action.musicKey } : {}),
    ...(action.drumsKey != null ? { drumsKey: action.drumsKey } : {}),
    ...(action.noiseKey != null ? { noiseKey: action.noiseKey } : {}),
    ...(action.natureGain != null ? { natureGain: action.natureGain } : {}),
    ...(action.musicGain != null ? { musicGain: action.musicGain } : {}),
    ...(action.drumsGain != null ? { drumsGain: action.drumsGain } : {}),
    ...(action.noiseGain != null ? { noiseGain: action.noiseGain } : {}),
  };
  const presets = existing
    ? store.presets.map((p) => (p.id === existing.id ? next : p))
    : [...store.presets, next];
  saveMixerPresetStore({
    version: 1,
    activeId: next.id,
    presets,
  });
  return {
    ok: true,
    label: existing ? "Updated sound mix" : "Saved sound mix",
    detail: previewSnippet(next.name),
    href: "/meditate/sounds",
    linkLabel: "Open sounds",
  };
}

function applyGetFocusSession(): AssistantActionResult {
  const hint = readFocusChatRunningHint();
  return {
    ok: true,
    label: "Focus session",
    items: [
      {
        title: hint.task || "Focus",
        meta: "Focus",
        body: `${hint.sessionsToday} session${hint.sessionsToday === 1 ? "" : "s"} today`,
        href: "/manifest/focus",
      },
    ],
  };
}

function applyStartFocus(
  action: DisabledActionExtract<"start_focus">,
): AssistantActionResult {
  const minutes =
    action.minutes && action.minutes > 0
      ? Math.min(120, action.minutes)
      : undefined;
  if (action.todoId?.trim()) {
    writeFocusSessionHandoff({ v: 1, subtaskId: action.todoId.trim() });
  }
  dispatchFocusChatControl({
    cmd: "start",
    ...(minutes != null ? { minutes } : {}),
  });
  const href = action.todoId?.trim()
    ? focusMyHrefFromIdeate()
    : minutes != null
      ? `/manifest/focus?minutes=${minutes}&autoStart=1`
      : "/manifest/focus?autoStart=1";
  return {
    ok: true,
    label: minutes != null ? `Start ${minutes}-min Focus` : "Start Focus",
    href,
    linkLabel: "Open Focus",
  };
}

function applyPauseFocus(): AssistantActionResult {
  dispatchFocusChatControl({ cmd: "pause" });
  return {
    ok: true,
    label: "Pause Focus",
    href: "/manifest/focus",
    linkLabel: "Open Focus",
  };
}

function applyStopFocus(): AssistantActionResult {
  dispatchFocusChatControl({ cmd: "stop" });
  return {
    ok: true,
    label: "Stop Focus",
    href: "/manifest/focus",
    linkLabel: "Open Focus",
  };
}

function applyNavigate(
  action: Extract<AssistantAction, { name: "navigate" }>,
): AssistantActionResult {
  const raw = action.href.trim();
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.includes("://")) {
    return { ok: false, label: "Invalid in-app path" };
  }
  const allowedPrefixes = [
    "/journal",
    "/manifest",
    "/meditate",
    "/focus",
    "/account",
    "/home",
    "/chat",
    "/library",
  ];
  if (!allowedPrefixes.some((p) => raw === p || raw.startsWith(`${p}/`))) {
    return { ok: false, label: "That route isn’t available from chat" };
  }
  return {
    ok: true,
    label: "Ready to open",
    detail: previewSnippet(raw, 80),
    href: raw,
    linkLabel: "Open",
  };
}

async function applyGetDailyStatus(): Promise<AssistantActionResult> {
  try {
    const status = await fetchDashboardDailyStatus();
    return {
      ok: true,
      label: "Daily status",
      items: [
        {
          title: `Streak ${status.fullStreak}`,
          meta: "Today",
          body: [
            `Gratitude ${status.gratitude ? "✓" : "—"}`,
            `Meditation ${status.meditation ? "✓" : "—"}`,
            `Life area ${status.lifeArea ? "✓" : "—"}`,
          ].join(" · "),
          href: "/home",
        },
      ],
    };
  } catch (e) {
    return {
      ok: false,
      label: e instanceof Error ? e.message : "Couldn't load daily status",
    };
  }
}

async function applyPutDailyCheck(
  action: DisabledActionExtract<"put_daily_check">,
): Promise<AssistantActionResult> {
  try {
    await putDashboardDailyManualCheck({
      dateKey: localDateKey(),
      pillar: action.key,
      checked: action.done,
    });
    return {
      ok: true,
      label: action.done
        ? `Marked ${action.key} done`
        : `Cleared ${action.key} check`,
      href: "/home",
      linkLabel: "Open home",
    };
  } catch (e) {
    return {
      ok: false,
      label: e instanceof Error ? e.message : "Couldn't update daily check",
    };
  }
}

/** Apply a single assistant ACTION against local stores / routes. */
export async function executeAssistantAction(
  action: AssistantAction,
): Promise<AssistantActionResult> {
  try {
    switch (action.name) {
      
// DISABLED — chat context scope part 1
// case "add_gratitude":
//         return applyGratitudeAdd(action);

      
// DISABLED — chat context scope part 1
// case "update_gratitude":
//         return applyGratitudeUpdate(action);

      
// DISABLED — chat context scope part 1
// case "add_journal_entry":
//         return applyJournalEntry(action);

      
// DISABLED — chat context scope part 1
// case "update_journal_entry":
//         return applyJournalUpdate(action);

      
// DISABLED — chat context scope part 1
// case "list_gratitudes":
//         return applyListGratitudes(action);

      
// DISABLED — chat context scope part 1
// case "get_gratitude":
//         return applyGetGratitude(action);

      
// DISABLED — chat context scope part 1
// case "list_journal_entries":
//         return applyListJournalEntries(action);

      
// DISABLED — chat context scope part 1
// case "get_journal_entry":
//         return applyGetJournalEntry(action);

      
// DISABLED — chat context scope part 1
// case "get_journal_insights":
//         return applyGetJournalInsights();

      
// DISABLED — chat context scope part 1
// case "run_journal_insights":
//         return applyRunJournalInsights();

      
// DISABLED — chat context scope part 1
// case "list_weekly_letters":
//         return applyListWeeklyLetters();

      
// DISABLED — chat context scope part 1
// case "get_weekly_reflection":
//         return applyGetWeeklyReflection(action);

      
// DISABLED — chat context scope part 1
// case "add_todo":
//         return applyTodo(action);

      
// DISABLED — chat context scope part 1
// case "list_life_areas":
//         return applyListLifeAreas();

      
// DISABLED — chat context scope part 1
// case "get_life_area":
//         return applyGetLifeArea(action);

      
// DISABLED — chat context scope part 1
// case "create_life_area":
//         return applyCreateLifeArea(action);

      
// DISABLED — chat context scope part 1
// case "put_life_area":
//         return applyPutLifeArea(action);

      
// DISABLED — chat context scope part 1
// case "list_todos":
//         return applyListTodos(action);

      
// DISABLED — chat context scope part 1
// case "put_todo":
//         return applyPutTodo(action);

      
// DISABLED — chat context scope part 1
// case "delete_todo":
//         return applyDeleteTodo(action);

      
// DISABLED — chat context scope part 1
// case "get_ideate_store":
//         return applyGetIdeateStore();

      
// DISABLED — chat context scope part 1
// case "put_ideate_store":
//         return applyPutIdeateStore();

      
// DISABLED — chat context scope part 1
// case "list_vision_board":
//         return applyListVisionBoard();

      
// DISABLED — chat context scope part 1
// case "create_meditation":
//         return applyCreateMeditation(action);

      
// DISABLED — chat context scope part 1
// case "list_library":
//         return applyListLibrary(action);

      
// DISABLED — chat context scope part 1
// case "get_meditation":
//         return applyGetMeditation(action);

      
// DISABLED — chat context scope part 1
// case "put_meditation_favourite":
//         return applyPutMeditationFavourite(action);

      
// DISABLED — chat context scope part 1
// case "put_meditation_archived":
//         return applyPutMeditationArchived(action);

      
// DISABLED — chat context scope part 1
// case "put_meditation_public":
//         return applyPutMeditationPublic(action);

      case "play_meditation":
        return applyPlayMeditation(action);
      
// DISABLED — chat context scope part 1
// case "list_programs":
//         return applyListPrograms();

      case "navigate_create_by_type":
        return applyNavigateCreateByType(action);
      case "navigate_create_from_journal":
        return applyNavigateCreateFromJournal(action);
      case "navigate_create_from_idea":
        return applyNavigateCreateFromIdea(action);
      
// DISABLED — chat context scope part 1
// case "list_sounds":
//         return applyListSounds();

      
// DISABLED — chat context scope part 1
// case "list_sound_mixes":
//         return applyListSoundMixes();

      
// DISABLED — chat context scope part 1
// case "put_sound_mix":
//         return applyPutSoundMix(action);

      
// DISABLED — chat context scope part 1
// case "get_focus_session":
//         return applyGetFocusSession();

      
// DISABLED — chat context scope part 1
// case "start_focus":
//         return applyStartFocus(action);

      
// DISABLED — chat context scope part 1
// case "pause_focus":
//         return applyPauseFocus();

      
// DISABLED — chat context scope part 1
// case "stop_focus":
//         return applyStopFocus();

      case "navigate":
        return applyNavigate(action);
      
// DISABLED — chat context scope part 1
// case "get_daily_status":
//         return applyGetDailyStatus();

      
// DISABLED — chat context scope part 1
// case "put_daily_check":
//         return applyPutDailyCheck(action);

      case "propose_heal":
        return applyPropose("heal", action);
      case "propose_tracker":
        return applyPropose("tracker", action);
      case "propose_life_area":
        return applyPropose("life_area", action);
      case "propose_journal":
        return applyPropose("journal", action);
      
      default: {
        const _exhaustive: never = action;
        return { ok: false, label: `Unknown action: ${String(_exhaustive)}` };
      }
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Action failed";
    return { ok: false, label: msg };
  }
}

function applyPropose(
  kind: "heal" | "tracker" | "life_area" | "journal",
  action:
    | Extract<AssistantAction, { name: "propose_heal" }>
    | Extract<AssistantAction, { name: "propose_tracker" }>
    | Extract<AssistantAction, { name: "propose_life_area" }>
    | Extract<AssistantAction, { name: "propose_journal" }>,
): AssistantActionResult {
  const tracker =
    action.name === "propose_tracker"
      ? (action as Extract<AssistantAction, { name: "propose_tracker" }>)
      : null;
  const heal =
    action.name === "propose_heal"
      ? (action as Extract<AssistantAction, { name: "propose_heal" }>)
      : null;
  const sug = buildProposeSuggestion({
    kind,
    title: action.title,
    journalIdsCsv: action.journalIds,
    messageIdsCsv: action.messageIds,
    chatMentionCount: action.chatCount,
    lifeAreaId: tracker?.lifeAreaId,
    lifeAreaTitle: tracker?.lifeAreaTitle,
    parentTaskId: tracker?.parentTaskId,
    parentTaskTitle: tracker?.parentTaskTitle,
    sensitive: heal?.sensitive === true,
    carryingKind: heal?.carryingKind,
  });
  if (!sug) {
    return { ok: false, label: "Suggestion skipped" };
  }
  return {
    ok: true,
    label: `Suggestion · ${kind}`,
    detail: sug.title,
    suggestion: sug,
    sources: journalSourceChips(sug.basedOnJournalIds),
  };
}

export async function executeAssistantActions(
  actions: AssistantAction[],
  opts?: { maxTools?: number },
): Promise<AssistantActionResult[]> {
  const capped = actions.slice(0, opts?.maxTools ?? 1);
  const out: AssistantActionResult[] = [];
  for (const action of capped) {
    out.push(await executeAssistantAction(action));
  }
  return out;
}

/**
 * Compact ground-truth block appended to the assistant API turn so the model
 * can refer to ordinals ("last one", "second") on the next user message.
 * Not shown in the UI (only `apiThread` content).
 */
export function formatActionResultsForApiThread(
  results: AssistantActionResult[],
): string {
  if (!results.length) return "";
  const blocks: string[] = [];
  for (const r of results) {
    const status = r.ok ? "ok" : "error";
    const head = [`[${status}] ${r.label}`];
    if (r.detail?.trim()) head.push(r.detail.trim());
    if (r.items?.length) {
      for (const item of r.items) {
        const titleBits = [item.title, item.meta, item.subtitle]
          .map((s) => s?.trim())
          .filter(Boolean);
        const lines = (item.lines ?? [])
          .map((l) => l.trim())
          .filter(Boolean);
        if (lines.length) {
          blocks.push(
            [
              ...head,
              titleBits.length ? titleBits.join(" · ") : null,
              ...lines.map((l, i) => `${i + 1}. ${l}`),
            ]
              .filter(Boolean)
              .join("\n"),
          );
        } else {
          const body = item.body?.trim();
          blocks.push(
            [
              ...head,
              titleBits.length ? titleBits.join(" · ") : null,
              body ? body.slice(0, 400) : null,
            ]
              .filter(Boolean)
              .join("\n"),
          );
        }
      }
    } else {
      blocks.push(head.filter(Boolean).join(" — "));
    }
  }
  if (!blocks.length) return "";
  return `[[ACTION_RESULT]]\n${blocks.join("\n---\n")}\n[[/ACTION_RESULT]]`;
}
