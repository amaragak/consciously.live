/**
 * Manifest › Affirmations — list, narrate/play, Keep / Not for me
 * (consciously-affirmations-page).
 */

import { Heart, Loader2, Pause, Play, Sparkles, X } from "lucide-react";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useNavigate } from "react-router-dom";
import { useLibraryPlayer } from "@/components/library-player-provider";
import { ManifestForNowLine } from "@/components/plan/manifest-for-now-line";
import { BottomSheet } from "@/components/plan/raise-ceiling-panel";
import { SelectChevron } from "@/components/select-chevron";
import { readRecentSoundIds } from "@/lib/create-sound-picks";
import {
  AFFIRMATION_LINE_COUNT,
  affirmationDateLabel,
  dismissAffirmation,
  ensureTodayAffirmations,
  estimateAffirmationNarrationCredits,
  loadAffirmations,
  localDateKey,
  patchAffirmationNarration,
  subscribeAffirmations,
  todayNarration,
  toggleKeepAffirmation,
  undoDismissAffirmation,
  type AffirmationNarrationMeta,
} from "@/lib/daily-affirmations";
import {
  affirmationNarrationS3Key,
  affirmationPlaybackIndex,
  isAffirmationNarrationTrack,
  narrateTodayAffirmations,
  playTodayAffirmationNarration,
  setAffirmationPlaybackRepeat,
  syncAffirmationPlaybackSoundscape,
} from "@/lib/daily-affirmations-narration";
import { pushAppToast } from "@/lib/app-toast";
import {
  getMedimadeMediaBaseUrl,
  listBackgroundAudio,
  type BackgroundAudioItem,
} from "@/lib/medimade-api";
import { loadManifestFilledBits } from "@/lib/manifest-getting-started";
import { soundDisplayName } from "@/lib/sound-taxonomy";

function repeatLabel(repeatFor: AffirmationNarrationMeta["repeatFor"]): string {
  if (repeatFor === "until") return "until I stop";
  return `${repeatFor} min`;
}

