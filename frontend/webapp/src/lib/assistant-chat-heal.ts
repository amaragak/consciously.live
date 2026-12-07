/**
 * Heal “Talk it through” context for Consciously Chat (system supplement).
 * (consciously-heal-talk-it-through-chat)
 */

import { healItemKindLabel, healTypeLabel } from "@/lib/heal-copy";
import {
  checkinMoodPoint,
  moodEventsForItem,
  netChangeLine,
} from "@/lib/heal-insights";
import { FEELING_STATE_SHORT } from "@/lib/heal-let-it-rest";
import { checkInLabelsForItem } from "@/lib/heal-setup-kinds";
import {
  // Was: findingDisplayText / findingEntriesForItem (Finding the feelings again).
  healItemById,
  helpThingsForItem,
  helpTriesForThing,
  latestCheckin,
  loadHealStore,
  qualityFeelingState,
  qualityLabel,
} from "@/lib/heal-store";
import {
  ensureJournalEntryChatSummary,
  formatJournalEntryCrumbDate,
  loadJournalStore,
  saveJournalStore,
  type JournalEntry,
} from "@/lib/journal-storage";

/** Hidden user cue — not shown in the bubble UI. */
export const ASSISTANT_HEAL_TALK_OPEN = "[[HEAL_TALK_OPEN]]";

function journalEntryDateMs(entry: JournalEntry): number {
  const t = Date.parse(entry.entryDate || entry.createdAt);
  return Number.isFinite(t) ? t : 0;
}

/**
 * Summaries for journals linked on a Heal item (10 most recent by entry date).
 * Backfills `chatSummary` when missing.
 */
export function linkedJournalSummariesForHeal(healItemId: string): string {
  const heal = loadHealStore();
  const item = healItemById(heal, healItemId);
  const ids = item?.journalEntryIds ?? [];
  if (!ids.length) return "";

  const journal = loadJournalStore();
  const byId = new Map(journal.entries.map((e) => [e.id, e]));
  const linked = ids
    .map((id) => byId.get(id))
    .filter((e): e is JournalEntry => Boolean(e))
    .sort((a, b) => journalEntryDateMs(b) - journalEntryDateMs(a))
    .slice(0, 10);

  if (!linked.length) return "";

  let dirty = false;
  const lines: string[] = [];
  const nextEntries = journal.entries.slice();
  for (const entry of linked) {
    const ensured = ensureJournalEntryChatSummary(entry);
    if (ensured !== entry) {
      dirty = true;
      const idx = nextEntries.findIndex((e) => e.id === entry.id);
      if (idx >= 0) nextEntries[idx] = ensured;
    }
    const date = formatJournalEntryCrumbDate(
      ensured.entryDate || ensured.createdAt,
    );
    const summary =
      ensured.chatSummary?.trim() ||
      ensured.title?.trim() ||
      "(no summary)";
    lines.push(`- ${date}: ${summary}`);
  }
  if (dirty) {
    saveJournalStore(
      { ...journal, entries: nextEntries },
      { source: "chat-heal-link-summary-backfill" },
    );
  }

  return [
    "Linked journal entry summaries (most recent first; cite by date):",
    ...lines,
  ].join("\n");
}

/** Thread title when a chat is opened from / attached to this Heal item. */
export function healTalkThreadTitle(healItemId: string): string {
  const item = healItemById(loadHealStore(), healItemId);
  const title = item?.title.trim() || "Heal";
  return title.length > 60 ? `${title.slice(0, 59).trimEnd()}…` : title;
}

/**
 * Dynamic system add-on: private Heal snapshot for this talk.
 * Base Consciously Chat system prompt stays separately cached.
 */
