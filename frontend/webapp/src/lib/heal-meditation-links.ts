import {
  readAccountLocalStorage,
  writeAccountLocalStorage,
} from "@/lib/account-scoped-storage";
import type { CreateFlowHealAttachment } from "@/lib/create-one-flow-state";
import {
  capWords,
  journalContextForHealItem,
} from "@/lib/journal-links";
import {
  currentView,
  exercisesForItem,
  healUpdateNarrative,
  type HealItem,
  type HealStoreV1,
} from "@/lib/heal-store";

/** Account-scoped map from a generated job to the Heal item or journal entry it came from. */
export const HEAL_MEDITATION_LINKS_KEY = "mm_heal_meditation_links_v1";

export type HealMeditationLink = {
  jobId: string;
  title: string;
  createdAt: string;
  healItemId?: string | null;
  viewId?: string | null;
  journalEntryId?: string | null;
};

/** Concrete options for the Create opener from a carrying-it Heal item. */
function carryingHelpOptions(kind?: string | null, title?: string | null): string {
  const k = (kind ?? "").toLowerCase();
  if (k === "loss" || k.includes("grief")) {
    // Example (Losing Dad): "…or time to remember him?"
    const remember = /\bdad\b/i.test(title ?? "")
      ? "time to remember him"
      : "time to remember";
    return `something calming for when it feels like too much, something to help you sleep, or ${remember}`;
  }
  if (k === "illness") {
    return "something calming for when it feels like too much, something to help you sleep, or a steadier stretch for hard days";
  }
  if (k === "assault" || k === "abuse") {
    return "something calming for when it feels like too much, something to help you sleep, or a short practice to feel steadier";
  }
  return "something calming for when it feels like too much, something to help you sleep, or a short practice to feel steadier";
}

/**
 * First Shape message when Create opens from a Heal item.
 * Plain words, one answerable question — no metaphors (heal-right-now-fix-v2).
 */
export function healShapeOpeningLine(
  name: string,
  opts?: { sensitive?: boolean; kind?: string | null },
): string {
  if (opts?.sensitive) {
    // Was: "Shall we make something calming to sit with how it feels — no need to move anywhere from here?"
    return `This is for ${name}. What would help most right now: ${carryingHelpOptions(opts.kind, name)}?`;
  }
  return `This is for ${name}. Do you want it to help you sit with how it feels, or move towards your good-day view?`;
}

function readLinks(): HealMeditationLink[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = readAccountLocalStorage(HEAL_MEDITATION_LINKS_KEY);
    if (!raw) return [];
    const data = JSON.parse(raw) as unknown;
    if (!Array.isArray(data)) return [];
    return data.filter(
      (row): row is HealMeditationLink =>
        Boolean(row) &&
        typeof row === "object" &&
        typeof (row as HealMeditationLink).jobId === "string",
    );
  } catch {
    return [];
  }
}

export function loadHealMeditationLinks(): HealMeditationLink[] {
  return readLinks();
}

export function rememberHealMeditationLink(link: HealMeditationLink): void {
  const jobId = link.jobId.trim();
  if (!jobId) return;
  const next = readLinks().filter((row) => row.jobId !== jobId);
  next.unshift({ ...link, jobId });
  writeAccountLocalStorage(HEAL_MEDITATION_LINKS_KEY, JSON.stringify(next.slice(0, 200)));
}

export function healMeditationsForItem(itemId: string): HealMeditationLink[] {
  return readLinks()
    .filter((row) => row.healItemId === itemId)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

export function journalMeditationForEntry(entryId: string): HealMeditationLink | null {
  return (
    readLinks()
      .filter((row) => row.journalEntryId === entryId)
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0] ?? null
  );
}

export function isHealLinkedJob(jobId: string | null | undefined): boolean {
  const id = jobId?.trim();
  if (!id) return false;
  return readLinks().some((row) => row.jobId === id && Boolean(row.healItemId));
}

/** Private writing for the generator. The token only ever shows the item name. */
export function healCreateAttachment(
  item: HealItem,
  store: HealStoreV1,
): CreateFlowHealAttachment {
  const good = currentView(store, item.id, "good");
  const bad = currentView(store, item.id, "bad");
  const answers = exercisesForItem(store, item.id)
    .filter((row) => row.answeredEntryId)
    .slice(-3)
    .map((row) => store.entries.find((entry) => entry.id === row.answeredEntryId)?.text?.trim() || "")
    .filter(Boolean);
  const thought = item.thoughtBehind?.thought?.trim() || "";
  const practiceResult = item.lastPracticeResult?.trim() || "";
  const lost = (item.lostFeelings ?? [])
    .map((row) => row.text.trim())
    .filter(Boolean)
    .slice(0, 8);
  const context = [
    thought ? `Thought behind it: ${thought}` : "",
    practiceResult ? `How they see it now: ${practiceResult}` : "",
    lost.length ? `What they've lost (acknowledged only): ${lost.join(", ")}` : "",
    item.sensitive
      ? "Sensitive/carrying-it item: calm support only — no replacing what was lost, no good-day framing."
      : "",
    capWords(
      [healUpdateNarrative(store, item.id, 10_000), journalContextForHealItem(item.id)]
        .filter(Boolean)
        .join("\n\n"),
      600,
    ),
    ...answers.map((answer) => `Answer: ${answer}`),
  ]
    .filter(Boolean)
    .join("\n");
  return {
    itemId: item.id,
    title: item.title.trim() || "Untitled",
    kind: item.type,
    canDo: item.canDo ?? null,
    goodDay: item.sensitive
      ? ""
      : practiceResult || good?.text?.trim() || "",
    badDay: thought || bad?.text?.trim() || "",
    goodViewId: item.sensitive ? null : good?.id ?? null,
    context,
    focus: item.sensitive ? "sit_with_it" : null,
    sensitive: item.sensitive === true,
  };
}
