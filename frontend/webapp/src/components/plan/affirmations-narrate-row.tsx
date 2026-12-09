/**
 * One-row affirmations narrate control for Home Manifest + pinned
 * (consciously-affirmations-narrate-v3 / home-dashboard / home-pinned).
 */

import { Loader2, Pause, Play, Quote, Sparkles } from "lucide-react";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useNavigate } from "react-router-dom";
import { useLibraryPlayer } from "@/components/library-player-provider";
import {
  AFFIRMATION_LINE_COUNT,
  ensureTodayAffirmations,
  estimateAffirmationNarrationCredits,
  loadAffirmations,
  localDateKey,
  patchAffirmationNarration,
  subscribeAffirmations,
  todayNarration,
  type AffirmationNarrationMeta,
} from "@/lib/daily-affirmations";
import {
  affirmationNarrationS3Key,
  affirmationPlaybackIndex,
  isAffirmationNarrationTrack,
  narrateTodayAffirmations,
  playTodayAffirmationNarration,
} from "@/lib/daily-affirmations-narration";
import { listBackgroundAudio } from "@/lib/medimade-api";
import { readRecentSoundIds } from "@/lib/create-sound-picks";
import { soundDisplayName } from "@/lib/sound-taxonomy";

function repeatLabel(repeatFor: AffirmationNarrationMeta["repeatFor"]): string {
  if (repeatFor === "until") return "until I stop";
  return `${repeatFor} min`;
}

export function AffirmationsNarrateRow({
  borderless = false,
  onOpen,
}: {
  /** No card border/shadow — for nesting inside Home Manifest / pin rows. */
  borderless?: boolean;
  /** Tap outside the pill opens this (default: Manifest affirmations). */
  onOpen?: () => void;
}) {
  const navigate = useNavigate();
  const store = useSyncExternalStore(
    subscribeAffirmations,
    loadAffirmations,
    loadAffirmations,
  );
  const {
    playTrack,
    patchNowPlaying,
    seekTo,
    dismiss,
    setPlaybackTimeListener,
    playingS3Key,
    nowPlaying,
    toggleCurrent,
    playbackTimeSeconds,
  } = useLibraryPlayer();
  const playerHandles = useMemo(
    () => ({
      playTrack,
      patchNowPlaying,
      seekTo,
      dismiss,
      setPlaybackTimeListener,
    }),
    [playTrack, patchNowPlaying, seekTo, dismiss, setPlaybackTimeListener],
  );

  const today = localDateKey();
  const day = store.today?.dateKey === today ? store.today : null;
  const lines = (day?.lines ?? []).filter((line) => !line.removed);
  const narration = todayNarration(store);
  const creditEstimate = estimateAffirmationNarrationCredits(
    lines.map((line) => line.text),
  );
  const lineCount = lines.length || AFFIRMATION_LINE_COUNT;
  const narrationKey = affirmationNarrationS3Key(today);
  const playing =
    isAffirmationNarrationTrack(nowPlaying?.s3Key) &&
    playingS3Key === narrationKey;
  const loaded =
    isAffirmationNarrationTrack(nowPlaying?.s3Key) &&
    nowPlaying?.s3Key === narrationKey;
  void playbackTimeSeconds;
  const playIndex = affirmationPlaybackIndex();

  useEffect(() => {
    if (!store.enabled || store.paused || day) return;
    let cancelled = false;
    void ensureTodayAffirmations().catch(() => {
      /* Manifest card surfaces failure */
    });
    return () => {
      cancelled = true;
      void cancelled;
    };
  }, [day, store.enabled, store.paused]);

  useEffect(() => {
    if (narration.soundscapeKey) return;
    let cancelled = false;
    void listBackgroundAudio()
      .then((data) => {
        if (cancelled) return;
        const compositions = data.compositions ?? [];
        const recent = readRecentSoundIds();
        const hit =
          recent.map((id) => compositions.find((c) => c.key === id)).find(Boolean) ??
          compositions[0];
        if (!hit) return;
        patchAffirmationNarration({
          soundscapeKey: hit.key,
          soundscapeName: soundDisplayName(hit.name),
        });
      })
      .catch(() => {
        /* */
      });
    return () => {
      cancelled = true;
    };
  }, [narration.soundscapeKey]);

  if (!store.enabled || store.paused || !lines.length) return null;

  const ready = narration.status === "ready";
  const narrating = narration.status === "narrating";
  const credits = narration.credits || creditEstimate;
  const soundscape = narration.soundscapeName || "Soundscape";

  let subline: string;
  if (playing) {
    const n = (playIndex ?? 0) + 1;
    subline = `${n} of ${lineCount} · ${soundscape}`;
  } else if (ready) {
    subline = `${soundscape} · ${repeatLabel(narration.repeatFor)}`;
  } else if (narrating) {
    subline = `${lineCount} for today`;
  } else {
    subline = `${lineCount} for today · ${credits} credit${credits === 1 ? "" : "s"}`;
  }

  function openAll() {
    if (onOpen) onOpen();
    else navigate("/manifest?affirmations=open");
  }

  return (
    <div
      className={
        borderless
          ? "relative flex w-full items-center gap-3 overflow-hidden py-1 text-left"
          : "relative flex w-full items-center gap-3 overflow-hidden rounded-2xl border border-border bg-card px-4 py-3.5 text-left shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]"
      }
    >
      <button
        type="button"
        aria-label="See all affirmations"
        onClick={openAll}
        className="absolute inset-0 z-0 cursor-pointer"
      />
      <span
        className="relative z-[1] inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-link"
        aria-hidden
      >
        <Quote className="size-[18px]" strokeWidth={2} />
      </span>
      <div className="relative z-[1] min-w-0 flex-1 pointer-events-none">
        <p className="text-[15px] font-semibold leading-tight text-foreground">
          Today&apos;s affirmations
        </p>
        <p className="mt-0.5 truncate text-[13px] leading-snug text-muted">
          {subline}
        </p>
      </div>
      {!ready && !narrating ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            void narrateTodayAffirmations().catch(() => {
              /* */
            });
          }}
          className="accent-fill-gradient relative z-[1] inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold text-on-accent"
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden />
          Narrate
        </button>
      ) : null}
      {narrating ? (
        <button
          type="button"
          disabled
          className="relative z-[1] inline-flex h-9 shrink-0 cursor-not-allowed items-center gap-1.5 rounded-full border border-border bg-card px-3.5 text-[13px] font-semibold text-muted"
        >
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
          Narrating…
        </button>
      ) : null}
      {ready && !playing ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (loaded) toggleCurrent();
            else
              void playTodayAffirmationNarration(playerHandles, {
                soundscapeKey: narration.soundscapeKey,
                soundscapeName: narration.soundscapeName,
                repeatFor: narration.repeatFor,
              }).catch(() => {
                /* */
              });
          }}
          className="accent-fill-gradient relative z-[1] inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold text-on-accent"
        >
          <Play className="h-3.5 w-3.5 fill-current" aria-hidden />
          Play
        </button>
      ) : null}
      {playing ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            toggleCurrent();
          }}
          className="accent-fill-gradient relative z-[1] inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold text-on-accent"
        >
          <Pause className="h-3.5 w-3.5 fill-current" aria-hidden />
          Pause
        </button>
      ) : null}
    </div>
  );
}
