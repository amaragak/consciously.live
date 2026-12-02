/**
 * Compact chat index for systemSupplement — titles and one-liners only
 * (consciously-chat-suggest-items-cost-v2). Full content via ACTION tools.
 */

import { activeHealItems, loadHealStore } from "@/lib/heal-store";
import { listDismissedSuggestionKeys, listTrackerCorrections } from "@/lib/assistant-chat-suggest";
import { isDemoIdeateDream } from "@/lib/ideate-demo-seed";
import { doingItemsForLifeArea } from "@/lib/life-area-doing";
import { peekLibraryMeditationsCache } from "@/lib/library-list-cache";
import {
  buildThemeRows,
  listEntryAnalyses,
} from "@/lib/journal-history-insights";
import { resolveThemeCanonical } from "@/lib/journal-theme-aliases";
import {
  isGratitudeEntry,
  journalEntryDateIso,
  journalEntryFirstLine,
  journalEntryHasMeaningfulContent,
  loadJournalStore,
} from "@/lib/journal-storage";
import { loadIdeateStore } from "@/lib/plan-ideate-store";

export function buildAssistantChatIndex(): string {
  const lines: string[] = ["User index (compact — fetch full content with ACTION tools only when needed):"];

  const ideate = loadIdeateStore();
  const dreams = ideate.dreams.filter((d) => !isDemoIdeateDream(d) && !d.completedAt);
  if (dreams.length) {
    lines.push("Life areas:");
    for (const d of dreams.slice(0, 12)) {
      const scope =
        (d as { scopeSummary?: string | null }).scopeSummary?.trim() ||
        d.description?.trim() ||
        "";
      const doing = doingItemsForLifeArea(ideate, d.id)
        .slice(0, 4)
        .map((t) => t.title)
        .filter(Boolean);
      const dreamLine = (d.dreamText || d.firstThought || "").trim().slice(0, 80);
      lines.push(
        `- ${d.title}${scope ? `: ${scope}` : dreamLine ? ` — ${dreamLine}` : ""}${
          doing.length ? ` | Doing: ${doing.join("; ")}` : ""
        }`,
      );
    }
  }

  const heal = activeHealItems(loadHealStore()).slice(0, 10);
  if (heal.length) {
    lines.push("Heal:");
    for (const item of heal) {
      const thought = item.thoughtBehind?.thought?.trim().slice(0, 100);
      lines.push(`- ${item.title}${thought ? `: “${thought}”` : ""}`);
    }
  }

  const journals = loadJournalStore()
    .entries.filter(
      (e) =>
        !isGratitudeEntry(e) &&
        journalEntryHasMeaningfulContent(e),
    )
    .slice()
    .sort(
      (a, b) =>
        Date.parse(journalEntryDateIso(b)) - Date.parse(journalEntryDateIso(a)),
    )
    .slice(0, 10);
  if (journals.length) {
    lines.push("Recent journal (date · first line):");
    for (const e of journals) {
      const day = journalEntryDateIso(e).slice(0, 10);
      const first = (journalEntryFirstLine(e.contentHtml) || "").slice(0, 100);
      lines.push(`- ${day}: ${first || e.title || "(empty)"}`);
    }
  }

  const library = peekLibraryMeditationsCache()?.slice(0, 6) ?? [];
  if (library.length) {
    lines.push("Recent meditations:");
    for (const m of library) {
      lines.push(`- ${m.title || m.jobId}`);
    }
  }

  try {
    const analyses = new Map(listEntryAnalyses().map((a) => [a.entryId, a]));
    const themes = buildThemeRows(loadJournalStore().entries, analyses, "all")
      .filter((t) => t.entryCount >= 2)
      .slice(0, 8);
    const healThemes = new Set(
      loadHealStore()
        .items.map((i) => i.journalThemeKey)
        .filter(Boolean)
        .map((k) => resolveThemeCanonical(k!)),
    );
    const open = themes.filter(
      (t) => !healThemes.has(resolveThemeCanonical(t.name)),
    );
    if (open.length) {
      lines.push("Recurring themes without a linked item:");
      for (const t of open) {
        lines.push(`- ${t.name} (${t.entryCount})`);
      }
    }
  } catch {
    /* insights optional */
  }

  const dismissed = listDismissedSuggestionKeys().slice(0, 30);
  if (dismissed.length) {
    lines.push(`Dismissed suggestions (never re-suggest): ${dismissed.join("; ")}`);
  }

  const corrections = listTrackerCorrections().slice(0, 20);
  if (corrections.length) {
    lines.push("Tracker placement corrections (prefer these):");
    for (const c of corrections) {
      lines.push(
        `- “${c.title}” → ${c.lifeAreaTitle}${
          c.parentTaskTitle ? ` › ${c.parentTaskTitle}` : " › To do"
        }`,
      );
    }
  }

  lines.push(
    "",
    "Suggestion rules:",
    "- Only propose when something recurs (≥2 times in this chat, or once here plus journal).",
    "- Only when no existing item covers it. At most one suggestion per kind per chat.",
    "- Use propose_* ACTION markers — they do not create. Counts/dates are validated from real IDs.",
    "- Never re-suggest dismissed keys.",
  );

  return lines.join("\n");
}

/** Keep last ~15 turns full; summarise older for the API payload. */
export function compressApiThreadForCost(
  turns: Array<{ role: "user" | "assistant"; content: string }>,
): Array<{ role: "user" | "assistant"; content: string }> {
  if (turns.length <= 16) return turns;
  const keep = turns.slice(-14);
  const older = turns.slice(0, -14);
  const summary = older
    .map((t) => `${t.role}: ${t.content.replace(/\s+/g, " ").trim().slice(0, 120)}`)
    .join(" · ")
    .slice(0, 1200);
  return [
    {
      role: "user",
      content: `[Earlier in this chat, summarised]: ${summary}`,
    },
    ...keep,
  ];
}