export function buildHealTalkSystemSupplement(healItemId: string): string | null {
  const store = loadHealStore();
  const item = healItemById(store, healItemId);
  if (!item) return null;

  const title = item.title.trim() || "Untitled";
  const kind =
    healItemKindLabel(item) || healTypeLabel(item.type) || "Heal item";
  const when =
    item.sinceApprox?.trim() ||
    (item.since
      ? new Date(item.since).toLocaleDateString(undefined, {
          month: "long",
          year: "numeric",
        })
      : "");
  const happened =
    item.thoughtBehind?.whatHappened?.trim() ||
    item.aboutText.trim() ||
    "";
  const thought = item.thoughtBehind?.thought?.trim() || "";

  const labels = checkInLabelsForItem(item);
  const latest = latestCheckin(store, item.id);
  let moodLine = "No mood set yet.";
  if (latest) {
    const point = checkinMoodPoint(latest.score);
    const idx = Math.max(0, Math.min(4, point - 1));
    const label = labels.values[idx] ?? "";
    moodLine = label
      ? `Current mood: ${label} (continuum ${point}/5).`
      : `Current mood continuum point ${point}/5.`;
  }
  const monthChange =
    netChangeLine(moodEventsForItem(store, item.id), "month") ||
    "Not enough mood history for a month change.";

  // What helps (consciously-heal-what-helps).
  // Was: findingEntries Worked / To try (Finding the feelings again).
  const helpThings = helpThingsForItem(store, item.id);
  const helpLines: string[] = [];
  for (const thing of helpThings.slice(0, 8)) {
    const open = helpTriesForThing(store, thing.id).filter(
      (t) => t.status === "to_try",
    );
    const gives = thing.feelingIds
      .map((id) => {
        const q = item.qualities.find((x) => x.id === id);
        return q ? qualityLabel(item, q) : "";
      })
      .filter(Boolean)
      .join(", ");
    helpLines.push(
      `- ${thing.text.trim()}${gives ? ` (gives: ${gives})` : ""}${
        open.length ? ` · ${open.length} to try` : ""
      }`,
    );
    for (const t of open.slice(0, 4)) {
      helpLines.push(`  · try: ${t.text.trim()}`);
    }
  }

  const feelingLines: string[] = [];
  if (item.sensitive) {
    const lost = (item.lostFeelings ?? [])
      .map((l) => l.text.trim())
      .filter(Boolean);
    if (lost.length) {
      feelingLines.push("What they've lost:");
      for (const t of lost.slice(0, 12)) feelingLines.push(`- ${t}`);
    } else {
      feelingLines.push("What they've lost: (none named yet)");
    }
  } else {
    if (item.qualities.length) {
      feelingLines.push("Feelings to find again (with states):");
      for (const q of item.qualities.slice(0, 12)) {
        const state = qualityFeelingState(store, item.id, q.id);
        const short = FEELING_STATE_SHORT[state] ?? state;
        feelingLines.push(`- ${qualityLabel(item, q)} · ${short}`);
      }
    } else {
      feelingLines.push("Feelings to find again: (none named yet)");
    }
  }

  const findingBlock = [
    "What helps:",
    helpLines.length ? helpLines.join("\n") : "(none yet)",
  ].join("\n");
  /* Was:
  const findingBlock = [
    "Finding the feelings again:",
    worked.length ? `Worked:\n…` : "Worked: (none)",
    toTry.length ? `To try:\n…` : "To try: (none)",
  ].join("\n");
  */

  const linkedJournals = linkedJournalSummariesForHeal(healItemId);

  return [
    "Mode: heal talk-it-through (temporary add-on to your usual instructions).",
    "The user opened Chat from a Heal item. You already have private context about that item — do not dump or summarise the whole snapshot unprompted.",
    "Reply style: same voice as the rest of Consciously Chat. Warm, plain, concrete. Short turns.",
    item.sensitive
      ? "This is a sensitive / carrying-it item. Do not quote their private writing. Do not suggest moving on, letting go, replacing what was lost, or “getting over it.” Stay with support and what they want from the conversation today."
      : "Do not quote their private writing back at length. Reflect only what they bring into this chat.",
    "",
    `When the user message is exactly ${ASSISTANT_HEAL_TALK_OPEN}, open with one short, natural sentence about this Heal item in your own words (you may allude to “${title}”; do not lead with “${title}.” as a label before a fixed question), then one open question about what's on their mind today, worded freshly for this chat. Never either/or questions, never suggested directions or examples, never assumptions about their situation, nothing after the question. No ACTION markers. No summary of the fields below. After they reply, follow wherever they take it.`,
    "",
    `Heal item id: ${healItemId}`,
    `Name: ${title}`,
    `Kind: ${kind}${when ? ` · When: ${when}` : ""}`,
    happened ? `What happened:\n${happened.slice(0, 1200)}` : "",
    thought ? `What they tell themselves:\n${thought.slice(0, 800)}` : "",
    feelingLines.join("\n"),
    moodLine,
    monthChange,
    findingBlock,
    linkedJournals,
  ]
    .filter(Boolean)
    .join("\n");
}

// Was: healTalkTitleSeed(healItemId, firstUserMessage) — mixed Heal background into
// Haiku titles (“Imposter feelings around pricing…”). Titles now come only from
// what the user wrote in this chat (see ASSISTANT_CHAT_TITLE_SYSTEM).
