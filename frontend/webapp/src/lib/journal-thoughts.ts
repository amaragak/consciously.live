/**
 * Shared Journal thoughts (consciously-life-area-thoughts).
 * One kind: optional life-area link + optional user tag.
 */

import {
  entryLinks,
  newJournalLink,
} from "@/lib/journal-links";
import {
  isThoughtEntry,
  loadJournalStore,
  newJournalEntry,
  promoteJournalEntryForCloud,
  saveJournalStore,
  withoutDemoJournalEntries,
  type JournalEntry,
} from "@/lib/journal-storage";
import {
  enqueueJournalDelete,
  enqueueJournalUpsert,
} from "@/lib/journal-sync";
import type { PlanDream, ThoughtKind } from "@/lib/plan-dreams";
import { loadIdeateStore, saveIdeateStore } from "@/lib/plan-ideate-store";

export type JournalThoughtTag = "win" | "blocker" | "insight" | "question";

export const JOURNAL_THOUGHT_TAG_OPTIONS: {
  id: JournalThoughtTag;
  label: string;
  filterLabel: string;
}[] = [
  { id: "win", label: "Win", filterLabel: "Wins" },
  { id: "blocker", label: "Blocker", filterLabel: "Blockers" },
  { id: "insight", label: "Insight", filterLabel: "Insights" },
  { id: "question", label: "Question", filterLabel: "Questions" },
];

export function journalThoughtTagLabel(
  tag: JournalThoughtTag | null | undefined,
): string | null {
  if (!tag) return null;
  return JOURNAL_THOUGHT_TAG_OPTIONS.find((o) => o.id === tag)?.label ?? null;
}

/** Map legacy life-area ThoughtKind → shared tag. */
export function mapLegacyThoughtKind(
  kind: ThoughtKind | null | undefined,
): JournalThoughtTag | null {
  if (!kind) return null;
  if (kind === "hard_blocker" || kind === "resistance") return "blocker";
  if (kind === "win" || kind === "progress") return "win";
  if (kind === "insight" || kind === "intention") return "insight";
  if (kind === "question") return "question";
  return null;
}

export function normalizeJournalThoughtTag(
  raw: unknown,
): JournalThoughtTag | undefined {
  if (raw === "win" || raw === "blocker" || raw === "insight" || raw === "question") {
    return raw;
  }
  // Legacy kinds accidentally stored on journal rows.
  if (typeof raw === "string") {
    return mapLegacyThoughtKind(raw as ThoughtKind) ?? undefined;
  }
  return undefined;
}

export function thoughtPlainText(entry: JournalEntry): string {
  const html = entry.contentHtml ?? "";
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function thoughtHtmlFromPlain(text: string): string {
  const escaped = text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  const body = escaped
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => `<p>${line}</p>`)
    .join("");
  return body || "<p></p>";
}

export function thoughtLifeAreaId(entry: JournalEntry): string | null {
  const link = entryLinks(entry).find((row) => row.targetType === "life_area");
  return link?.targetId?.trim() || null;
}

export function allJournalThoughts(): JournalEntry[] {
  return withoutDemoJournalEntries(loadJournalStore())
    .entries.filter(isThoughtEntry)
    .sort(
      (a, b) =>
        Date.parse(b.entryDate || b.createdAt) -
        Date.parse(a.entryDate || a.createdAt),
    );
}

export function journalThoughtsForLifeArea(lifeAreaId: string): JournalEntry[] {
  const id = lifeAreaId.trim();
  if (!id) return [];
  return allJournalThoughts().filter((e) => thoughtLifeAreaId(e) === id);
}

export function createJournalThought(input: {
  text: string;
  tag?: JournalThoughtTag | null;
  lifeAreaId?: string | null;
  lifeAreaLabel?: string | null;
  pinned?: boolean;
  createdAt?: string;
  legacyThoughtId?: string;
}): JournalEntry {
  const text = input.text.trim();
  const createdAt = input.createdAt || new Date().toISOString();
  let entry = promoteJournalEntryForCloud(
    newJournalEntry({
      kind: "thought",
      title: "",
      contentHtml: thoughtHtmlFromPlain(text),
      entryDate: createdAt,
      createdAt,
      updatedAt: createdAt,
      localOnly: false,
      ...(input.tag ? { thoughtTag: input.tag } : {}),
      ...(input.pinned ? { thoughtPinned: true } : {}),
      ...(input.legacyThoughtId
        ? {
            sourceMetadata: {
              legacyThoughtId: input.legacyThoughtId,
              migratedFrom: "life_area_dream_entries",
            },
          }
        : {}),
    }),
  );
  if (input.lifeAreaId?.trim()) {
    const link = newJournalLink({
      entryId: entry.id,
      targetType: "life_area",
      targetId: input.lifeAreaId.trim(),
      ...(input.lifeAreaLabel?.trim()
        ? { label: input.lifeAreaLabel.trim() }
        : {}),
    });
    entry = { ...entry, links: [...(entry.links ?? []), link] };
  }
  const store = loadJournalStore();
  const next = {
    ...store,
    entries: [entry, ...store.entries.filter((e) => e.id !== entry.id)],
  };
  saveJournalStore(next);
  enqueueJournalUpsert(entry.id);
  return entry;
}

