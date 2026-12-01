/**
 * Empty-chat suggestion types + per-type options from the user’s material
 * (consciously-chat-suggestions).
 */

import {
  formatJournalEntryCrumbDate,
  isGratitudeEntry,
  journalEntryDateIso,
  journalEntryFirstLine,
  journalEntryHasMeaningfulContent,
  loadJournalStore,
} from "@/lib/journal-storage";
import { activeHealItems, loadHealStore } from "@/lib/heal-store";
import { isDemoIdeateDream } from "@/lib/ideate-demo-seed";
import { loadIdeateStore } from "@/lib/plan-ideate-store";
import { doingItemsForLifeArea } from "@/lib/life-area-doing";

export type CoachSuggestionTypeId =
  | "journal"
  | "manifest"
  | "heal"
  | "meditate";

export type CoachSuggestionType = {
  id: CoachSuggestionTypeId;
  label: string;
  /** Composer placeholder while this type is open. */
  placeholder: string;
  emptyMessage: string;
};

export const COACH_SUGGESTION_TYPES: CoachSuggestionType[] = [
  {
    id: "journal",
    label: "Talk through an entry",
    placeholder: "Talk through…",
    emptyMessage: "No journal entries yet",
  },
  {
    id: "manifest",
    label: "Plan a goal",
    placeholder: "Plan next steps for…",
    emptyMessage: "No life areas yet",
  },
  {
    id: "heal",
    label: "Work through a block",
    placeholder: "Work through…",
    emptyMessage: "No Heal items yet",
  },
  {
    id: "meditate",
    label: "Create a meditation",
    placeholder: "Create a meditation…",
    emptyMessage: "",
  },
];

export type CoachSuggestionOption = {
  id: string;
  label: string;
  reason: string;
  prompt: string;
};

export function coachSuggestionTypeById(
  id: CoachSuggestionTypeId | null,
): CoachSuggestionType | null {
  if (!id) return null;
  return COACH_SUGGESTION_TYPES.find((t) => t.id === id) ?? null;
}

function ms(iso: string | undefined | null): number {
  if (!iso) return 0;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : 0;
}

function daysSince(iso: string | undefined | null, now = Date.now()): number {
  const t = ms(iso);
  if (!t) return Number.POSITIVE_INFINITY;
  return Math.max(0, (now - t) / 86_400_000);
}

function lifeAreaStatusReason(
  doingCount: number,
  lastActiveIso: string,
  now = Date.now(),
): string {
  const days = daysSince(lastActiveIso, now);
  if (days < 7) return "Active this week";
  if (doingCount > 0) {
    return doingCount === 1 ? "1 item in Doing" : `${doingCount} items in Doing`;
  }
  if (Number.isFinite(days) && days >= 14) {
    const weeks = Math.max(1, Math.round(days / 7));
    return weeks === 1 ? "Quiet 1 week" : `Quiet ${weeks} weeks`;
  }
  return "Nothing in Doing";
}

function healUpdatedReason(iso: string, now = Date.now()): string {
  const days = daysSince(iso, now);
  if (!Number.isFinite(days)) return "";
  if (days < 1) return "Updated today";
  if (days < 2) return "Updated yesterday";
  if (days < 14) return `Updated ${Math.floor(days)} days ago`;
  const weeks = Math.max(1, Math.round(days / 7));
  return weeks === 1 ? "Updated 1 week ago" : `Updated ${weeks} weeks ago`;
}

export function buildCoachSuggestionOptions(
  typeId: CoachSuggestionTypeId,
): CoachSuggestionOption[] {
  const now = Date.now();

  if (typeId === "journal") {
    return loadJournalStore()
      .entries.filter(
        (e) => !isGratitudeEntry(e) && journalEntryHasMeaningfulContent(e),
      )
      .slice()
      .sort(
        (a, b) =>
          ms(b.updatedAt || journalEntryDateIso(b)) -
          ms(a.updatedAt || journalEntryDateIso(a)),
      )
      .map((entry) => {
        const when = formatJournalEntryCrumbDate(journalEntryDateIso(entry));
        const preview =
          journalEntryFirstLine(entry.contentHtml, 48) ||
          entry.title?.trim() ||
          "";
        return {
          id: `journal:${entry.id}`,
          label: `Talk through ${when}`,
          reason: preview,
          prompt: `Talk through my journal entry from ${when}${
            entry.title?.trim() ? ` (“${entry.title.trim()}”)` : ""
          }.`,
        };
      });
  }

  if (typeId === "manifest") {
    const ideate = loadIdeateStore();
    const dreams = ideate.dreams.filter((d) => !isDemoIdeateDream(d));
    const ranked = dreams
      .map((dream) => {
        const doing = doingItemsForLifeArea(ideate, dream.id);
        const lastDoing = doing[0]
          ? doing[0].lastTouchedAt || doing[0].updatedAt || doing[0].createdAt
          : "";
        const lastActiveIso =
          ms(lastDoing) > ms(dream.updatedAt) ? lastDoing : dream.updatedAt;
        return { dream, doingCount: doing.length, lastActiveIso };
      })
      .sort((a, b) => ms(b.lastActiveIso) - ms(a.lastActiveIso));

    return ranked.map(({ dream, doingCount, lastActiveIso }) => {
      const title = dream.title.trim() || "this life area";
      return {
        id: `area:${dream.id}`,
        label: `Plan next steps for ${title}`,
        reason: lifeAreaStatusReason(doingCount, lastActiveIso, now),
        prompt: `Help me plan next steps for ${title}.`,
      };
    });
  }

  if (typeId === "heal") {
    return activeHealItems(loadHealStore()).map((item) => {
      const title = item.title.trim() || "this Heal item";
      return {
        id: `heal:${item.id}`,
        label: `Work through ${title}`,
        reason: healUpdatedReason(item.updatedAt, now),
        prompt: `Help me work through “${title}”.`,
      };
    });
  }

  // meditate — fixed starters; Chat asks follow-ups before Create action.
  return [
    {
      id: "meditate:journal",
      label: "From a recent journal entry",
      reason: "",
      prompt: "I’d like to create a meditation from a recent journal entry.",
    },
    {
      id: "meditate:area",
      label: "For a life area",
      reason: "",
      prompt: "I’d like to create a meditation for a life area.",
    },
    {
      id: "meditate:heal",
      label: "For a Heal item",
      reason: "",
      prompt: "I’d like to create a meditation for a Heal item.",
    },
    {
      id: "meditate:other",
      label: "Something else",
      reason: "",
      prompt: "I’d like to create a meditation — something else.",
    },
  ];
}

/* Previous specific starters (consciously-chat-entry-fixes) — replaced by
   four fixed types + per-type options above.

export type CoachSuggestionChip = {
  id: string;
  label: string;
  prompt: string;
};

function weekdayLabel(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "recent";
  return d.toLocaleDateString(undefined, { weekday: "long" });
}

export function buildCoachSuggestionChips(
  limit = 3,
): CoachSuggestionChip[] {
  const chips: CoachSuggestionChip[] = [];
  // …picked one journal / life area / Heal starter…
  return chips.slice(0, limit);
}
*/
