/**
 * Story › Narration, by topic (consciously-story-by-topic §5): the prepared
 * story in read-only sections with the topic names, play-from-section, and
 * the quiet "Prepare again" hint when Input changed since.
 */

import { Play } from "lucide-react";
import { useState } from "react";
import { SelectChevron } from "@/components/select-chevron";
import {
  countWords,
  isStoryTopicId,
  storySectionKey,
  storySpeechSeconds,
  versionSections,
  type StoryTopicId,
  type StoryVersion,
  type StoryVersionSection,
} from "@/lib/manifesto-story";
import { STORY_TOPICS, storyTopicLabel } from "@/lib/story-topics";

const CARD =
  "rounded-2xl border border-border bg-card shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]";

function formatSectionLength(text: string): string {
  const sec = Math.max(5, Math.round(storySpeechSeconds(countWords(text)) / 5) * 5);
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  if (m === 0) return `${s}s`;
  return `${m}m ${String(s).padStart(2, "0")}s`;
}

function formatPrepared(iso: string | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

/** Topic sections in the §1 order, then any older non-topic sections. */
export function narrationSectionsByTopic(version: StoryVersion): StoryVersionSection[] {
  const all = versionSections(version);
  const topical = STORY_TOPICS.map((t) => all.find((s) => s.promptId === t.id)).filter(
    (s): s is StoryVersionSection => Boolean(s),
  );
  const rest = all.filter((s) => !isStoryTopicId(s.promptId));
  return [...topical, ...rest];
}

export function StoryPrepareAgainHint({
  staleTopicIds,
  onPrepareAgain,
}: {
  staleTopicIds: readonly StoryTopicId[];
  onPrepareAgain: () => void;
}) {
  if (staleTopicIds.length === 0) return null;
  const what =
    staleTopicIds.length === 1 ? storyTopicLabel(staleTopicIds[0]) : "your story";
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-accent-soft/60 px-4 py-3.5">
      <p className="min-w-0 flex-1 text-[14.5px] leading-snug text-foreground/85">
        You{"\u2019"}ve added to {what} since this was prepared.
      </p>
      <button
        type="button"
        onClick={onPrepareAgain}
        className="shrink-0 cursor-pointer text-[15px] font-semibold text-accent-link transition-opacity hover:opacity-80"
      >
        Prepare again
      </button>
    </div>
  );
}

export function StoryNarrationByTopicCard({
  version,
  onPlaySection,
}: {
  version: StoryVersion;
  onPlaySection: (section: StoryVersionSection) => void;
}) {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const sections = narrationSectionsByTopic(version);
  const n = sections.length;
  const when = formatPrepared(version.preparedAt ?? version.createdAt);
  return (
    <section className={`${CARD} flex flex-col px-[22px] pb-2 pt-5`}>
      <span className="font-ui text-[11px] font-semibold uppercase tracking-[1.6px] text-accent-link">
        Narration · {n} section{n === 1 ? "" : "s"}
      </span>
      <p className="mt-1 text-[13px] leading-snug text-muted">
        Prepared {when || "recently"}. Play from any section.
      </p>
      <ul className="mt-2 flex flex-col divide-y divide-border">
        {sections.map((s) => {
          const key = storySectionKey(s);
          const open = openKey === key;
          const name = storyTopicLabel(s.promptId) || s.heading || "Opening";
          return (
            <li key={key} className="flex flex-col py-3">
              <div className="flex items-center gap-3.5">
                <button
                  type="button"
                  aria-label={`Play from ${name}`}
                  onClick={() => onPlaySection(s)}
                  className="accent-fill-gradient flex h-[34px] w-[34px] shrink-0 cursor-pointer items-center justify-center rounded-full border border-accent-button text-on-accent transition-opacity hover:opacity-90"
                >
                  <Play className="ml-0.5 h-3 w-3 fill-current" aria-hidden />
                </button>
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => setOpenKey(open ? null : key)}
                  className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left"
                >
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-[15px] font-semibold text-foreground">{name}</span>
                    <span className="text-[12.5px] text-muted/70">
                      {formatSectionLength(s.text)}
                    </span>
                  </span>
                  <SelectChevron open={open} className="h-4 w-4" />
                </button>
              </div>
              {open ? (
                <p className="mt-3 whitespace-pre-wrap text-[15px] leading-[1.6] text-foreground">
                  {s.text}
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
