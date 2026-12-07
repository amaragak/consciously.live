/**
 * Manifest overview Story — hero-embedded block (consciously-manifest-hero-order).
 * Was: standalone card (empty → chat → draft → narrated).
 */

import type { MouseEvent } from "react";
import { Play } from "lucide-react";
import { Link, useRouter } from "@/lib/spa-nav";
import { SelectChevron } from "@/components/select-chevron";
import { PrimaryCreateButton } from "@/components/primary-create-button";
import { useLibraryPlayer } from "@/components/library-player-provider";
import {
  LIGHT_ACCENT_TEXT,
  MANIFESTO_EYEBROW_CLASS,
} from "@/components/plan/manifesto-section";
import {
  STORY_CHAT_CORE,
  STORY_CHAT_CORE_COUNT,
} from "@/lib/manifesto-story-chat-questions";
import {
  draftIsEmpty,
  draftPlainText,
  loadManifestoStoryStore,
  type ManifestoStoryStoreV1,
} from "@/lib/manifesto-story";
import {
  STORY_DRAFT_HREF,
  STORY_NARRATION_HREF,
  resolveNarratedStoryPlacement,
  type NarratedStoryPlacement,
} from "@/lib/manifesto-story-placement";
import type { LibraryMeditationItem } from "@/lib/medimade-api";

const CARD =
  "rounded-2xl border border-border bg-card shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]";
const CTA =
  "accent-fill-gradient inline-flex h-10 cursor-pointer items-center justify-center rounded-full px-5 text-sm font-semibold text-on-accent";
const LINK =
  "inline-flex items-center gap-0.5 text-sm font-semibold text-accent-link hover:opacity-80";

export type ManifestStoryCardModel =
  | { kind: "empty" }
  | { kind: "chat"; covered: number; total: number }
  | { kind: "draft"; preview: string }
  | {
      kind: "narrated";
      placement: NarratedStoryPlacement;
      preview: string;
    };

export function resolveManifestStoryCardModel(
  libraryItems: readonly LibraryMeditationItem[],
  store: ManifestoStoryStoreV1 = loadManifestoStoryStore(),
): ManifestStoryCardModel {
  const placement = resolveNarratedStoryPlacement(libraryItems, store);
  const plain = draftPlainText(store.draft).replace(/\s+/g, " ").trim();
  if (placement) {
    const third = placement.version.thirdPersonText.replace(/\s+/g, " ").trim();
    return {
      kind: "narrated",
      placement,
      preview: plain || third,
    };
  }
  if (!draftIsEmpty(store.draft)) {
    return { kind: "draft", preview: plain };
  }
  const chat = store.chatIntake;
  if (chat && chat.messages.length > 0) {
    const coveredIds = new Set(chat.coverage.map((c) => c.questionId));
    const covered = STORY_CHAT_CORE.filter((q) => coveredIds.has(q.id)).length;
    return {
      kind: "chat",
      covered,
      total: STORY_CHAT_CORE_COUNT,
    };
  }
  return { kind: "empty" };
}

function ProgressSegments({ filled, total }: { filled: number; total: number }) {
  return (
    <div className="flex gap-1" aria-hidden>
      {Array.from({ length: total }, (_, i) => (
        <span
          key={i}
          className={`h-1.5 flex-1 rounded-full ${
            i < filled ? "bg-success" : "bg-border"
          }`}
        />
      ))}
    </div>
  );
}

function PlayCircle({
  label,
  onClick,
}: {
  label: string;
  onClick: (e: MouseEvent) => void;
}) {
  return (
    <PrimaryCreateButton
      variant="compact"
      leadingPlus={false}
      aria-label={label}
      onClick={onClick}
      className="!rounded-full"
      style={{ width: 44, height: 44, borderRadius: 9999 }}
    >
      <svg width={14} height={14} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
        <path d="M8 5v14l11-7z" />
      </svg>
    </PrimaryCreateButton>
  );
}

/**
 * Story block inside the navy manifesto hero (consciously-manifest-hero-order).
 */