export function patchJournalThought(
  id: string,
  patch: {
    text?: string;
    contentHtml?: string;
    thoughtTag?: JournalThoughtTag | null;
    thoughtPinned?: boolean;
    lifeAreaId?: string | null;
    lifeAreaLabel?: string | null;
    links?: JournalEntry["links"];
  },
): JournalEntry | null {
  const store = loadJournalStore();
  const current = store.entries.find((e) => e.id === id);
  if (!current || !isThoughtEntry(current)) return null;
  let nextEntry: JournalEntry = {
    ...current,
    updatedAt: new Date().toISOString(),
  };
  if (patch.text != null) {
    nextEntry = {
      ...nextEntry,
      contentHtml: thoughtHtmlFromPlain(patch.text),
    };
  }
  if (patch.contentHtml != null) nextEntry = { ...nextEntry, contentHtml: patch.contentHtml };
  if ("thoughtTag" in patch) {
    nextEntry = {
      ...nextEntry,
      thoughtTag: patch.thoughtTag ?? undefined,
    };
  }
  if ("thoughtPinned" in patch) {
    nextEntry = {
      ...nextEntry,
      thoughtPinned: patch.thoughtPinned === true ? true : undefined,
    };
  }
  if ("lifeAreaId" in patch) {
    const others = entryLinks(nextEntry).filter(
      (link) => link.targetType !== "life_area",
    );
    const lifeAreaId = patch.lifeAreaId?.trim() || null;
    const links = lifeAreaId
      ? [
          ...others,
          newJournalLink({
            entryId: nextEntry.id,
            targetType: "life_area",
            targetId: lifeAreaId,
            ...(patch.lifeAreaLabel?.trim()
              ? { label: patch.lifeAreaLabel.trim() }
              : {}),
          }),
        ]
      : others;
    nextEntry = { ...nextEntry, links: links.length ? links : undefined };
  }
  if (patch.links) nextEntry = { ...nextEntry, links: patch.links };
  saveJournalStore({
    ...store,
    entries: store.entries.map((e) => (e.id === id ? nextEntry : e)),
  });
  enqueueJournalUpsert(id);
  return nextEntry;
}

export function deleteJournalThought(id: string): void {
  const store = loadJournalStore();
  saveJournalStore({
    ...store,
    entries: store.entries.filter((e) => e.id !== id),
  });
  enqueueJournalDelete(id);
}

/**
 * Move dreamEntries / obstacle / vision thoughts into Journal once.
 * Returns true when the dream was patched.
 */
export function migrateLifeAreaThoughtsToJournal(dream: PlanDream): boolean {
  if (dream.lifeAreaThoughtsMigrated) return false;
  const legacy = [
    ...(dream.dreamEntries ?? []),
    ...(dream.obstacleEntries ?? []),
    ...(dream.visionEntries ?? []),
  ];
  const store = loadJournalStore();
  const existingLegacyIds = new Set(
    store.entries
      .map((e) => {
        const id = e.sourceMetadata?.legacyThoughtId;
        return typeof id === "string" ? id : null;
      })
      .filter((id): id is string => Boolean(id)),
  );

  for (const row of legacy) {
    if (existingLegacyIds.has(row.id)) continue;
    const text = row.text?.trim();
    if (!text) continue;
    createJournalThought({
      text,
      tag: mapLegacyThoughtKind(row.kind ?? null),
      lifeAreaId: dream.id,
      lifeAreaLabel: dream.title,
      pinned: row.pinned === true,
      createdAt: row.createdAt,
      legacyThoughtId: row.id,
    });
  }

  const ideate = loadIdeateStore();
  const nextDreams = ideate.dreams.map((d) => {
    if (d.id !== dream.id) return d;
    return {
      ...d,
      // Was: thoughts lived in dreamEntries / obstacleEntries / visionEntries.
      dreamEntries: [],
      obstacleEntries: [],
      visionEntries: [],
      lifeAreaThoughtsMigrated: true,
    };
  });
  saveIdeateStore({ ...ideate, dreams: nextDreams }, { immediate: true });
  return true;
}
