import {
  readAccountLocalStorage,
  writeAccountLocalStorage,
} from "@/lib/account-scoped-storage";
import type { CreateFlowHealAttachment } from "@/lib/create-one-flow-state";
import { checkinMoodPoint } from "@/lib/heal-insights";
import {
  capWords,
  journalContextForHealItem,
} from "@/lib/journal-links";
import { checkInLabelsForItem } from "@/lib/heal-setup-kinds";
import {
  currentView,
  exercisesForItem,
  healUpdateNarrative,
  latestCheckin,
  qualityFeelingState,
  qualityLabel,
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
 * Was: fixed first Shape line when Create opens from a Heal item
 * (heal-right-now-fix-v2). Superseded by streamed AI open
 * (consciously-heal-sliders-create-meditation).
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

/** Rich private snapshot for Shape’s streamed Heal opener (not shown as a bubble). */
export function healShapeOpenContextBlock(
  item: HealItem,
  store: HealStoreV1,
): string {
  const title = item.title.trim() || "Untitled";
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
      ? `Current mood: ${label} (${point}/5).`
      : `Current mood continuum ${point}/5.`;
  }
  const feelings: string[] = [];
  if (item.sensitive) {
    for (const l of (item.lostFeelings ?? []).slice(0, 8)) {
      const t = l.text.trim();
      if (t) feelings.push(t);
    }
  } else {
    for (const q of item.qualities.slice(0, 8)) {
      feelings.push(
        `${qualityLabel(item, q)} (${qualityFeelingState(store, item.id, q.id)})`,
      );
    }
  }
  return [
    `Heal item: ${title}`,
    item.sensitive ? "Sensitive / carrying-it item." : "",
    happened ? `What happened:\n${happened.slice(0, 900)}` : "",
    thought ? `What they tell themselves:\n${thought.slice(0, 500)}` : "",
    feelings.length
      ? item.sensitive
        ? `What they've lost:\n- ${feelings.join("\n- ")}`
        : `Feelings to find again:\n- ${feelings.join("\n- ")}`
      : "",
    moodLine,
  ]
    .filter(Boolean)
    .join("\n");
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
  const openSnap = healShapeOpenContextBlock(item, store);
  const context = [
    openSnap,
    thought ? `What you tell yourself about it: ${thought}` : "",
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
    colorId: item.colorId ?? null,
    canDo: item.canDo ?? null,
    goodDay: item.sensitive
      ? ""
      : practiceResult || good?.text?.trim() || "",
    badDay: thought || bad?.text?.trim() || "",
    goodViewId: item.sensitive ? null : good?.id ?? null,
    context,
    // Was: sensitive → focus sit_with_it (preset chips). Now null until user answers in chat.
    focus: null,
    sensitive: item.sensitive === true,
  };
}
