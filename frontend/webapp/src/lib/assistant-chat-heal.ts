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
  findingDisplayText,
  findingEntriesForItem,
  healItemById,
  latestCheckin,
  loadHealStore,
  qualityFeelingState,
  qualityLabel,
} from "@/lib/heal-store";

/** Hidden user cue — not shown in the bubble UI. */
export const ASSISTANT_HEAL_TALK_OPEN = "[[HEAL_TALK_OPEN]]";

export function healTalkThreadTitle(healItemId: string): string {
  const item = healItemById(loadHealStore(), healItemId);
  const title = item?.title.trim() || "Heal";
  const short = title.length > 36 ? `${title.slice(0, 35).trimEnd()}…` : title;
  return `Talk · ${short}`;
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

  const findings = findingEntriesForItem(store, item.id);
  const useOwn = Boolean(item.useOwnWords);
  const worked = findings
    .filter((f) => f.status === "worked")
    .map((f) => findingDisplayText(f, useOwn).trim())
    .filter(Boolean)
    .slice(0, 12);
  const toTry = findings
    .filter((f) => f.status === "to_try")
    .map((f) => findingDisplayText(f, useOwn).trim())
    .filter(Boolean)
    .slice(0, 12);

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
    "Finding the feelings again:",
    worked.length
      ? `Worked:\n${worked.map((t) => `- ${t}`).join("\n")}`
      : "Worked: (none)",
    toTry.length
      ? `To try:\n${toTry.map((t) => `- ${t}`).join("\n")}`
      : "To try: (none)",
  ].join("\n");

  return [
    "Mode: heal talk-it-through (temporary add-on to your usual instructions).",
    "The user opened Chat from a Heal item. You already have private context about that item — do not dump or summarise the whole snapshot unprompted.",
    "Reply style: same voice as the rest of Consciously Chat. Warm, plain, concrete. Short turns.",
    item.sensitive
      ? "This is a sensitive / carrying-it item. Do not quote their private writing. Do not suggest moving on, letting go, replacing what was lost, or “getting over it.” Stay with support and what they want from the conversation today."
      : "Do not quote their private writing back at length. Reflect only what they bring into this chat.",
    "",
    `When the user message is exactly ${ASSISTANT_HEAL_TALK_OPEN}, open with ONE short sentence that names the item (“${title}”) and asks what’s on their mind about it today. No ACTION markers. No summary of the fields below.`,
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
  ]
    .filter(Boolean)
    .join("\n");
}