export function ManifestAffirmationsPage() {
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

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [soundPickerOpen, setSoundPickerOpen] = useState(false);
  const [soundscapes, setSoundscapes] = useState<BackgroundAudioItem[]>([]);
  const [foundationsEmpty, setFoundationsEmpty] = useState(
    () => !loadManifestFilledBits().foundations,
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
  const ready = narration.status === "ready";
  const narrating = narration.status === "narrating";
  const credits = narration.credits || creditEstimate;
  const soundscape = narration.soundscapeName || "Soundscape";
  const keptCount = store.saved.length;

  useEffect(() => {
    if (!store.enabled || store.paused || day) return;
    void ensureTodayAffirmations().catch(() => {});
  }, [day, store.enabled, store.paused]);

  useEffect(() => {
    setFoundationsEmpty(!loadManifestFilledBits().foundations);
  }, [store.today?.generatedAt, store.saved.length]);

  useEffect(() => {
    let cancelled = false;
    void listBackgroundAudio()
      .then((data) => {
        if (!cancelled) setSoundscapes(data.compositions ?? []);
      })
      .catch(() => {
        if (!cancelled) setSoundscapes([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (narration.soundscapeKey || !soundscapes.length) return;
    const recent = readRecentSoundIds();
    const hit =
      recent.map((id) => soundscapes.find((c) => c.key === id)).find(Boolean) ??
      soundscapes[0];
    if (!hit) return;
    patchAffirmationNarration({
      soundscapeKey: hit.key,
      soundscapeName: soundDisplayName(hit.name),
    });
  }, [narration.soundscapeKey, soundscapes]);

  let statusLine: string;
  if (playing) {
    statusLine = `Playing ${(playIndex ?? 0) + 1} of ${lineCount}`;
  } else if (ready) {
    statusLine = `${lineCount} for today · narrated`;
  } else {
    statusLine = `${lineCount} for today. Narrate them to listen over a soundscape.`;
  }

  function onKeep(lineId: string, wasKept: boolean) {
    toggleKeepAffirmation(lineId);
    if (wasKept) {
      pushAppToast("No longer kept.", {
        durationMs: 4000,
        action: {
          label: "Undo",
          onClick: () => toggleKeepAffirmation(lineId),
        },
      });
    } else {
      pushAppToast("Kept. It'll come back on other days.", {
        durationMs: 4000,
        action: {
          label: "Undo",
          onClick: () => toggleKeepAffirmation(lineId),
        },
      });
    }
  }

  function onDismiss(lineId: string) {
    dismissAffirmation(lineId);
    pushAppToast("Removed. You won't see this one again.", {
      durationMs: 4000,
      action: {
        label: "Undo",
        onClick: () => undoDismissAffirmation(lineId),
      },
    });
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 px-4 pb-[calc(var(--app-mobile-tab-h,5.5rem)+1.5rem)] pt-3 sm:px-6">
      {foundationsEmpty ? (
        <ManifestForNowLine
          text="Add your foundations to make these more about you."
          href="/manifest/foundations"
        />
      ) : null}

      <section className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 shadow-[0_2px_10px_rgba(15,27,45,0.04)]">
        <p className="text-[13px] text-muted">{statusLine}</p>
        <div className="flex items-center gap-3">
          {!ready && !narrating ? (
            <button
              type="button"
              onClick={() => {
                void narrateTodayAffirmations().catch(() => {});
              }}
              className="accent-fill-gradient inline-flex h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-4 text-[15px] font-semibold text-on-accent"
            >
              <Sparkles className="h-4 w-4" aria-hidden />
              Narrate · {credits} credit{credits === 1 ? "" : "s"}
            </button>
          ) : null}
          {narrating ? (
            <button
              type="button"
              disabled
              className="inline-flex h-11 shrink-0 cursor-not-allowed items-center gap-1.5 rounded-full border border-border bg-card px-4 text-[15px] font-semibold text-muted"
            >
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              Narrating…
            </button>
          ) : null}
          {ready && !playing ? (
            <button
              type="button"
              onClick={() => {
                if (loaded) toggleCurrent();
                else
                  void playTodayAffirmationNarration(playerHandles, {
                    soundscapeKey: narration.soundscapeKey,
                    soundscapeName: narration.soundscapeName,
                    repeatFor: narration.repeatFor,
                  }).catch(() => {});
              }}
              className="accent-fill-gradient inline-flex h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-4 text-[15px] font-semibold text-on-accent"
            >
              <Play className="h-4 w-4 fill-current" aria-hidden />
              Play
            </button>
          ) : null}
          {playing ? (
            <button
              type="button"
              onClick={() => toggleCurrent()}
              className="accent-fill-gradient inline-flex h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-4 text-[15px] font-semibold text-on-accent"
            >
              <Pause className="h-4 w-4 fill-current" aria-hidden />
              Pause
            </button>
          ) : null}
          {ready ? (
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="ml-auto inline-flex min-w-0 cursor-pointer items-center gap-0.5 text-[13.5px] text-muted"
            >
              <span className="truncate">
                {soundscape} · {repeatLabel(narration.repeatFor)}
              </span>
              <SelectChevron className="shrink-0" />
            </button>
          ) : null}
        </div>
        <button
          type="button"
          onClick={() => navigate("/manifest/affirmations/kept")}
          className="flex w-full cursor-pointer items-center gap-2 border-t border-border pt-3 text-left"
        >
          <Heart
            className="h-[15px] w-[15px] shrink-0 text-accent-link"
            fill="currentColor"
            aria-hidden
          />
          <span className="text-[14.5px] font-semibold text-foreground">Kept</span>
          <span className="ml-auto text-[13px] text-muted">{keptCount}</span>
          <SelectChevron direction="right" className="shrink-0" />
        </button>
      </section>

      <p className="px-0.5 text-[11px] font-semibold uppercase tracking-[1.6px] text-accent-link">
        {affirmationDateLabel()}
      </p>

      <section className="rounded-2xl border border-border bg-card p-4 shadow-[0_2px_10px_rgba(15,27,45,0.04)]">
        {!lines.length ? (
          <p className="py-6 text-center text-[14px] text-muted">
            Today&apos;s affirmations will show up when they&apos;re ready.
          </p>
        ) : (
          <ul>
            {lines.map((line, index) => {
              const active = playing && playIndex === index;
              return (
                <li
                  key={line.id}
                  className={`relative flex items-start gap-3 border-b border-border py-3.5 last:border-b-0 ${
                    active
                      ? "rounded-xl bg-[color-mix(in_srgb,var(--accent)_12%,transparent)] pl-3"
                      : ""
                  }`}
                >
                  {active ? (
                    <span
                      className="absolute bottom-2 left-0 top-2 w-[3px] rounded-full bg-[var(--accent,#D9B87C)]"
                      aria-hidden
                    />
                  ) : null}
                  <div className="min-w-0 flex-1">
                    <p className="text-[16px] leading-[1.45] text-foreground">
                      {line.text}
                    </p>
                    {line.source ? (
                      <span className="mt-2 inline-flex rounded-full border border-border px-2 py-0.5 text-[12px] font-semibold text-accent-link">
                        {line.source}
                      </span>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    aria-pressed={line.kept}
                    aria-label={line.kept ? "Kept" : "Keep"}
                    onClick={() => onKeep(line.id, line.kept)}
                    className={`inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center ${
                      line.kept ? "text-accent-link" : "text-muted"
                    }`}
                  >
                    {/* Was: Bookmark keep icon (consciously-affirmations-page → heart). */}
                    <Heart
                      className="h-[18px] w-[18px]"
                      fill={line.kept ? "currentColor" : "none"}
                      aria-hidden
                    />
                  </button>
                  <button
                    type="button"
                    aria-label="Not for me"
                    onClick={() => onDismiss(line.id)}
                    className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center text-muted"
                  >
                    <X className="h-[15px] w-[15px]" aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Was: headphones + ⋯ icon buttons on the overview expanded card. */}

      {settingsOpen ? (
        <AffirmationsSettingsSheet
          narration={narration}
          onClose={() => setSettingsOpen(false)}
          onOpenSoundscape={() => {
            setSettingsOpen(false);
            setSoundPickerOpen(true);
          }}
          onRepeat={(repeatFor) => {
            patchAffirmationNarration({ repeatFor });
            setAffirmationPlaybackRepeat(repeatFor);
          }}
        />
      ) : null}
      {soundPickerOpen ? (
        <SoundscapePickSheet
          items={soundscapes}
          value={narration.soundscapeKey}
          onClose={() => setSoundPickerOpen(false)}
          onPick={(item) => {
            patchAffirmationNarration({
              soundscapeKey: item.key,
              soundscapeName: soundDisplayName(item.name),
            });
            syncAffirmationPlaybackSoundscape(playerHandles, item.key);
            setSoundPickerOpen(false);
          }}
        />
      ) : null}
    </div>
  );
}

function AffirmationsSettingsSheet({
  narration,
  onClose,
  onOpenSoundscape,
  onRepeat,
}: {
  narration: AffirmationNarrationMeta;
  onClose: () => void;
  onOpenSoundscape: () => void;
  onRepeat: (v: AffirmationNarrationMeta["repeatFor"]) => void;
}) {
  return (
    <BottomSheet
      open
      onClose={onClose}
      title="Affirmations"
      titleStyle="plain"
      heightMode="fit"
      top={120}
    >
      <div className="px-1 pb-5">
        <button
          type="button"
          onClick={onOpenSoundscape}
          className="flex w-full cursor-pointer items-center justify-between gap-2 border-t border-border py-3 text-left text-[14px]"
        >
          <span className="text-muted">Soundscape</span>
          <span className="flex min-w-0 items-center gap-0.5 font-medium text-foreground">
            <span className="truncate">
              {narration.soundscapeName || "Choose soundscape"}
            </span>
            <SelectChevron direction="right" />
          </span>
        </button>
        <div className="border-t border-border pt-3">
          <p className="text-[13px] text-muted">Keep repeating for</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {(
              [
                ["until", "Until I stop"],
                ["5", "5 min"],
                ["10", "10 min"],
                ["20", "20 min"],
              ] as const
            ).map(([id, label]) => {
              const on = narration.repeatFor === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onRepeat(id)}
                  className={
                    on
                      ? "inline-flex h-8 cursor-pointer items-center rounded-full bg-foreground px-3 text-[13px] font-semibold text-background"
                      : "inline-flex h-8 cursor-pointer items-center rounded-full border border-border bg-card px-3 text-[13px] font-semibold text-foreground"
                  }
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </BottomSheet>
  );
}

function SoundscapePickSheet({
  items,
  value,
  onClose,
  onPick,
}: {
  items: BackgroundAudioItem[];
  value: string | null;
  onClose: () => void;
  onPick: (item: BackgroundAudioItem) => void;
}) {
  const mediaBase = getMedimadeMediaBaseUrl();
  const recent = readRecentSoundIds();
  const ordered = useMemo(() => {
    const byKey = new Map(items.map((i) => [i.key, i]));
    const head = recent
      .map((k) => byKey.get(k))
      .filter((x): x is BackgroundAudioItem => Boolean(x));
    const rest = items.filter((i) => !recent.includes(i.key));
    return [...head, ...rest];
  }, [items, recent]);

  return (
    <BottomSheet
      open
      onClose={onClose}
      title="Soundscape"
      titleStyle="plain"
      heightMode="fit"
      top={120}
    >
      <ul className="max-h-[60vh] overflow-y-auto px-1 pb-4">
        {ordered.map((item) => {
          const selected = item.key === value;
          return (
            <li key={item.key}>
              <button
                type="button"
                onClick={() => onPick(item)}
                className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-3 text-left text-[15px] ${
                  selected
                    ? "bg-[color-mix(in_srgb,var(--accent)_14%,transparent)] font-semibold text-foreground"
                    : "text-foreground hover:bg-muted/40"
                }`}
              >
                <span className="min-w-0 truncate">{soundDisplayName(item.name)}</span>
                {selected ? (
                  <span className="shrink-0 text-[12px] font-semibold text-accent-link">
                    Selected
                  </span>
                ) : null}
              </button>
            </li>
          );
        })}
        {!ordered.length ? (
          <li className="px-3 py-6 text-[14px] text-muted">
            No soundscapes available{mediaBase ? "" : " yet"}.
          </li>
        ) : null}
      </ul>
    </BottomSheet>
  );
}
