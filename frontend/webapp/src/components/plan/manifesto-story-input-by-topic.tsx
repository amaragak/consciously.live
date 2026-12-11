/**
 * Story › Input, by topic (consciously-story-by-topic §3): one row per core
 * topic with the user's own words — first line + word count, or "Not covered
 * yet · Add".
 */

import { SelectChevron } from "@/components/select-chevron";
import type { StoryTopicId, StoryTopicNoteV1 } from "@/lib/manifesto-story";
import {
  STORY_TOPICS,
  notesForTopic,
  topicFirstLine,
  topicWordCount,
} from "@/lib/story-topics";

const CARD =
  "rounded-2xl border border-border bg-card shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]";
const EYEBROW =
  "font-ui text-[11px] font-semibold uppercase tracking-[1.6px] text-accent-link";

export function StoryInputByTopicCard({
  notes,
  onOpenTopic,
  onAddTopic,
}: {
  notes: readonly StoryTopicNoteV1[];
  onOpenTopic: (id: StoryTopicId) => void;
  onAddTopic: (id: StoryTopicId) => void;
}) {
  return (
    <section className={`${CARD} flex flex-col px-[22px] pb-2 pt-5`}>
      <span className={EYEBROW}>Your words · by topic</span>
      <p className="mt-1 text-[13px] leading-snug text-muted">
        What you said, as you said it. Narration is prepared from this.
      </p>
      <ul className="mt-2 flex flex-col divide-y divide-border">
        {STORY_TOPICS.map((t) => {
          const list = notesForTopic(notes, t.id);
          if (list.length === 0) {
            return (
              <li key={t.id} className="flex items-center gap-3 py-3.5">
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-[15px] font-semibold text-foreground">
                    {t.label}
                  </span>
                  <span className="text-[13.5px] text-muted/70">Not covered yet</span>
                </div>
                <button
                  type="button"
                  onClick={() => onAddTopic(t.id)}
                  className="shrink-0 cursor-pointer px-1 text-[14px] font-semibold text-accent-link transition-opacity hover:opacity-80"
                >
                  Add
                </button>
              </li>
            );
          }
          const words = topicWordCount(list);
          return (
            <li key={t.id}>
              <button
                type="button"
                onClick={() => onOpenTopic(t.id)}
                className="flex w-full cursor-pointer items-center gap-3 py-3.5 text-left"
              >
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-[15px] font-semibold text-foreground">
                    {t.label}
                  </span>
                  <span className="truncate text-[13.5px] text-muted">
                    {topicFirstLine(list)}
                  </span>
                </span>
                <span className="shrink-0 text-[12.5px] text-muted/70">
                  {words.toLocaleString()} word{words === 1 ? "" : "s"}
                </span>
                <SelectChevron direction="right" className="h-4 w-4" />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
