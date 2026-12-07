/**
 * Chat context from explicit attachments only (consciously-chat-context-scope).
 * The global assistant-chat index is disabled — never inject unattached data.
 */

import {
  buildHealTalkSystemSupplement,
  healTalkThreadTitle,
  linkedJournalSummariesForHeal,
} from "@/lib/assistant-chat-heal";
import {
  buildLifeAreaIdeateSystemSupplement,
  lifeAreaIdeateThreadTitle,
} from "@/lib/assistant-chat-life-area";
import type {
  AssistantChatAttachment,
  AssistantChatThreadMode,
} from "@/lib/assistant-chat-storage";
import { normalizeAssistantChatAttachments } from "@/lib/assistant-chat-storage";
import {
  ensureJournalEntryChatSummary,
  formatJournalEntryCrumbDate,
  journalEntryPlainForHandoff,
  loadJournalStore,
  saveJournalStore,
} from "@/lib/journal-storage";

export { linkedJournalSummariesForHeal };

const CONTEXT_HARD_RULE = [
  "CONTEXT ATTACHMENTS (authoritative — hard rule):",
  "You only know what is listed in the attached context below. Never claim knowledge of journal entries, Heal items, life areas, gratitudes, or other private app data that is not attached here.",
  "When citing attached journal entries, refer to them by date (e.g. the crumb date shown with each entry).",
  "Do not invent or imply that you can see the rest of their library.",
  "",
  "Opening when context is already attached (critical):",
  "If this is the first assistant turn for an attached Heal item, life area, or journal entry (including [[HEAL_TALK_OPEN]] / [[LIFE_AREA_IDEATE_OPEN]] cues): write one short, natural sentence about the attached item in your own words, then one open question about what's on their mind today, worded differently from chat to chat.",
  "Do not paste the item name as a label in front of a fixed question (forbidden template: “{Name}. What's on your mind about it today?”).",
  "Never either/or questions, never suggested directions or examples, never assumptions about their situation, nothing after the question.",
  "After they reply, follow wherever they take it.",
].join("\n");

function journalAttachmentBlock(entryId: string): string | null {
  const journal = loadJournalStore();
  const entry = journal.entries.find((e) => e.id === entryId);
  if (!entry) return null;
  const ensured = ensureJournalEntryChatSummary(entry);
  if (ensured !== entry) {
    saveJournalStore(
      {
        ...journal,
        entries: journal.entries.map((e) =>
          e.id === entry.id ? ensured : e,
        ),
      },
      { source: "chat-journal-attachment-summary-backfill" },
    );
  }
  const date = formatJournalEntryCrumbDate(
    ensured.entryDate || ensured.createdAt,
  );
  const title = ensured.title?.trim() || "Untitled";
  const body =
    journalEntryPlainForHandoff(ensured.contentHtml).trim() || "(empty entry)";
  return [
    `Attached journal entry — ${date} — “${title}” (id: ${entryId}):`,
    body,
  ].join("\n");
}

/**
 * System supplement built only from explicit attachments.
 * Heal blocks reuse the heal-talk snapshot (+ linked journal summaries).
 * Life-area blocks reuse the life-area ideate snapshot (focus + todos).
 * Journal blocks include full entry plain text.
 */
export function buildAttachmentsSystemSupplement(
  attachments: AssistantChatAttachment[] | undefined,
): string | undefined {
  if (!attachments?.length) return undefined;

  const parts: string[] = [CONTEXT_HARD_RULE];
  let any = false;

  for (const att of attachments) {
    if (att.kind === "heal") {
      const heal = buildHealTalkSystemSupplement(att.id);
      if (heal) {
        parts.push(heal);
        any = true;
      }
    } else if (att.kind === "life_area") {
      const life = buildLifeAreaIdeateSystemSupplement(att.id);
      if (life) {
        parts.push(life);
        any = true;
      }
    } else if (att.kind === "journal") {
      const block = journalAttachmentBlock(att.id);
      if (block) {
        parts.push(block);
        any = true;
      }
    }
  }

  if (!any) return undefined;
  return parts.join("\n\n");
}

/** Display name for an attachment — used as the seed thread title. */
export function assistantChatAttachmentThreadTitle(
  att: AssistantChatAttachment,
): string {
  if (att.kind === "heal") return healTalkThreadTitle(att.id);
  if (att.kind === "life_area") return lifeAreaIdeateThreadTitle(att.id);
  const entry = loadJournalStore().entries.find((e) => e.id === att.id);
  const titled = entry?.title?.trim();
  if (titled) {
    return titled.length > 60 ? `${titled.slice(0, 59).trimEnd()}…` : titled;
  }
  const date = formatJournalEntryCrumbDate(
    entry?.entryDate || entry?.createdAt || "",
  );
  return date || "Journal";
}

/**
 * Seed title for a new chat with attachments (item name).
 * Empty / no attachments → null (caller uses “New chat”).
 */
export function assistantChatSeedTitle(
  attachments: AssistantChatAttachment[] | undefined,
  mode?: AssistantChatThreadMode,
): string | null {
  const atts = normalizeAssistantChatAttachments(attachments, mode);
  const first = atts[0];
  if (!first) return null;
  return assistantChatAttachmentThreadTitle(first);
}