export function ManifestHeroStoryBlock({
  model,
}: {
  model: ManifestStoryCardModel;
}) {
  const { playItem } = useLibraryPlayer();
  const router = useRouter();
  const preview =
    model.kind === "draft" || model.kind === "narrated"
      ? model.preview.trim()
      : "";
  const hasStory = Boolean(preview);

  if (!hasStory) {
    return (
      <div className="flex flex-col gap-2.5">
        <span className={`${MANIFESTO_EYEBROW_CLASS} ${LIGHT_ACCENT_TEXT}`}>
          Your story
        </span>
        <Link
          href={STORY_DRAFT_HREF}
          className={`inline-flex items-center gap-0.5 text-[14px] font-semibold ${LIGHT_ACCENT_TEXT}`}
        >
          Write your story
          <SelectChevron direction="right" className={LIGHT_ACCENT_TEXT} />
        </Link>
      </div>
    );
  }

  function onListen(e: MouseEvent) {
    e.preventDefault();
    if (model.kind === "narrated") {
      playItem(model.placement.libraryItem);
      return;
    }
    // Same destination as today's Narrate CTA.
    router.push(STORY_NARRATION_HREF);
  }

  return (
    <div className="flex flex-col gap-2.5">
      <span className={`${MANIFESTO_EYEBROW_CLASS} ${LIGHT_ACCENT_TEXT}`}>
        Your story
      </span>
      <p className="line-clamp-2 text-[14px] leading-relaxed text-white/70">
        {preview}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onListen}
          className="accent-fill-gradient inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-full px-4 text-sm font-semibold text-on-accent"
        >
          <Play className="size-3.5 fill-current" strokeWidth={0} aria-hidden />
          Listen to your story
        </button>
        <Link
          href={STORY_DRAFT_HREF}
          className={`inline-flex items-center gap-0.5 text-[14px] font-semibold ${LIGHT_ACCENT_TEXT}`}
        >
          Read
          <SelectChevron direction="right" className={LIGHT_ACCENT_TEXT} />
        </Link>
      </div>
    </div>
  );
}

/* Was: standalone Story card on the Manifest page (consciously-manifest-hero-order → hero). */
export function ManifestOverviewStoryCard({
  model,
  className = "",
}: {
  model: ManifestStoryCardModel;
  className?: string;
}) {
  const { playItem } = useLibraryPlayer();

  return (
    <section
      aria-label="Your story"
      className={`${CARD} flex flex-col gap-3 px-4 py-3.5 sm:px-5 sm:py-4 ${className}`}
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className={`${MANIFESTO_EYEBROW_CLASS} text-accent-strong`}>
          Your story
        </h2>
        {model.kind === "narrated" ? (
          <Link href={STORY_NARRATION_HREF} className={LINK}>
            Open
            <SelectChevron direction="right" />
          </Link>
        ) : null}
      </div>

      {model.kind === "empty" ? (
        <>
          <p className="text-[14px] leading-relaxed text-foreground/85">
            Describe the life you want, and we’ll write it as your story and
            narrate it for you.
          </p>
          <div>
            <Link href={STORY_DRAFT_HREF} className={CTA}>
              Start your story
            </Link>
          </div>
        </>
      ) : null}

      {model.kind === "chat" ? (
        <>
          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium text-foreground">
              {model.covered} of {model.total} core questions covered
            </p>
            <ProgressSegments filled={model.covered} total={model.total} />
          </div>
          <div>
            <Link href={STORY_DRAFT_HREF} className={CTA}>
              Continue
            </Link>
          </div>
        </>
      ) : null}

      {model.kind === "draft" ? (
        <>
          <p className="line-clamp-2 text-[14px] leading-relaxed text-foreground">
            {model.preview || "Your story is ready to narrate."}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Link href={STORY_NARRATION_HREF} className={CTA}>
              Narrate
            </Link>
            <Link href={STORY_DRAFT_HREF} className={LINK}>
              Open
              <SelectChevron direction="right" />
            </Link>
          </div>
        </>
      ) : null}

      {model.kind === "narrated" ? (
        <div className="flex items-start gap-3">
          <PlayCircle
            label={`Play ${model.placement.minutes} min story`}
            onClick={(e) => {
              e.preventDefault();
              playItem(model.placement.libraryItem);
            }}
          />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <p className="text-xs font-semibold text-muted">
              {model.placement.minutes} min
            </p>
            <p className="line-clamp-2 text-[14px] leading-relaxed text-foreground">
              {model.preview || "Your narrated story."}
            </p>
          </div>
        </div>
      ) : null}
    </section>
  );
}
