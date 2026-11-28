
import {
  isHealLinkedJob,
  loadHealMeditationLinks,
} from "@/lib/heal-meditation-links";
import {
  liveMixTrack,
  useLibraryPlayer,
} from "@/components/library-player-provider";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import {
  IconSparkles,
} from "@tabler/icons-react";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SearchInput } from "@/components/search-input";
import {
  DelayedPlaceholder,
  DetailPlaceholder,
  EmptyState,
  LibraryListPlaceholder,
  LoadError,
  readLoadCache,
  useDelayedLoading,
  writeLoadCache,
} from "@/components/loading-placeholder";
import { PrimaryCreateButton } from "@/components/primary-create-button";
import { SelectChevron } from "@/components/select-chevron";
import { ListenShareSheet } from "@/components/listen-share-sheet";
import {
  type LibraryMeditationItem,
  type LibraryProgram,
  type LibraryProgramDay,
  libraryMeditationCategoryLabel,
  listLibraryMeditations,
  listLibraryPrograms,
  getMeditationAudioJobStatus,
  listBackgroundAudio,
  patchMeditationFavourite,
  patchMeditationArchived,
  patchMeditationPublic,
  patchMeditationBackgroundMix,
  type ListenShareSnapshot,
  fetchAdminListen,
  setAdminListenAsExample,
  unsetAdminListenAsExample,
  patchMeditationRating,
  patchMeditationDevRefresh,
  backgroundAudioPlaybackKey,
  backgroundAudioStreamingKey,
  getMedimadeMediaBaseUrl,
  type BackgroundAudioItem,
} from "@/lib/medimade-api";
import { useOfflineDownloads } from "@/lib/native/use-offline-downloads";
import {
  markMeditationStaleIfMixChanged,
} from "@/lib/native/offline-downloads";
import {
  formatBytes,
  meditationDownloadSizeLabel,
  meditationOfflineBedUrls,
  meditationOfflineFingerprint,
  removeMeditationDownload,
  saveMeditationForOffline,
  type MeditationBedCatalog,
} from "@/lib/native/offline-download-actions";
import { OfflineMeditationDownloadSheet } from "@/components/offline-meditation-download-sheet";
import {
  sortByAlgoliaOrder,
  useUserContentSearchIds,
} from "@/lib/use-user-content-search";
import { useMobileOrTouchChrome } from "@/hooks/use-mobile-or-touch-chrome";
import {
  shouldRenderDevUi,
  useDevUiSettings,
  isLocalDevHost,
} from "@/lib/dev-ui-settings";
import {
  estimateFishBillableUtf8Bytes,
  fishCostUsdFromBillableBytes,
  fishTtsModelLabel,
  fishUsdPerMillionForModel,
  formatFishCostUsd,
  generationTimingsFlyoverLines,
} from "@/lib/meditation-analytics";
import {
  CLAUDE_HAIKU_45_MODEL_ID,
  CLAUDE_MODEL_RATES,
  claudeModelLabel,
  claudeRatesPerMillion,
  claudeUsdFromTokens,
} from "@/lib/claude-pricing";
import { communityLibraryAsItems, itemMatchesLibraryCategory } from "@/lib/community-library";
import { marketingHref } from "@/lib/origins";
import { currentUserIsAdmin } from "@/lib/mvp-flags";
import {
  loadPendingGenerations,
  pendingHasCataloguedItem,
  retainUncataloguedPending,
  savePendingGenerations,
  PENDING_LIBRARY_GENERATIONS_CHANGED_EVENT,
  PENDING_LIBRARY_GENERATIONS_LS_KEY,
  type PendingLibraryGeneration,
} from "@/lib/pending-library-generations";
import {
  onMeditationGenerationReady,
  registerLibraryGenerationSurface,
  routeMeditationGenerationReady,
} from "@/lib/library-generation-surface";
import { notifyMeditationGenerationComplete } from "@/lib/meditation-generation-notifications";
import { unlockHtmlMediaPlayback } from "@/lib/audio-lead-buffer";
import { AppPrimaryTabsDesktop } from "@/components/app-primary-tabs";
import { SegmentedPillTabs } from "@/components/segmented-pill-tabs";
import {
  HEADER_SECTION_TABS_IDLE,
  HEADER_SECTION_TABS_SELECTED,
  HEADER_SECTION_TABS_TRACK,
} from "@/components/header-section-tabs";
import { LibraryEditMixSidebar } from "@/components/library-edit-mix-sidebar";
import MeditationDetail, {
  type MeditationDetailSource,
} from "@/components/meditation-detail";
import { WhiteboardBackChip } from "@/components/plan/life-area/whiteboard-return";
import {
  findLibraryItemByDetailId,
  isLibraryDetailFrom,
  LIBRARY_DETAIL_FROM_LABEL,
  libraryDetailIdFromPathname,
  libraryMeditationDetailHref,
  meditationSoundscapeName,
  setLibraryDetailFromCrumb,
  type LibraryDetailFrom,
} from "@/lib/library-meditation-detail";
import {
  SOUNDSCAPE_MIX_GAIN,
  type MixEditorValues,
} from "@/components/mix-editor-panel";
import type { MixerFactoryPreset } from "@/lib/mixer-factory-presets";
import {
  formatDuration,
  IconHeart,
  isPendingRow,
  LibraryMeditationCard,
  pendingGenerationToRow,
  type LibraryMeditationRow,
  type SpeechifyEmotionPlayback,
} from "@/components/library-meditation-card";
import { meditationSessionDurationSeconds } from "@consciously/common";
import {
  armReflectMeditationHandoff,
  meditationIdFromLibraryItem,
  reflectHandoffFromLibraryItem,
  reflectMeditationJournalHref,
  reflectionCountForMeditation,
} from "@/lib/journal-meditation-reflect";
import {
  subscribeJournalStore,
  type JournalMeditationSource,
} from "@/lib/journal-storage";
import {
  getMedimadeSessionDisplayName,
  getMedimadeSessionEmail,
} from "@/lib/auth-session";
import { firstNameFromAccount } from "@/lib/manifesto-print";
import {
  resolveNarratedStoryPlacement,
  storyMatchesSearch,
} from "@/lib/manifesto-story-placement";
import { StoryPlacementCard } from "@/components/plan/story-placement-card";

function formatGenerationElapsed(ms: number | null | undefined): string | null {
  if (typeof ms !== "number" || !Number.isFinite(ms) || ms < 0) return null;
  const totalSec = Math.round(ms / 1000);
  if (totalSec < 60) return `${totalSec}s`;
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  if (m < 60) return `${m}m ${s.toString().padStart(2, "0")}s`;
  const h = Math.floor(m / 60);
  const remM = m % 60;
  return `${h}h ${remM.toString().padStart(2, "0")}m`;
}

function formatUsd(usd: number): string {
  if (usd <= 0) return "$0";
  if (usd < 0.01) return `$${usd.toFixed(4)}`;
  return `$${usd.toFixed(3)}`;
}

/**
 * Script-generation spend, so Haiku and Sonnet runs can be compared side by
 * side in the library. Worker tokens are measured; coach chat is an estimate.
 */
function claudeCostFlyover(m: LibraryMeditationItem): {
  lines: string[];
  totalUsd: number;
} {
  const model = m.claudeModel ?? null;
  const wi = m.claudeHaiku45WorkerInputTokens;
  const wo = m.claudeHaiku45WorkerOutputTokens;
  const ci = m.claudeHaiku45ChatEstInputTokens;
  const co = m.claudeHaiku45ChatEstOutputTokens;
  const hasWorker = typeof wi === "number" && typeof wo === "number";
  const hasChat = typeof ci === "number" && typeof co === "number";
  if (!hasWorker && !hasChat) {
    return {
      lines: [`Claude · ${claudeModelLabel(model)}: no usage recorded`],
      totalUsd: 0,
    };
  }
  const rates = claudeRatesPerMillion(model);
  const workerUsd = hasWorker ? claudeUsdFromTokens(model, wi, wo) : 0;
  const chatUsd = hasChat ? claudeUsdFromTokens(model, ci, co) : 0;
  const inTokens = (hasWorker ? wi : 0) + (hasChat ? ci : 0);
  const outTokens = (hasWorker ? wo : 0) + (hasChat ? co : 0);
  const totalUsd = workerUsd + chatUsd;

  const lines = [`Claude · ${claudeModelLabel(model)}`];
  if (hasWorker) {
    lines.push(
      `Script + metadata: ${wi.toLocaleString()} in / ${wo.toLocaleString()} out · ${formatUsd(workerUsd)}`,
    );
  }
  if (hasChat) {
    lines.push(
      `Coach chat ≈ ${ci.toLocaleString()} in / ${co.toLocaleString()} out · ${formatUsd(chatUsd)}`,
    );
  }
  lines.push(
    `Tokens: ${inTokens.toLocaleString()} in / ${outTokens.toLocaleString()} out`,
    `Rate: $${rates.input} in / $${rates.output} out per MTok`,
    `This run ≈ ${formatUsd(totalUsd)}`,
  );

  // Same tokens priced against the other models, to compare Haiku vs Sonnet.
  // Rows written before the model was recorded are priced as Haiku.
  const pricedAs = model ?? CLAUDE_HAIKU_45_MODEL_ID;
  for (const [id, rate] of Object.entries(CLAUDE_MODEL_RATES)) {
    if (id === pricedAs) continue;
    const alt = claudeUsdFromTokens(id, inTokens, outTokens);
    const delta = totalUsd > 0 ? alt / totalUsd : 0;
    const factor = delta > 0 ? ` (${delta.toFixed(2)}×)` : "";
    lines.push(
      `If ${rate.label}: ${formatUsd(alt)}${factor} · $${rate.usdPerInputToken * 1_000_000} / $${
        rate.usdPerOutputToken * 1_000_000
      } per MTok`,
    );
  }

  return { lines, totalUsd };
}

function fishCostTooltipText(m: LibraryMeditationItem): string | null {
  const model = m.fishTtsModel ?? null;
  const est = estimateFishBillableUtf8Bytes({
    scriptUtf8Bytes: m.scriptUtf8Bytes,
    scriptText: m.scriptText,
    title: m.title,
    scriptTruncated: m.scriptTruncated,
  });
  const perMillion = fishUsdPerMillionForModel(model);
  const pcmPath = Boolean(m.generationTimings?.phases?.ttsPipelineMs);
  const ttsProvider =
    m.ttsProvider === "speechify" ||
    m.ttsProvider === "fish" ||
    m.ttsProvider === "orpheus"
      ? m.ttsProvider
      : pcmPath
        ? "speechify"
        : "fish";
  const lines: string[] = [];
  // Timing first — max-h scroll used to hide Total/TTS/FX under cost lines.
  const timingLines = generationTimingsFlyoverLines(m.generationTimings, {
    wallMs: m.generationElapsedMs,
  });
  if (timingLines.length > 0) {
    lines.push(...timingLines);
  } else {
    const elapsed = formatGenerationElapsed(m.generationElapsedMs);
    if (elapsed) lines.push(`Timing:`, `  Total ${elapsed}`, "");
  }
  if (m.devToggles != null) {
    lines.push("Dev toggles:");
    if (m.devToggles.length === 0) {
      lines.push("  (none)");
    } else {
      for (const label of m.devToggles) lines.push(`  ${label}`);
    }
    lines.push("");
  }
  lines.push(
    `Length: ${formatDuration(
      meditationSessionDurationSeconds({
        voiceSeconds: m.durationSeconds,
        liveMix: m.liveMix,
        leadInSeconds: m.leadInSeconds,
        fadeOut: m.fadeOut,
        backgroundNatureKey: m.backgroundNatureKey,
        backgroundMusicKey: m.backgroundMusicKey,
        backgroundDrumsKey: m.backgroundDrumsKey,
        backgroundNoiseKey: m.backgroundNoiseKey,
      }),
    )}`,
  );
  let voiceUsd = 0;
  if (ttsProvider === "speechify") {
    const bytes = est?.bytes;
    lines.push(
      "Speechify · simba-3.2",
      bytes != null
        ? `${bytes.toLocaleString()} UTF-8 bytes (cost not estimated)`
        : "cost not estimated (no script bytes)",
    );
  } else if (ttsProvider === "orpheus") {
    lines.push("Orpheus · cost not estimated");
  } else if (est) {
    voiceUsd = fishCostUsdFromBillableBytes(est.bytes, model);
    const approx = est.approximate ? " ≈" : "";
    lines.push(
      `Fish Audio · ${fishTtsModelLabel(model)}${approx}`,
      `${formatFishCostUsd(voiceUsd)} · ${est.bytes.toLocaleString()} UTF-8 bytes`,
      `$${perMillion} / million UTF-8 bytes`,
    );
  } else {
    lines.push(
      `Fish Audio · ${fishTtsModelLabel(model)}: cost unknown (no script bytes)`,
    );
  }
  const claude = claudeCostFlyover(m);
  lines.push("", ...claude.lines);
  if (ttsProvider === "speechify" || ttsProvider === "orpheus") {
    if (claude.totalUsd > 0) {
      lines.push(
        "",
        `Claude ≈ ${formatUsd(claude.totalUsd)} (voice cost not estimated)`,
      );
    }
  } else if (voiceUsd > 0 || claude.totalUsd > 0) {
    lines.push(
      "",
      `Total ≈ ${formatUsd(voiceUsd + claude.totalUsd)} (voice + Claude)`,
    );
  }
  return lines.join("\n");
}

function FishCostDevTooltip({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  async function copyAll() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  return (
    // Outer box includes pt-2 as a hover bridge into the card so the mouse can
    // reach Copy without dropping group-hover (mt-2 alone left a dead gap).
    <div
      role="tooltip"
      className="pointer-events-none absolute top-full right-0 z-40 hidden max-w-[21rem] pt-2 group-hover:pointer-events-auto group-hover:block group-focus-within:pointer-events-auto group-focus-within:block"
    >
      <div className="rounded-lg border border-border bg-background px-2.5 py-1.5 text-left text-[11px] font-medium leading-snug text-foreground shadow-md">
        <div className="flex items-start justify-between gap-2">
          <p className="min-w-0 max-h-[28rem] flex-1 overflow-y-auto whitespace-pre-line">{text}</p>
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              void copyAll();
            }}
            className="shrink-0 cursor-pointer rounded border border-border bg-surface px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted transition-colors hover:border-accent/50 hover:text-foreground"
            aria-label="Copy flyover text"
            title="Copy all"
          >
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      </div>
    </div>
  );
}

const MS_DAY = 86_400_000;

function startOfLocalDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

function libraryListDateMarker(
  iso: string | null,
  now = new Date(),
): { id: string; label: string } {
  if (!iso) return { id: "unknown", label: "Unknown date" };
  const dt = new Date(iso);
  if (!Number.isFinite(dt.getTime())) return { id: "unknown", label: "Unknown date" };

  const today = startOfLocalDay(now);
  const day = startOfLocalDay(dt);
  const daysAgo = Math.round((today - day) / MS_DAY);

  if (daysAgo === 0) return { id: "today", label: "Today" };
  if (daysAgo === 1) return { id: "yesterday", label: "Yesterday" };

  const sameYear = dt.getFullYear() === now.getFullYear();
  const sameMonth = sameYear && dt.getMonth() === now.getMonth();
  const prevMonth =
    now.getMonth() === 0
      ? dt.getFullYear() === now.getFullYear() - 1 && dt.getMonth() === 11
      : dt.getFullYear() === now.getFullYear() &&
        dt.getMonth() === now.getMonth() - 1;

  if (daysAgo >= 2 && daysAgo < 7) {
    return {
      id: `day-${day}`,
      label: dt.toLocaleDateString(undefined, {
        weekday: "long",
        day: "numeric",
        month: "long",
      }),
    };
  }

  if (sameMonth) {
    return {
      id: `day-${day}`,
      label: dt.toLocaleDateString(undefined, {
        day: "numeric",
        month: "long",
      }),
    };
  }

  if (prevMonth) return { id: "last-month", label: "Last month" };

  const monthKey = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
  return {
    id: `month-${monthKey}`,
    label: dt.toLocaleDateString(undefined, {
      month: "long",
      year: "numeric",
    }),
  };
}

function IconList({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden
    >
      <path d="M8 6h13M8 12h13M8 18h13" />
      <path d="M4 6h.01M4 12h.01M4 18h.01" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

function IconGrid({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden
    >
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <rect x="14" y="14" width="7" height="7" rx="1" />
    </svg>
  );
}

function mixValuesFromItem(
  m: LibraryMeditationItem,
  source: "current" | "created" | "publisher",
): LibraryMixValues {
  const key = (preferred: string | null | undefined, fallback: string | null | undefined) =>
    backgroundAudioStreamingKey((preferred ?? fallback ?? "").trim());
  const gain = (
    preferred: number | null | undefined,
    fallback: number | null | undefined,
    def: number,
  ) =>
    typeof preferred === "number" && Number.isFinite(preferred)
      ? preferred
      : typeof fallback === "number" && Number.isFinite(fallback)
        ? fallback
        : def;
  if (source === "created") {
    return {
      natureKey: key(m.createdBackgroundNatureKey, m.backgroundNatureKey),
      musicKey: key(m.createdBackgroundMusicKey, m.backgroundMusicKey),
      drumsKey: key(m.createdBackgroundDrumsKey, m.backgroundDrumsKey),
      noiseKey: key(m.createdBackgroundNoiseKey, m.backgroundNoiseKey),
      natureGain: gain(m.createdBackgroundNatureGain, m.backgroundNatureGain, 25),
      musicGain: gain(m.createdBackgroundMusicGain, m.backgroundMusicGain, 50),
      drumsGain: gain(m.createdBackgroundDrumsGain, m.backgroundDrumsGain, 40),
      noiseGain: gain(m.createdBackgroundNoiseGain, m.backgroundNoiseGain, 10),
      voiceFxDial: gain(m.createdVoiceFxDial, m.voiceFxDial, 100),
    };
  }
  if (source === "publisher") {
    return {
      natureKey: key(m.publisherBackgroundNatureKey, m.backgroundNatureKey),
      musicKey: key(m.publisherBackgroundMusicKey, m.backgroundMusicKey),
      drumsKey: key(m.publisherBackgroundDrumsKey, m.backgroundDrumsKey),
      noiseKey: key(m.publisherBackgroundNoiseKey, m.backgroundNoiseKey),
      natureGain: gain(
        m.publisherBackgroundNatureGain,
        m.backgroundNatureGain,
        25,
      ),
      musicGain: gain(m.publisherBackgroundMusicGain, m.backgroundMusicGain, 50),
      drumsGain: gain(m.publisherBackgroundDrumsGain, m.backgroundDrumsGain, 40),
      noiseGain: gain(m.publisherBackgroundNoiseGain, m.backgroundNoiseGain, 10),
      voiceFxDial: gain(m.voiceFxDial, null, 100),
    };
  }
  return {
    natureKey: key(m.backgroundNatureKey, ""),
    musicKey: key(m.backgroundMusicKey, ""),
    drumsKey: key(m.backgroundDrumsKey, ""),
    noiseKey: key(m.backgroundNoiseKey, ""),
    natureGain: gain(m.backgroundNatureGain, null, 25),
    musicGain: gain(m.backgroundMusicGain, null, 50),
    drumsGain: gain(m.backgroundDrumsGain, null, 40),
    noiseGain: gain(m.backgroundNoiseGain, null, 10),
    voiceFxDial: gain(m.voiceFxDial, null, 100),
  };
}

type ViewMode = "list" | "grid";
type SortBy = "newest" | "oldest" | "title";
type LibraryMainTab = "meditations" | "programs" | "community";
type LibraryPathTab = "creations" | "programs" | "community";

const LIBRARY_MAIN_TABS: {
  id: LibraryMainTab;
  path: LibraryPathTab;
  label: string;
  shortLabel: string;
}[] = [
  { id: "meditations", path: "creations", label: "My Creations", shortLabel: "Mine" },
  { id: "community", path: "community", label: "Community", shortLabel: "Community" },
  { id: "programs", path: "programs", label: "Programs", shortLabel: "Programs" },
];

function libraryTabFromPath(tab: string | null | undefined): LibraryMainTab {
  if (tab === "programs") return "programs";
  if (tab === "community") return "community";
  return "meditations";
}

function libraryPathForTab(tab: LibraryMainTab): LibraryPathTab {
  return LIBRARY_MAIN_TABS.find((t) => t.id === tab)?.path ?? "creations";
}

/** URL-safe slug from a program title (e.g. "Chakra Cleanse" → "chakra-cleanse"). */
function slugifyProgramTitle(title: string): string {
  const slug = title
    .trim()
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return slug || "program";
}

function programUrlSlug(
  program: { id: string; title: string },
  all: { id: string; title: string }[],
): string {
  const base = slugifyProgramTitle(program.title);
  const collisions = all.filter((p) => slugifyProgramTitle(p.title) === base);
  if (collisions.length <= 1) return base;
  return `${base}-${program.id.replace(/[^a-zA-Z0-9]/g, "").slice(0, 8)}`;
}

function findLibraryProgramByPathKey(
  programs: LibraryProgram[],
  key: string,
): LibraryProgram | null {
  const k = key.trim().toLowerCase();
  if (!k) return null;
  const byId = programs.find((p) => p.id.toLowerCase() === k);
  if (byId) return byId;
  const bySlug = programs.find((p) => programUrlSlug(p, programs) === k);
  if (bySlug) return bySlug;
  return (
    programs.find((p) => slugifyProgramTitle(p.title) === k) ?? null
  );
}

function libraryPathSegments(pathname: string | null | undefined): {
  tab: string | null;
  programSlug: string | null;
} {
  const parts = (pathname ?? "").split("/").filter(Boolean);
  const i = parts.indexOf("library");
  if (i < 0) return { tab: null, programSlug: null };
  const tab = parts[i + 1] ?? null;
  const programSlug =
    tab === "programs" && parts[i + 2] ? parts[i + 2]! : null;
  return { tab, programSlug };
}

type LibraryMixValues = MixEditorValues;

type LocalMixOverlay = {
  liveMix: true;
  backgroundNatureKey: string | null;
  backgroundMusicKey: string | null;
  backgroundDrumsKey: string | null;
  backgroundNoiseKey: string | null;
  backgroundNatureGain: number;
  backgroundMusicGain: number;
  backgroundDrumsGain: number;
  backgroundNoiseGain: number;
  voiceFxDial: number;
};

function localMixOverlayFromValues(mix: LibraryMixValues): LocalMixOverlay {
  const natureKey = backgroundAudioStreamingKey(mix.natureKey.trim());
  const musicKey = backgroundAudioStreamingKey(mix.musicKey.trim());
  const drumsKey = backgroundAudioStreamingKey(mix.drumsKey.trim());
  const noiseKey = backgroundAudioStreamingKey(mix.noiseKey.trim());
  return {
    liveMix: true,
    backgroundNatureKey: natureKey || null,
    backgroundMusicKey: musicKey || null,
    backgroundDrumsKey: drumsKey || null,
    backgroundNoiseKey: noiseKey || null,
    backgroundNatureGain: mix.natureGain,
    backgroundMusicGain: mix.musicGain,
    backgroundDrumsGain: mix.drumsGain,
    backgroundNoiseGain: mix.noiseGain,
    voiceFxDial: mix.voiceFxDial,
  };
}

function applyLocalMixOverlay(
  list: LibraryMeditationItem[],
  overlays: Map<string, LocalMixOverlay>,
): LibraryMeditationItem[] {
  if (overlays.size === 0) return list;
  return list.map((item) => {
    const overlay =
      (item.sk ? overlays.get(item.sk) : undefined) ?? overlays.get(item.s3Key);
    return overlay ? { ...item, ...overlay } : item;
  });
}


function isCataloguedLibraryItem(m: LibraryMeditationItem): boolean {
  return m.catalogued === true && m.isDraft !== true;
}

function findCataloguedLibraryItem(
  list: LibraryMeditationItem[],
  audioKey: string,
): LibraryMeditationItem | undefined {
  const key = audioKey.trim();
  if (!key) return undefined;
  return list.find((x) => x.s3Key === key && isCataloguedLibraryItem(x));
}

function programDayLibraryTitle(day: {
  title: string;
  dayNumber: number;
}): string {
  return (
    day.title
      .replace(/^(?:Day|Lesson|Class)\s+\d+\s*[·:.-]?\s*/i, "")
      .trim() ||
    day.title.trim() ||
    `Lesson ${day.dayNumber}`
  );
}

/** Exactly 3 rows of text-sm / leading-5 (same as meditation list cards). */
const PROGRAM_DESC_BLOCK_MIN_PX = 60;
/** text-xl / sm:text-2xl display title — one line. */
const PROGRAM_TITLE_LINE_PX = 32;
/** pt-3 + Explore button row. */
const PROGRAM_FOOTER_PX = 48;
/**
 * Program shelf cover edge: title + 3 desc rows + footer.
 * Kept square; width matches reserved content height.
 */
const PROGRAM_COVER_EDGE_PX =
  PROGRAM_TITLE_LINE_PX + 6 + PROGRAM_DESC_BLOCK_MIN_PX + PROGRAM_FOOTER_PX;

/** Stable offline catalog id — own/community use `sk`; program days use `id`. */
function meditationOfflineId(
  m: Pick<LibraryMeditationItem, "sk" | "id">,
): string | null {
  const sk = m.sk?.trim();
  if (sk) return sk;
  const id = m.id?.trim();
  return id || null;
}

/** Map a program class onto the shared library card shape so we reuse renderItem. */
function libraryItemFromProgramDay(
  day: LibraryProgramDay,
  program: LibraryProgram,
): LibraryMeditationItem {
  const musicKey = day.backgroundMusicKey.trim();
  const firstDay = program.days.reduce<LibraryProgramDay | null>((best, d) => {
    if (!best || d.dayNumber < best.dayNumber) return d;
    return best;
  }, null);
  const inheritsProgramCover =
    Boolean(firstDay) &&
    firstDay!.id === day.id &&
    day.title.trim().toLowerCase() === "introduction";
  const coverImageUrl = inheritsProgramCover
    ? program.coverImageUrl ?? day.coverImageUrl
    : day.coverImageUrl;
  return {
    id: `program-day:${program.id}:${day.id}`,
    sk: null,
    s3Key: day.audioKey,
    audioUrl: day.audioUrl,
    title: programDayLibraryTitle(day),
    meditationType: program.title,
    meditationStyle: null,
    speakerModelId: null,
    speakerName: null,
    speakerPortraitUrl: null,
    description: day.description.trim() || null,
    createdAt: null,
    durationSeconds:
      day.durationSeconds != null &&
      Number.isFinite(day.durationSeconds) &&
      day.durationSeconds > 0
        ? day.durationSeconds
        : null,
    scriptText: null,
    scriptTruncated: false,
    rating: null,
    favourite: false,
    archived: false,
    catalogued: true,
    mp3Bytes: null,
    isDraft: false,
    liveMix: Boolean(musicKey),
    backgroundMusicKey: musicKey || null,
    backgroundMusicGain: musicKey ? SOUNDSCAPE_MIX_GAIN : null,
    backgroundNatureKey: "",
    backgroundDrumsKey: "",
    backgroundNoiseKey: "",
    backgroundNatureGain: 0,
    backgroundDrumsGain: 0,
    backgroundNoiseGain: 0,
    coverImageUrl,
    coverImageKey: null,
  };
}

function librarySearchTokens(q: string): string[] {
  return q
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.trim())
    .filter(Boolean);
}

function libraryRowSearchHaystack(m: LibraryMeditationRow): string {
  if (isPendingRow(m)) {
    return [m.title, m.description, m.meditationStyle]
      .filter((x): x is string => Boolean(x && x.trim()))
      .join(" ")
      .toLowerCase();
  }
  return [
    m.title,
    m.description,
    m.meditationType,
    m.meditationStyle,
    libraryMeditationCategoryLabel(m),
  ]
    .filter((x): x is string => Boolean(x && x.trim() && x !== "—"))
    .join(" ")
    .toLowerCase();
}

function libraryRowMatchesSearch(m: LibraryMeditationRow, tokens: string[]): boolean {
  if (tokens.length === 0) return true;
  const hay = libraryRowSearchHaystack(m);
  return tokens.every((t) => hay.includes(t));
}

/** Survive soft navigations that remount LibraryView (cache only; layout is primary). */
let programsMemoryCache: LibraryProgram[] | null = null;

export default function LibraryView({
  initialItems = null,
}: {
  initialItems?: LibraryMeditationItem[] | null;
}) {
  const alwaysShowRowChrome = useMobileOrTouchChrome();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [searchParams] = useSearchParams();
  const pathSegs = libraryPathSegments(pathname);
  /** `/meditate/library/:id` — any single segment that is not a tab. */
  const detailId = libraryDetailIdFromPathname(pathname);
  const fromParam = searchParams.get("from");
  const detailFrom: LibraryDetailFrom = isLibraryDetailFrom(fromParam)
    ? fromParam
    : "creations";
  const detailProgramSlug = searchParams.get("program");
  const listScrollRef = useRef<number | null>(null);
  const programDurationProbeTriedRef = useRef(new Set<string>());
  const {
    nowPlaying,
    playingS3Key,
    bedVolumeApiRef,
    playItem,
    toggleCurrent,
    dismiss,
    patchNowPlaying,
    setPlaybackTimeListener,
  } = useLibraryPlayer();
  const [items, setItems] = useState<LibraryMeditationItem[]>(
    Array.isArray(initialItems) ? initialItems : [],
  );
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const [communityRemote, setCommunityRemote] = useState<
    LibraryMeditationItem[]
  >([]);
  // IMPORTANT: keep initial render consistent between SSR and client hydration.
  // Pending generations are stored in localStorage (client-only), so we load them after mount.
  const [pending, setPending] = useState<PendingLibraryGeneration[]>([]);
  const [journalTick, setJournalTick] = useState(0);
  const [loading, setLoading] = useState(!Array.isArray(initialItems));
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(
    () => subscribeJournalStore(() => setJournalTick((n) => n + 1)),
    [],
  );
  const [expandedSk, setExpandedSk] = useState<string | null>(null);
  /** Mobile-only: which library cards show full details (multiple allowed). */
  const [mobileCardOpen, setMobileCardOpen] = useState<Record<string, boolean>>(
    {},
  );
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const mobileSearchRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!mobileFilterOpen) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setMobileFilterOpen(false);
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [mobileFilterOpen]);
  const [ratingBusy, setRatingBusy] = useState<string | null>(null);
  const [favouritesOnly, setFavouritesOnly] = useState(false);
  const offline = useOfflineDownloads();
  const [downloadedOnly, setDownloadedOnly] = useState(
    () => offline.enabled && typeof navigator !== "undefined" && !navigator.onLine,
  );
  const [offlineBusyId, setOfflineBusyId] = useState<string | null>(null);
  const [offlineConfirm, setOfflineConfirm] = useState<{
    item: LibraryMeditationItem;
    mode: "download" | "update";
  } | null>(null);
  const [favouriteBusySk, setFavouriteBusySk] = useState<string | null>(null);
  const [archiveBusySk, setArchiveBusySk] = useState<string | null>(null);
  const [archiveConfirm, setArchiveConfirm] = useState<{
    sk: string;
    title: string;
  } | null>(null);
  const [mixEditor, setMixEditor] = useState<LibraryMeditationItem | null>(null);
  const mixEditorRef = useRef<LibraryMeditationItem | null>(null);
  mixEditorRef.current = mixEditor;
  const localMixByKeyRef = useRef(new Map<string, LocalMixOverlay>());
  const [mixError, setMixError] = useState<string | null>(null);
  const [mixAnchorEl, setMixAnchorEl] = useState<HTMLElement | null>(null);
  const mixCloseRef = useRef<(() => void) | null>(null);
  const [mixNature, setMixNature] = useState<BackgroundAudioItem[]>([]);
  const [mixMusic, setMixMusic] = useState<BackgroundAudioItem[]>([]);
  const [mixDrums, setMixDrums] = useState<BackgroundAudioItem[]>([]);
  const [mixNoise, setMixNoise] = useState<BackgroundAudioItem[]>([]);
  const [mixCompositions, setMixCompositions] = useState<BackgroundAudioItem[]>(
    [],
  );
  const [mixFactoryMixes, setMixFactoryMixes] = useState<MixerFactoryPreset[]>(
    [],
  );
  const [mixFactoryLoading, setMixFactoryLoading] = useState(true);
  const [sortBy, setSortBy] = useState<SortBy>("newest");
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>(() =>
    searchParams.get("source") === "heal" ? "heal" : "all",
  );
  const healItemQuery = searchParams.get("healItem")?.trim() || "";
  const [viewMode, setViewMode] = useState<ViewMode>("list");
  const [isMobileLayout, setIsMobileLayout] = useState(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(max-width: 767px)").matches
      : false,
  );
  const [programDescExpanded, setProgramDescExpanded] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const sync = () => setIsMobileLayout(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  const [libraryTab, setLibraryTab] = useState<LibraryMainTab>(() =>
    libraryTabFromPath(detailId ? detailFrom : pathSegs.tab),
  );
  const [programs, setPrograms] = useState<LibraryProgram[]>(
    () => programsMemoryCache ?? [],
  );
  const [programsLoading, setProgramsLoading] = useState(
    () =>
      libraryTabFromPath(detailId ? detailFrom : pathSegs.tab) ===
        "programs" && programsMemoryCache === null,
  );
  const [programsReady, setProgramsReady] = useState(
    () => programsMemoryCache !== null,
  );
  const [programsError, setProgramsError] = useState<string | null>(null);
  const [exploringProgramId, setExploringProgramId] = useState<string | null>(
    () => {
      const slug = pathSegs.programSlug;
      if (!slug || !programsMemoryCache?.length) return null;
      return findLibraryProgramByPathKey(programsMemoryCache, slug)?.id ?? null;
    },
  );
  const [programPathKey, setProgramPathKey] = useState<string | null>(
    () => pathSegs.programSlug,
  );
  const PAGE_SIZE = 24;

  useEffect(() => {
    setProgramDescExpanded(false);
  }, [exploringProgramId]);

  function goToLibraryTab(
    tab: LibraryMainTab,
    opts?: { replace?: boolean; keepQuery?: boolean },
  ) {
    const path = `/meditate/library/${libraryPathForTab(tab)}`;
    const qs = opts?.keepQuery ? searchParams.toString() : "";
    const href = qs ? `${path}?${qs}` : path;
    setLibraryTab(tab);
    setExploringProgramId(null);
    setProgramPathKey(null);
    if (opts?.replace) navigate(href, { replace: true });
    else navigate(href);
  }

  function openProgram(program: LibraryProgram) {
    const slug = programUrlSlug(program, programs);
    setExploringProgramId(program.id);
    setProgramPathKey(slug);
    navigate(`/meditate/library/programs/${encodeURIComponent(slug)}`);
  }

  function closeProgram() {
    setExploringProgramId(null);
    setProgramPathKey(null);
    navigate("/meditate/library/programs");
  }

  useEffect(() => {
    const { tab, programSlug } = libraryPathSegments(pathname);
    if (libraryDetailIdFromPathname(pathname)) {
      // Detail keeps the shell + the tab the user came from.
      const next = libraryTabFromPath(detailFrom);
      setLibraryTab((cur) => (cur === next ? cur : next));
      setProgramPathKey(null);
      setExploringProgramId(null);
      return;
    }
    if (tab === "creations" || tab === "programs" || tab === "community") {
      const next = libraryTabFromPath(tab);
      setLibraryTab((cur) => (cur === next ? cur : next));
    }
    if (tab === "programs") {
      setProgramPathKey((cur) => (cur === programSlug ? cur : programSlug));
      if (!programSlug) setExploringProgramId(null);
    } else {
      setProgramPathKey(null);
      setExploringProgramId(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, detailFrom]);
  const [page, setPage] = useState(1);
  const [playingTimeSeconds, setPlayingTimeSeconds] = useState(0);
  const [pendingAutoplay, setPendingAutoplay] = useState<{
    jobId: string;
    audioKey: string;
  } | null>(null);
  const [showFishCostTooltip, setShowFishCostTooltip] = useState(false);
  const [devRefreshBusySk, setDevRefreshBusySk] = useState<string | null>(null);
  const [speechifyEmotionBySk, setSpeechifyEmotionBySk] = useState<
    Record<string, SpeechifyEmotionPlayback>
  >({});
  const [devRefreshBusyAction, setDevRefreshBusyAction] = useState<
    "cover" | "metadata" | null
  >(null);
  const devUi = useDevUiSettings();
  const showLibraryDevActions = shouldRenderDevUi(devUi.libraryDevFlyout);

  const itemElsRef = useRef<Map<string, HTMLLIElement>>(new Map());
  const focusHandledRef = useRef(false);
  const shareIdHandledRef = useRef(false);
  const [shareCopiedId, setShareCopiedId] = useState<string | null>(null);
  const [listenShareItem, setListenShareItem] =
    useState<LibraryMeditationItem | null>(null);
  /** Admin Listen curator — library sks currently set as /listen examples. */
  const [listenExampleSks, setListenExampleSks] = useState<Set<string>>(
    () => new Set(),
  );
  const [listenExampleBusySk, setListenExampleBusySk] = useState<string | null>(
    null,
  );
  const isAdminUser = currentUserIsAdmin();

  useEffect(() => {
    if (!isAdminUser) return;
    let cancelled = false;
    void fetchAdminListen()
      .then((st) => {
        if (cancelled) return;
        setListenExampleSks(
          new Set(
            st.previews.filter((p) => !p.missing).map((p) => p.ownerSk),
          ),
        );
      })
      .catch(() => {
        /* admin listen unavailable — menu stays off until load works */
      });
    return () => {
      cancelled = true;
    };
  }, [isAdminUser]);

  useEffect(() => {
    setPlaybackTimeListener((_s3Key, timeSeconds) => {
      setPlayingTimeSeconds(timeSeconds);
    });
    return () => setPlaybackTimeListener(null);
  }, [setPlaybackTimeListener]);

  useEffect(() => {
    if (!playingS3Key) setPlayingTimeSeconds(0);
  }, [playingS3Key]);

  useEffect(() => {
    setShowFishCostTooltip(shouldRenderDevUi(devUi.libraryDevFlyout));
  }, [devUi.libraryDevFlyout]);

  useEffect(() => {
    if (!offline.enabled) return;
    if (!offline.online && !downloadedOnly) setDownloadedOnly(true);
  }, [offline.enabled, offline.online, downloadedOnly]);

  const mixBedCatalog: MeditationBedCatalog = useMemo(
    () => ({
      nature: mixNature,
      music: mixMusic,
      drums: mixDrums,
      noise: mixNoise,
      compositions: mixCompositions,
    }),
    [mixNature, mixMusic, mixDrums, mixNoise, mixCompositions],
  );

  useEffect(() => {
    if (!offline.enabled) return;
    const mediaBase = getMedimadeMediaBaseUrl()?.trim() || "";
    if (!mediaBase) return;
    const allItems = [
      ...items,
      ...communityRemote,
      ...programs.flatMap((p) => p.days.map((d) => libraryItemFromProgramDay(d, p))),
    ];
    for (const item of allItems) {
      const id = meditationOfflineId(item);
      if (!id || !offline.meditation(id)) continue;
      const fp = meditationOfflineFingerprint(item, mediaBase, mixBedCatalog);
      markMeditationStaleIfMixChanged(id, fp);
    }
  }, [
    offline.enabled,
    offline.catalog.meditations,
    items,
    communityRemote,
    programs,
    mixBedCatalog,
  ]);

  useEffect(() => {
    let cancelled = false;
    void listBackgroundAudio()
      .then((data) => {
        if (cancelled) return;
        setMixNature(data.nature ?? []);
        setMixMusic(data.music ?? []);
        setMixDrums(data.drums ?? []);
        setMixNoise(data.noise ?? []);
        setMixCompositions(data.compositions ?? []);
        setMixFactoryMixes(data.factoryMixes ?? []);
        setMixFactoryLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setMixNature([]);
        setMixMusic([]);
        setMixDrums([]);
        setMixNoise([]);
        setMixCompositions([]);
        setMixFactoryMixes([]);
        setMixFactoryLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (libraryTab !== "programs") return;
    let cancelled = false;
    const hadCache = programsMemoryCache !== null;
    if (!hadCache) setProgramsLoading(true);
    setProgramsError(null);
    void listLibraryPrograms()
      .then((list) => {
        if (cancelled) return;
        programsMemoryCache = list;
        setPrograms(list);
        setProgramsReady(true);
      })
      .catch((e) => {
        if (cancelled) return;
        if (!hadCache) {
          setPrograms([]);
          setProgramsReady(true);
        }
        setProgramsError(
          e instanceof Error ? e.message : "Could not load programs",
        );
      })
      .finally(() => {
        if (!cancelled) setProgramsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [libraryTab]);

  /** Older program days lack stored duration — probe the MP3 once for the card label. */
  useEffect(() => {
    if (libraryTab !== "programs" || programs.length === 0) return;
    let cancelled = false;
    const missing: { programId: string; dayId: string; url: string }[] = [];
    for (const p of programs) {
      for (const d of p.days) {
        const id = `${p.id}:${d.id}`;
        if (programDurationProbeTriedRef.current.has(id)) continue;
        if (
          d.durationSeconds != null &&
          Number.isFinite(d.durationSeconds) &&
          d.durationSeconds > 0
        ) {
          programDurationProbeTriedRef.current.add(id);
          continue;
        }
        const url = d.audioUrl?.trim();
        if (!url) {
          programDurationProbeTriedRef.current.add(id);
          continue;
        }
        missing.push({ programId: p.id, dayId: d.id, url });
      }
    }
    if (missing.length === 0) return;

    for (const m of missing) {
      programDurationProbeTriedRef.current.add(`${m.programId}:${m.dayId}`);
    }

    void (async () => {
      const measured = new Map<string, number>();
      await Promise.all(
        missing.map(
          ({ programId, dayId, url }) =>
            new Promise<void>((resolve) => {
              const a = new Audio();
              a.preload = "metadata";
              const finish = (sec: number | null) => {
                a.removeAttribute("src");
                try {
                  a.load();
                } catch {
                  // ignore
                }
                if (sec != null && sec > 0) {
                  measured.set(`${programId}:${dayId}`, sec);
                }
                resolve();
              };
              a.onloadedmetadata = () => {
                const d = a.duration;
                finish(
                  typeof d === "number" && Number.isFinite(d) && d > 0
                    ? d
                    : null,
                );
              };
              a.onerror = () => finish(null);
              a.src = url;
            }),
        ),
      );
      if (cancelled || measured.size === 0) return;
      setPrograms((prev) => {
        const next = prev.map((p) => ({
          ...p,
          days: p.days.map((d) => {
            const sec = measured.get(`${p.id}:${d.id}`);
            return sec != null ? { ...d, durationSeconds: sec } : d;
          }),
        }));
        programsMemoryCache = next;
        return next;
      });
    })();

    return () => {
      cancelled = true;
    };
  }, [libraryTab, programs]);

  useEffect(() => {
    if (!programPathKey) {
      setExploringProgramId(null);
      return;
    }
    if (programs.length === 0) return;
    const found = findLibraryProgramByPathKey(programs, programPathKey);
    setExploringProgramId(found?.id ?? null);
  }, [programPathKey, programs]);

  const sortedItems = useMemo(() => {
    const next = [...items];
    if (sortBy === "title") {
      next.sort((a, b) => (a.title ?? "").localeCompare(b.title ?? ""));
    } else if (sortBy === "oldest") {
      next.sort(
        (a, b) => (a.createdAt ?? "").localeCompare(b.createdAt ?? ""),
      );
    } else {
      // "newest"
      next.sort(
        (a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""),
      );
    }
    return next;
  }, [items, sortBy]);

  const pendingRows = useMemo(() => {
    const next = [...pending];
    next.sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
    return next.map(pendingGenerationToRow);
  }, [pending]);

  const communityItems = useMemo(() => {
    const byKey = new Map<string, LibraryMeditationItem>();
    for (const x of communityRemote) {
      if (x.s3Key) byKey.set(x.s3Key, x);
    }
    for (const x of communityLibraryAsItems()) {
      if (x.s3Key && !byKey.has(x.s3Key)) byKey.set(x.s3Key, x);
    }
    return [...byKey.values()];
  }, [communityRemote]);

  const sortedCommunityItems = useMemo(() => {
    const next = [...communityItems];
    if (sortBy === "title") {
      next.sort((a, b) => (a.title ?? "").localeCompare(b.title ?? ""));
    } else if (sortBy === "oldest") {
      next.sort((a, b) => (a.createdAt ?? "").localeCompare(b.createdAt ?? ""));
    } else {
      next.sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
    }
    return next;
  }, [communityItems, sortBy]);

  const libraryRows: LibraryMeditationRow[] = useMemo(() => {
    if (libraryTab === "community") return sortedCommunityItems;
    if (libraryTab === "programs") return [];
    return [...pendingRows, ...sortedItems];
  }, [libraryTab, pendingRows, sortedItems, sortedCommunityItems]);

  const {
    ids: algoliaMeditationIds,
    orderedIds: algoliaMeditationOrderedIds,
  } = useUserContentSearchIds(searchQuery, "meditation", {
    enabled: libraryTab === "meditations",
  });

  const storyPlacement = useMemo(
    () => resolveNarratedStoryPlacement(sortedItems),
    [sortedItems],
  );
  const storyFirstName = useMemo(
    () =>
      firstNameFromAccount(
        getMedimadeSessionDisplayName(),
        getMedimadeSessionEmail(),
      ) || "Your",
    [],
  );
  const showLibraryStoryPin =
    libraryTab === "meditations" &&
    Boolean(storyPlacement) &&
    (!searchQuery.trim() ||
      (storyPlacement != null &&
        storyMatchesSearch(storyPlacement, searchQuery, storyFirstName)));

  const visibleItems: LibraryMeditationRow[] = useMemo(() => {
    const tokens = librarySearchTokens(searchQuery);
    const matchesDownloaded = (x: LibraryMeditationItem) => {
      if (!downloadedOnly || !offline.enabled) return true;
      const id = meditationOfflineId(x);
      return Boolean(id && offline.meditation(id));
    };
    if (libraryTab === "programs") return [];
    if (libraryTab === "community") {
      const afterFav = favouritesOnly
        ? sortedCommunityItems.filter((x) => x.favourite)
        : sortedCommunityItems;
      const afterDl = afterFav.filter(matchesDownloaded);
      const list =
        categoryFilter === "all"
          ? afterDl
          : afterDl.filter((x) =>
              itemMatchesLibraryCategory(x, categoryFilter),
            );
      return list.filter((x) => libraryRowMatchesSearch(x, tokens));
    }
    const pinnedAudioId = storyPlacement?.libraryItem.s3Key ?? null;
    const base = sortedItems.filter(
      (x) =>
        x.catalogued &&
        x.archived !== true &&
        x.isDraft !== true &&
        !(pinnedAudioId && x.s3Key === pinnedAudioId),
    );
    const afterFav = favouritesOnly ? base.filter((x) => x.favourite) : base;
    const afterDl = afterFav.filter(matchesDownloaded);
    const healJobIds =
      categoryFilter === "heal" || healItemQuery
        ? new Set(
            loadHealMeditationLinks()
              .filter((row) => !healItemQuery || row.healItemId === healItemQuery)
              .filter((row) => row.healItemId)
              .map((row) => row.jobId),
          )
        : null;
    const matchesHeal = (jobId: string | null | undefined) =>
      !healJobIds || Boolean(jobId && healJobIds.has(jobId));
    const afterCat =
      healJobIds
        ? afterDl.filter((x) => matchesHeal(x.jobId))
        : categoryFilter === "all"
          ? afterDl
          : afterDl.filter(
              (x) => libraryMeditationCategoryLabel(x) === categoryFilter,
            );
    const catalogued = afterCat.filter((x) => {
      if (!tokens.length) return true;
      if (algoliaMeditationIds) {
        return Boolean(x.sk && algoliaMeditationIds.has(x.sk));
      }
      return libraryRowMatchesSearch(x, tokens);
    });
    const pendingMatched = downloadedOnly
      ? []
      : pendingRows.filter((x) => {
          if (healJobIds && !matchesHeal(x.jobId)) return false;
          if (!libraryRowMatchesSearch(x, tokens)) return false;
          const src = pending.find((p) => p.jobId === x.jobId);
          return !src || !pendingHasCataloguedItem(catalogued, src);
        });
    const merged = [...pendingMatched, ...catalogued];
    return sortByAlgoliaOrder(
      merged,
      algoliaMeditationOrderedIds,
      (x) => (isPendingRow(x) ? x.pendingKey : x.sk || x.s3Key),
    );
  }, [
    sortedItems,
    sortedCommunityItems,
    favouritesOnly,
    downloadedOnly,
    offline.enabled,
    offline.catalog.meditations,
    categoryFilter,
    libraryTab,
    pendingRows,
    pending,
    searchQuery,
    algoliaMeditationIds,
    algoliaMeditationOrderedIds,
    storyPlacement,
    healItemQuery,
  ]);

  useEffect(() => {
    // When the user changes filters/sort/tabs, reset pagination so they don't land mid-list.
    setPage(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sortBy, favouritesOnly, downloadedOnly, categoryFilter, libraryTab, searchQuery]);

  useEffect(() => {
    setCategoryFilter(searchParams.get("source") === "heal" ? "heal" : "all");
    setFavouritesOnly(false);
    setDownloadedOnly(
      offline.enabled && typeof navigator !== "undefined" && !navigator.onLine,
    );
    setExploringProgramId(null);
    if (libraryTab === "programs") setViewMode("list");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset filters on tab change only
  }, [libraryTab]);

  const nonPendingVisibleItems = useMemo(() => {
    return visibleItems.filter((x) => !isPendingRow(x));
  }, [visibleItems]);

  const totalPages = useMemo(() => {
    const count = Math.max(0, nonPendingVisibleItems.length);
    return Math.max(1, Math.ceil(count / PAGE_SIZE));
  }, [nonPendingVisibleItems.length]);

  useEffect(() => {
    // If results shrink (filtering, archiving) clamp the current page.
    setPage((p) => Math.min(Math.max(1, p), totalPages));
  }, [totalPages]);

  const pagedVisibleItems: LibraryMeditationRow[] = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    const end = start + PAGE_SIZE;
    if (libraryTab !== "meditations") {
      return visibleItems.slice(start, end);
    }
    const pendingTop = visibleItems.filter((x) => isPendingRow(x));
    return [...pendingTop, ...nonPendingVisibleItems.slice(start, end)];
  }, [libraryTab, visibleItems, nonPendingVisibleItems, page]);

  const pagination = useMemo(() => {
    if (totalPages <= 1) return null;
    const current = Math.min(Math.max(1, page), totalPages);
    const windowSize = 5;
    let start = Math.max(1, current - Math.floor(windowSize / 2));
    let end = Math.min(totalPages, start + windowSize - 1);
    start = Math.max(1, end - windowSize + 1);
    const pages: number[] = [];
    for (let p = start; p <= end; p++) pages.push(p);
    return { current, pages, totalPages };
  }, [page, totalPages]);

  const skipScrollOnFirstPageEffect = useRef(true);
  useEffect(() => {
    if (skipScrollOnFirstPageEffect.current) {
      skipScrollOnFirstPageEffect.current = false;
      return;
    }
    // App layout scrolls inside <main>, not the window.
    document.querySelector("main")?.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }, [page]);

  const categoryOptions = useMemo(() => {
    const base =
      libraryTab === "community"
        ? sortedCommunityItems
        : sortedItems.filter((x) => x.catalogued);
    const afterFav = favouritesOnly
      ? base.filter((x) => x.favourite)
      : base;
    const counts: Record<string, number> = {};
    for (const x of afterFav) {
      const key = libraryMeditationCategoryLabel(x);
      if (!key || key === "—") continue;
      counts[key] = (counts[key] ?? 0) + 1;
    }
    return Object.entries(counts).sort(([a], [b]) => a.localeCompare(b));
  }, [sortedItems, sortedCommunityItems, favouritesOnly, libraryTab]);

  const categoryItems = useMemo(() => {
    const allLabel = "All Categories";
    return [
      { value: "all", label: allLabel },
      ...categoryOptions.map(([cat, count]) => ({
        value: cat,
        label: cat,
      })),
      { value: "heal", label: "Heal" },
    ];
  }, [categoryOptions]);

  const selectedCategoryLabel = useMemo(() => {
    return categoryItems.find((x) => x.value === categoryFilter)?.label ?? categoryItems[0]?.label ?? "";
  }, [categoryItems, categoryFilter]);

  const longestCategoryLabel = useMemo(() => {
    return categoryItems.reduce<string>((acc, cur) => (cur.label.length > acc.length ? cur.label : acc), selectedCategoryLabel);
  }, [categoryItems, selectedCategoryLabel]);

  const categoryDropdownRef = useRef<HTMLDivElement | null>(null);
  const categoryButtonRef = useRef<HTMLButtonElement | null>(null);
  const [categoryDropdownOpen, setCategoryDropdownOpen] = useState(false);
  const [categoryButtonWidthPx, setCategoryButtonWidthPx] = useState<number | null>(null);
  const [categoryMenuWidthPx, setCategoryMenuWidthPx] = useState<number | null>(null);

  useEffect(() => {
    const btn = categoryButtonRef.current;
    if (!btn) return;

    if (!selectedCategoryLabel || !longestCategoryLabel) return;

    const styles = window.getComputedStyle(btn);
    const paddingLeft = parseFloat(styles.paddingLeft) || 0;
    const paddingRight = parseFloat(styles.paddingRight) || 0;
    const borderLeft = parseFloat(styles.borderLeftWidth) || 0;
    const borderRight = parseFloat(styles.borderRightWidth) || 0;

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const font = `${styles.fontStyle} ${styles.fontWeight} ${styles.fontSize} ${styles.fontFamily}`;
    ctx.font = font;

    const selectedW = ctx.measureText(selectedCategoryLabel).width;
    const longestW = ctx.measureText(longestCategoryLabel).width;

    const caretBuffer = 26; // space for the chevron icon + gap
    const buttonW = Math.ceil(
      selectedW + paddingLeft + paddingRight + borderLeft + borderRight + caretBuffer,
    );
    const menuW = Math.ceil(longestW + paddingLeft + paddingRight + borderLeft + borderRight);

    setCategoryButtonWidthPx(buttonW);
    setCategoryMenuWidthPx(Math.max(menuW, buttonW));
  }, [selectedCategoryLabel, longestCategoryLabel]);

  useEffect(() => {
    if (!categoryDropdownOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const root = categoryDropdownRef.current;
      if (!root) return;
      if (!root.contains(e.target as Node)) setCategoryDropdownOpen(false);
    };
    window.addEventListener("pointerdown", onPointerDown);
    return () => window.removeEventListener("pointerdown", onPointerDown);
  }, [categoryDropdownOpen]);

  const sortItems = useMemo(() => {
    return [
      { value: "newest" as SortBy, label: "Newest" },
      { value: "oldest" as SortBy, label: "Oldest" },
      { value: "title" as SortBy, label: "Title (A-Z)" },
    ];
  }, []);

  const selectedSortLabel = useMemo(() => {
    return sortItems.find((x) => x.value === sortBy)?.label ?? "";
  }, [sortItems, sortBy]);

  const longestSortLabel = useMemo(() => {
    return sortItems.reduce<string>((acc, cur) => (cur.label.length > acc.length ? cur.label : acc), selectedSortLabel);
  }, [sortItems, selectedSortLabel]);

  const sortDropdownRef = useRef<HTMLDivElement | null>(null);
  const sortButtonRef = useRef<HTMLButtonElement | null>(null);
  const [sortDropdownOpen, setSortDropdownOpen] = useState(false);
  const [sortButtonWidthPx, setSortButtonWidthPx] = useState<number | null>(null);
  const [sortMenuWidthPx, setSortMenuWidthPx] = useState<number | null>(null);

  useEffect(() => {
    const btn = sortButtonRef.current;
    if (!btn) return;
    if (!selectedSortLabel || !longestSortLabel) return;

    const styles = window.getComputedStyle(btn);
    const paddingLeft = parseFloat(styles.paddingLeft) || 0;
    const paddingRight = parseFloat(styles.paddingRight) || 0;
    const borderLeft = parseFloat(styles.borderLeftWidth) || 0;
    const borderRight = parseFloat(styles.borderRightWidth) || 0;

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const font = `${styles.fontStyle} ${styles.fontWeight} ${styles.fontSize} ${styles.fontFamily}`;
    ctx.font = font;

    const selectedW = ctx.measureText(selectedSortLabel).width;
    const longestW = ctx.measureText(longestSortLabel).width;

    const caretBuffer = 26;
    const buttonW = Math.ceil(
      selectedW + paddingLeft + paddingRight + borderLeft + borderRight + caretBuffer,
    );
    const menuW = Math.ceil(longestW + paddingLeft + paddingRight + borderLeft + borderRight);

    setSortButtonWidthPx(buttonW);
    setSortMenuWidthPx(Math.max(menuW, buttonW));
  }, [selectedSortLabel, longestSortLabel]);

  useEffect(() => {
    if (!sortDropdownOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const root = sortDropdownRef.current;
      if (!root) return;
      if (!root.contains(e.target as Node)) setSortDropdownOpen(false);
    };
    window.addEventListener("pointerdown", onPointerDown);
    return () => window.removeEventListener("pointerdown", onPointerDown);
  }, [sortDropdownOpen]);

  const asHouseLibrary = searchParams.get("as") === "consciously";

  const load = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setLoading(true);
    setError(null);
    try {
      const [list, community] = await Promise.all([
        listLibraryMeditations(asHouseLibrary ? { asHouse: true } : undefined),
        listLibraryMeditations({ community: true }),
      ]);
      const merged = applyLocalMixOverlay(list, localMixByKeyRef.current);
      const communityMerged = applyLocalMixOverlay(community, localMixByKeyRef.current);
      setItems(merged);
      setCommunityRemote(communityMerged);
      writeLoadCache(`library:${asHouseLibrary ? "house" : "own"}`, {
        own: merged,
        community: communityMerged,
      });
      setPending((prev) => {
        const stored = loadPendingGenerations();
        const storedIds = new Set(stored.map((p) => p.jobId));
        return prev.filter(
          (p) =>
            storedIds.has(p.jobId) ||
            p.status === "failed" ||
            !pendingHasCataloguedItem(merged, p),
        );
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load library");
    } finally {
      if (!opts?.silent) setLoading(false);
    }
  }, [asHouseLibrary]);

  useEffect(() => {
    const cached = readLoadCache<{
      own: LibraryMeditationItem[];
      community: LibraryMeditationItem[];
    }>(`library:${asHouseLibrary ? "house" : "own"}`);
    const haveSeed =
      Array.isArray(initialItems) ||
      Boolean(cached?.own?.length || cached?.community?.length);
    if (cached && !Array.isArray(initialItems)) {
      setItems(cached.own ?? []);
      setCommunityRemote(cached.community ?? []);
      setLoading(false);
    }
    // Cached or prefetched rows stay on screen; refresh quietly.
    void load(haveSeed ? { silent: true } : undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // While Library is open: gen complete → autoplay (no inbox). Elsewhere → notify.
  useEffect(() => {
    const unregister = registerLibraryGenerationSurface();
    const offReady = onMeditationGenerationReady((detail) => {
      // Only the tab that started the job autoplays; other tabs just refresh.
      if (detail.autoplay) {
        setPendingAutoplay({
          jobId: detail.jobId,
          audioKey: detail.audioKey,
        });
      }
      void load({ silent: true });
    });
    return () => {
      unregister();
      offReady();
    };
  }, [load]);

  useEffect(() => {
    const on = () => void load();
    window.addEventListener("medimade-session-changed", on);
    return () => window.removeEventListener("medimade-session-changed", on);
  }, [load]);

  useEffect(() => {
    const syncPendingFromStorage = () => {
      const stored = loadPendingGenerations();
      setPending((prev) => {
        const next = retainUncataloguedPending(stored, prev, itemsRef.current);
        if (next.length > stored.length) {
          void load({ silent: true });
        }
        return next;
      });
    };
    syncPendingFromStorage();
    const onStorage = (e: StorageEvent) => {
      if (e.key === PENDING_LIBRARY_GENERATIONS_LS_KEY || e.key === null) {
        syncPendingFromStorage();
      }
    };
    const onCustom = () => syncPendingFromStorage();
    const onVisible = () => {
      if (document.visibilityState === "visible") syncPendingFromStorage();
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener(PENDING_LIBRARY_GENERATIONS_CHANGED_EVENT, onCustom);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(
        PENDING_LIBRARY_GENERATIONS_CHANGED_EVENT,
        onCustom,
      );
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load]);

  useEffect(() => {
    setPending((prev) => {
      const stored = loadPendingGenerations();
      const storedIds = new Set(stored.map((p) => p.jobId));
      const next = prev.filter(
        (p) =>
          storedIds.has(p.jobId) ||
          p.status === "failed" ||
          !pendingHasCataloguedItem(items, p),
      );
      return next.length === prev.length ? prev : next;
    });
  }, [items]);

  function removePendingJob(jobId: string) {
    const id = jobId.trim();
    if (!id) return;
    const current = loadPendingGenerations();
    const next = current.filter((p) => p.jobId !== id);
    savePendingGenerations(next);
    setPending(next);
  }

  // Keep local pending generations in sync + poll status.
  useEffect(() => {
    if (pending.length === 0) return;

    let cancelled = false;
    const STALE_PENDING_MS = 1000 * 60 * 60 * 12; // 12h
    const tick = async (opts: { refreshLibraryOnChange: boolean }) => {
      if (cancelled) return;
      const current = loadPendingGenerations();
      if (current.length === 0) {
        setPending((prev) => {
          const held = retainUncataloguedPending([], prev, itemsRef.current);
          if (held.length > 0) {
            void load({ silent: true });
          }
          return held;
        });
        return;
      }
      let changed = false;
      const next: PendingLibraryGeneration[] = [];
      for (const p of current) {
        try {
          const st = await getMeditationAudioJobStatus(p.jobId);
          const nextTitle = (st.title ?? "").trim();
          const nextDesc = (st.description ?? "").trim();
          const nextP: PendingLibraryGeneration = { ...p };
          if (nextTitle && nextTitle !== p.title) {
            changed = true;
            nextP.title = nextTitle;
          }
          if (nextDesc && nextDesc !== (p.description ?? "")) {
            changed = true;
            nextP.description = nextDesc;
          }
          if (st.status === "completed") {
            changed = true;
            const audioKey = (st.audioKey ?? "").trim();
            if (audioKey && audioKey !== (p.audioKey ?? "")) {
              nextP.audioKey = audioKey;
            }
            if (!audioKey) {
              next.push({ ...nextP, status: "running" });
              continue;
            }
            let catalogued = pendingHasCataloguedItem(itemsRef.current, nextP)
              ? findCataloguedLibraryItem(itemsRef.current, audioKey) ??
                itemsRef.current.find((x) => x.jobId === p.jobId)
              : undefined;
            if (!catalogued) {
              try {
                const list = await listLibraryMeditations();
                const merged = applyLocalMixOverlay(
                  list,
                  localMixByKeyRef.current,
                );
                setItems(merged);
                catalogued = pendingHasCataloguedItem(merged, nextP)
                  ? findCataloguedLibraryItem(merged, audioKey) ??
                    merged.find((x) => x.jobId === p.jobId)
                  : undefined;
              } catch {
                // keep pending; slow poll will retry
              }
            }
            if (catalogued) {
              const routed = routeMeditationGenerationReady({
                jobId: p.jobId,
                audioKey,
                title: nextP.title || catalogued.title || "Your meditation",
              });
              if (routed === "notify") {
                notifyMeditationGenerationComplete({
                  jobId: p.jobId,
                  title: nextP.title || catalogued.title || "Your meditation",
                  href: `/meditate/library/creations?focus=${encodeURIComponent(audioKey)}&play=1`,
                });
              }
              continue;
            }
            next.push({ ...nextP, status: "running" });
            continue;
          }
          if (st.status === "failed") {
            changed = true;
            next.push({ ...nextP, status: "failed", error: st.error ?? "Generation failed" });
            continue;
          }
          const createdMs = Date.parse(p.createdAt ?? "");
          const stale =
            Number.isFinite(createdMs) &&
            Date.now() - createdMs > STALE_PENDING_MS;
          if (stale) {
            changed = true;
            next.push({
              ...nextP,
              status: "failed",
              error:
                "This has been generating for a long time. Please try again from Create.",
            });
            continue;
          }
          next.push({
            ...nextP,
            status: st.status === "running" ? "running" : "pending",
          });
        } catch (e) {
          // Network errors shouldn't kill the placeholder; keep it.
          next.push(p);
        }
      }
      if (!cancelled) {
        if (changed) {
          savePendingGenerations(next);
          setPending((prev) =>
            retainUncataloguedPending(next, prev, itemsRef.current),
          );
          if (opts.refreshLibraryOnChange) {
            void load({ silent: true });
          }
        } else {
          setPending((prev) =>
            retainUncataloguedPending(next, prev, itemsRef.current),
          );
        }
      }
    };

    // Two-speed polling:
    // - fast: update title/description ASAP (script/meta finish well before audio)
    // - slow: refresh library list to pick up completed audio rows
    const needMeta = () =>
      loadPendingGenerations().some((p) => {
        const t = (p.title ?? "").trim();
        const tLower = t.toLowerCase();
        const looksFallback =
          tLower === "generating meditation…" ||
          tLower === "generating meditation...";
        return !t || looksFallback || !(p.description ?? "").trim();
      });

    void tick({ refreshLibraryOnChange: false });
    const fastId = window.setInterval(() => {
      if (!needMeta()) return;
      void tick({ refreshLibraryOnChange: false });
    }, 1200);

    const slowId = window.setInterval(() => {
      void tick({ refreshLibraryOnChange: true });
    }, 5000);

    return () => {
      cancelled = true;
      window.clearInterval(fastId);
      window.clearInterval(slowId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending.length, load]);

  // If navigated from Create → "View in Library", auto-scroll and start playing.
  // Document reload must not autoplay — only an in-session navigation (or play click).
  useEffect(() => {
    if (loading) return;
    if (focusHandledRef.current) return;
    const focus = searchParams.get("focus")?.trim() || "";
    if (!focus) return;
    focusHandledRef.current = true;

    // Ensure we show the creations tab for a generated audio key.
    goToLibraryTab("meditations", { replace: true, keepQuery: true });

    const found = visibleItems.find((x) => {
      if (isPendingRow(x)) return x.pendingKey === focus;
      return x.s3Key === focus;
    });
    if (!found) return;

    // Scroll to the card.
    const key = isPendingRow(found) ? found.pendingKey : found.s3Key;
    const el = itemElsRef.current.get(key);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }

    const play = searchParams.get("play");
    const isReload =
      typeof performance !== "undefined" &&
      (
        performance.getEntriesByType("navigation")[0] as
          | PerformanceNavigationTiming
          | undefined
      )?.type === "reload";
    if (play === "1" && !isPendingRow(found) && !isReload) {
      playItem(found);
    }
    // Drop play= so a later refresh never starts audio.
    if (play === "1") {
      try {
        const url = new URL(window.location.href);
        url.searchParams.delete("play");
        window.history.replaceState({}, "", url.toString());
      } catch {
        /* ignore */
      }
    }
  }, [loading, visibleItems, searchParams]);

  // Deep link: /meditate/library?id=<id> → Community tab, scroll to item (play only on click).
  useEffect(() => {
    if (loading) return;
    const id = searchParams.get("id")?.trim() || "";
    if (!id) return;

    if (libraryTab !== "community") {
      goToLibraryTab("community", { replace: true, keepQuery: true });
      return;
    }
    if (categoryFilter !== "all") {
      setCategoryFilter("all");
      return;
    }
    if (searchQuery.trim()) {
      setSearchQuery("");
      return;
    }
    if (shareIdHandledRef.current) return;

    const found = communityItems.find((x) => x.id === id);
    if (!found) return;

    shareIdHandledRef.current = true;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const el = itemElsRef.current.get(found.s3Key);
        if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
      });
    });
  }, [
    loading,
    searchParams,
    libraryTab,
    categoryFilter,
    searchQuery,
    communityItems,
  ]);


  // If we were focused on a pending card, auto-switch focus to the real item and autoplay once it appears.
  useEffect(() => {
    if (!pendingAutoplay) return;
    const found = findCataloguedLibraryItem(items, pendingAutoplay.audioKey);
    if (!found) return;

    // Focus for scroll/share; omit play= so refresh stays silent.
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("focus", found.s3Key);
      url.searchParams.delete("play");
      window.history.replaceState({}, "", url.toString());
    } catch {
      // ignore
    }

    // Scroll + play (in-session after generate — user already asked to listen).
    const el = itemElsRef.current.get(found.s3Key);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
    playItem(found);
    setPendingAutoplay(null);
    // allow focus effect to run again on updated query if needed
    focusHandledRef.current = true;
  }, [pendingAutoplay, items]);

  async function setRating(item: LibraryMeditationItem, rating: number | null) {
    if (!item.sk) return;
    const sk = item.sk;
    const prevRating = item.rating;
    setRatingBusy(item.sk);
    try {
      // Optimistic UI update so the stars flip immediately.
      setItems((prev) =>
        prev.map((x) => (x.sk === sk ? { ...x, rating } : x)),
      );
      await patchMeditationRating(item.sk, rating);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save rating");
      // Roll back on failure.
      setItems((prev) =>
        prev.map((x) => (x.sk === sk ? { ...x, rating: prevRating } : x)),
      );
    } finally {
      setRatingBusy(null);
    }
  }

  async function setFavourite(
    item: LibraryMeditationItem,
    favourite: boolean,
  ) {
    if (!item.sk) return;
    const sk = item.sk;
    const prevFavourite = item.favourite;
    setFavouriteBusySk(sk);
    // Optimistic UI update so the heart flips immediately.
    setItems((prev) =>
      prev.map((x) => (x.sk === sk ? { ...x, favourite } : x)),
    );
    try {
      await patchMeditationFavourite(sk, favourite);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save favourite");
      // Roll back on failure.
      setItems((prev) =>
        prev.map((x) =>
          x.sk === sk ? { ...x, favourite: prevFavourite } : x,
        ),
      );
    } finally {
      setFavouriteBusySk(null);
    }
  }

  async function setArchived(item: LibraryMeditationItem, archived: boolean) {
    if (!item.sk) return;
    const sk = item.sk;
    const prevArchived = item.archived;
    setArchiveBusySk(sk);
    if (archived && nowPlaying?.s3Key && nowPlaying.s3Key === item.s3Key) {
      dismiss();
    }
    // Optimistic UI update; archived items drop out of the visible list.
    setItems((prev) => prev.map((x) => (x.sk === sk ? { ...x, archived } : x)));
    try {
      await patchMeditationArchived(sk, archived);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not archive meditation");
      setItems((prev) =>
        prev.map((x) => (x.sk === sk ? { ...x, archived: prevArchived } : x)),
      );
    } finally {
      setArchiveBusySk(null);
    }
  }

  async function setListenExample(
    item: LibraryMeditationItem,
    asExample: boolean,
  ) {
    if (!item.sk || !isAdminUser) return;
    const sk = item.sk;
    const prev = listenExampleSks.has(sk);
    setListenExampleSks((cur) => {
      const next = new Set(cur);
      if (asExample) next.add(sk);
      else next.delete(sk);
      return next;
    });
    setListenExampleBusySk(sk);
    try {
      const kind =
        item.meditationType?.trim().toLowerCase() === "story" ||
        item.meditationStyle?.trim().toLowerCase() === "story"
          ? "story"
          : "meditation";
      const st = asExample
        ? await setAdminListenAsExample({
            sk,
            s3Key: item.s3Key,
            kind,
            asHouse: asHouseLibrary || undefined,
          })
        : await unsetAdminListenAsExample({
            sk,
            s3Key: item.s3Key,
            asHouse: asHouseLibrary || undefined,
          });
      setListenExampleSks(
        new Set(st.previews.filter((p) => !p.missing).map((p) => p.ownerSk)),
      );
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not update Listen example",
      );
      setListenExampleSks((cur) => {
        const next = new Set(cur);
        if (prev) next.add(sk);
        else next.delete(sk);
        return next;
      });
    } finally {
      setListenExampleBusySk(null);
    }
  }

  async function setPublic(item: LibraryMeditationItem, isPublic: boolean) {
    if (!item.sk) return;
    const sk = item.sk;
    const prev = item.isPublic === true;
    const nextItem = { ...item, isPublic };
    setItems((prevItems) =>
      prevItems.map((x) => (x.sk === sk ? { ...x, isPublic } : x)),
    );
    setCommunityRemote((prevList) => {
      if (isPublic) {
        if (prevList.some((x) => x.sk === sk || x.s3Key === item.s3Key)) {
          return prevList.map((x) =>
            x.sk === sk || x.s3Key === item.s3Key ? { ...x, isPublic } : x,
          );
        }
        return [nextItem, ...prevList];
      }
      return prevList.filter((x) => x.sk !== sk && x.s3Key !== item.s3Key);
    });
    try {
      await patchMeditationPublic(sk, isPublic);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update public");
      setItems((prevItems) =>
        prevItems.map((x) => (x.sk === sk ? { ...x, isPublic: prev } : x)),
      );
      setCommunityRemote((prevList) => {
        if (prev) {
          if (prevList.some((x) => x.sk === sk || x.s3Key === item.s3Key)) {
            return prevList.map((x) =>
              x.sk === sk || x.s3Key === item.s3Key
                ? { ...x, isPublic: true }
                : x,
            );
          }
          return [{ ...item, isPublic: true }, ...prevList];
        }
        return prevList.filter((x) => x.sk !== sk && x.s3Key !== item.s3Key);
      });
    }
  }

  function openMixEditor(m: LibraryMeditationItem) {
    if (!m.sk || m.liveMix !== true) return;
    setMixEditor(m);
    setMixError(null);
    const natureKey = backgroundAudioStreamingKey(m.backgroundNatureKey ?? "");
    const musicKey = backgroundAudioStreamingKey(m.backgroundMusicKey ?? "");
    const drumsKey = backgroundAudioStreamingKey(m.backgroundDrumsKey ?? "");
    const noiseKey = backgroundAudioStreamingKey(m.backgroundNoiseKey ?? "");
    const natureGain = m.backgroundNatureGain ?? 25;
    const musicGain = m.backgroundMusicGain ?? 50;
    const drumsGain = m.backgroundDrumsGain ?? 40;
    const noiseGain = m.backgroundNoiseGain ?? 10;
    patchNowPlaying((p) => {
      if (!p || p.s3Key !== m.s3Key) return p;
      return liveMixTrack(m, {
        natureKey,
        musicKey,
        drumsKey,
        noiseKey,
        natureGain,
        musicGain,
        drumsGain,
        noiseGain,
        voiceFxDial: m.voiceFxDial ?? 100,
      });
    });
  }

  function applyMixPreview(mix: LibraryMixValues) {
    const item = mixEditor;
    if (!item) return;
    patchNowPlaying((p) => {
      if (!p || p.s3Key !== item.s3Key) return p;
      return {
        ...p,
        ...liveMixTrack(item, mix),
      };
    });
  }

  async function persistMix(mix: LibraryMixValues) {
    const item = mixEditorRef.current;
    if (!item?.sk) return;
    const sk = item.sk;
    const overlay = localMixOverlayFromValues(mix);
    localMixByKeyRef.current.set(sk, overlay);
    localMixByKeyRef.current.set(item.s3Key, overlay);
    if (libraryTab === "community") {
      setCommunityRemote((prev) =>
        prev.map((x) =>
          x.sk === sk || x.s3Key === item.s3Key ? { ...x, ...overlay } : x,
        ),
      );
    } else {
      setItems((prev) =>
        prev.map((x) => (x.sk === sk ? { ...x, ...overlay } : x)),
      );
    }
    setMixEditor((cur) => (cur?.sk === sk ? { ...cur, ...overlay } : cur));
    patchNowPlaying((p) =>
      p && p.s3Key === item.s3Key
        ? liveMixTrack(item, {
            natureKey: overlay.backgroundNatureKey ?? "",
            musicKey: overlay.backgroundMusicKey ?? "",
            drumsKey: overlay.backgroundDrumsKey ?? "",
            noiseKey: overlay.backgroundNoiseKey ?? "",
            natureGain: overlay.backgroundNatureGain,
            musicGain: overlay.backgroundMusicGain,
            drumsGain: overlay.backgroundDrumsGain,
            noiseGain: overlay.backgroundNoiseGain,
            voiceFxDial: overlay.voiceFxDial,
          })
        : p,
    );
    setMixError(null);
    try {
      await patchMeditationBackgroundMix(
        sk,
        {
          backgroundNatureKey: overlay.backgroundNatureKey ?? "",
          backgroundMusicKey: overlay.backgroundMusicKey ?? "",
          backgroundDrumsKey: overlay.backgroundDrumsKey ?? "",
          backgroundNoiseKey: overlay.backgroundNoiseKey ?? "",
          backgroundNatureGain: overlay.backgroundNatureGain,
          backgroundMusicGain: overlay.backgroundMusicGain,
          backgroundDrumsGain: overlay.backgroundDrumsGain,
          backgroundNoiseGain: overlay.backgroundNoiseGain,
          voiceFxDial: overlay.voiceFxDial,
        },
        libraryTab === "community"
          ? { community: true, s3Key: item.s3Key }
          : undefined,
      );
      if (offline.enabled) {
        const mediaBase = getMedimadeMediaBaseUrl()?.trim() || "";
        if (mediaBase) {
          const nextItem = { ...item, ...overlay };
          const fp = meditationOfflineFingerprint(
            nextItem,
            mediaBase,
            mixBedCatalog,
          );
          markMeditationStaleIfMixChanged(sk, fp);
        }
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Could not save mix";
      setMixError(msg);
      setError(msg);
      throw e;
    }
  }

  function closeMixEditor() {
    setMixEditor(null);
    setMixAnchorEl(null);
    setMixError(null);
  }

  function itemWithSpeechifyEmotion(
    m: LibraryMeditationItem,
  ): LibraryMeditationItem {
    if (!isLocalDevHost() || !m.sk) return m;
    const emotion = speechifyEmotionBySk[m.sk] ?? "neutral";
    if (emotion === "neutral") return m;
    const stem = m.speechifyEmotionStems?.[emotion];
    if (!stem?.dryAudioUrl) return m;
    return {
      ...m,
      dryAudioUrl: stem.dryAudioUrl,
      wetAudioUrl: stem.wetAudioUrl ?? m.wetAudioUrl,
      dryAudioKey: stem.dryAudioKey,
      wetAudioKey: stem.wetAudioKey,
    };
  }

  function playLibraryItem(m: LibraryMeditationItem) {
    if (offline.enabled && !offline.online) {
      const id = meditationOfflineId(m);
      if (!id || !offline.meditation(id)) {
        window.alert(
          "This meditation needs a connection. Download it while online to play offline.",
        );
        return;
      }
    }
    unlockHtmlMediaPlayback();
    playItem(itemWithSpeechifyEmotion(m));
  }

  function offlineDownloadPropsFor(m: LibraryMeditationItem) {
    if (!offline.enabled || !m.audioUrl) return null;
    const id = meditationOfflineId(m);
    if (!id) return null;
    const saved = offline.meditation(id);
    const mediaBase = getMedimadeMediaBaseUrl()?.trim() || "";
    const beds = mediaBase
      ? meditationOfflineBedUrls(m, mediaBase, mixBedCatalog)
      : { urls: [] as string[], soundscapeName: null as string | null, bytesHint: 0 };
    const sizeLabel = saved
      ? formatBytes(saved.bytes)
      : meditationDownloadSizeLabel({
          durationSeconds: m.durationSeconds,
          bedBytesHint: beds.bytesHint,
        });
    return {
      downloaded: Boolean(saved),
      stale: Boolean(saved?.stale),
      soundscapeName: saved?.soundscapeName ?? beds.soundscapeName,
      sizeLabel,
      busy: offlineBusyId === id,
      onDownload: () => setOfflineConfirm({ item: m, mode: "download" }),
      onRemove: () => {
        setOfflineBusyId(id);
        void removeMeditationDownload(id).finally(() => setOfflineBusyId(null));
      },
      onUpdate: () => setOfflineConfirm({ item: m, mode: "update" }),
    };
  }

  async function confirmOfflineDownload() {
    if (!offlineConfirm) return;
    const m = offlineConfirm.item;
    const id = meditationOfflineId(m);
    const mediaBase = getMedimadeMediaBaseUrl()?.trim() || "";
    if (!id || !mediaBase) {
      setOfflineConfirm(null);
      return;
    }
    setOfflineBusyId(id);
    try {
      await saveMeditationForOffline({
        sk: id,
        item: m,
        mediaBase,
        catalog: mixBedCatalog,
      });
      setOfflineConfirm(null);
    } catch {
      /* leave as not downloaded */
    } finally {
      setOfflineBusyId(null);
    }
  }

  function setSpeechifyEmotionForItem(
    m: LibraryMeditationItem,
    emotion: SpeechifyEmotionPlayback,
  ) {
    if (!m.sk) return;
    setSpeechifyEmotionBySk((prev) => ({ ...prev, [m.sk!]: emotion }));
    if (nowPlaying?.s3Key !== m.s3Key) return;
    const next: LibraryMeditationItem =
      emotion === "neutral"
        ? m
        : m.speechifyEmotionStems?.[emotion]?.dryAudioUrl
          ? {
              ...m,
              dryAudioUrl: m.speechifyEmotionStems[emotion]!.dryAudioUrl,
              wetAudioUrl:
                m.speechifyEmotionStems[emotion]!.wetAudioUrl ?? m.wetAudioUrl,
              dryAudioKey: m.speechifyEmotionStems[emotion]!.dryAudioKey,
              wetAudioKey: m.speechifyEmotionStems[emotion]!.wetAudioKey,
            }
          : m;
    playItem(next);
  }

  function shareLibraryItem(m: LibraryMeditationItem, isCommunity: boolean) {
    if (!isCommunity) {
      setListenShareItem(m);
      return;
    }
    const shareId = m.id?.trim() || "";
    if (!shareId) return;
    const url = marketingHref(`/listen/${encodeURIComponent(shareId)}`);
    void (async () => {
      try {
        await navigator.clipboard.writeText(url);
        setShareCopiedId(shareId);
        window.setTimeout(() => {
          setShareCopiedId((cur) => (cur === shareId ? null : cur));
        }, 2000);
      } catch {
        window.prompt("Copy this link:", url);
      }
    })();
  }

  function applyListenShareUpdate(
    sk: string,
    next: {
      listenSlug: string | null;
      shareToken: string | null;
      listenShare: ListenShareSnapshot | null;
    },
  ) {
    setItems((prev) =>
      prev.map((x) =>
        x.sk === sk
          ? {
              ...x,
              listenSlug: next.listenSlug,
              shareToken: next.shareToken,
              listenShare: next.listenShare,
            }
          : x,
      ),
    );
    setListenShareItem((cur) =>
      cur?.sk === sk
        ? {
            ...cur,
            listenSlug: next.listenSlug,
            shareToken: next.shareToken,
            listenShare: next.listenShare,
          }
        : cur,
    );
  }

  /* ---------------- Meditation detail (/meditate/library/:id) ---------------- */

  const detailMatch = useMemo((): {
    item: LibraryMeditationItem;
    source: MeditationDetailSource;
  } | null => {
    if (!detailId) return null;
    const programDayItems = programs.flatMap((p) =>
      p.days.map((d) => libraryItemFromProgramDay(d, p)),
    );
    const sources: Array<{
      source: MeditationDetailSource;
      list: LibraryMeditationItem[];
    }> = [
      { source: "own", list: items },
      { source: "community", list: communityItems },
      { source: "program", list: programDayItems },
    ];
    if (detailFrom === "community") sources.unshift(sources.splice(1, 1)[0]!);
    else if (detailFrom === "programs") sources.unshift(sources.splice(2, 1)[0]!);
    for (const { source, list } of sources) {
      const hit = findLibraryItemByDetailId(list, detailId);
      if (hit) return { item: hit, source };
    }
    return null;
  }, [detailId, detailFrom, items, communityItems, programs]);

  // Opened a program lesson by URL without the Programs tab loaded.
  const programsFallbackTriedRef = useRef(false);
  useEffect(() => {
    if (!detailId || loading || detailMatch || programsReady) return;
    if (programsFallbackTriedRef.current) return;
    programsFallbackTriedRef.current = true;
    void listLibraryPrograms()
      .then((list) => {
        programsMemoryCache = list;
        setPrograms(list);
      })
      .catch(() => undefined)
      .finally(() => setProgramsReady(true));
  }, [detailId, loading, detailMatch, programsReady]);

  const detailBackHref = useMemo(() => {
    if (detailFrom === "programs") {
      let slug = detailProgramSlug?.trim() || "";
      if (!slug && detailMatch?.source === "program") {
        const prog = programs.find((p) =>
          p.days.some((d) => d.audioKey === detailMatch.item.s3Key),
        );
        if (prog) slug = programUrlSlug(prog, programs);
      }
      return slug
        ? `/meditate/library/programs/${encodeURIComponent(slug)}`
        : "/meditate/library/programs";
    }
    return `/meditate/library/${detailFrom}`;
  }, [detailFrom, detailProgramSlug, detailMatch, programs]);

  useEffect(() => {
    if (detailId) {
      setLibraryDetailFromCrumb({
        label: LIBRARY_DETAIL_FROM_LABEL[detailFrom],
        href: detailBackHref,
      });
    } else {
      setLibraryDetailFromCrumb(null);
    }
    return () => {
      setLibraryDetailFromCrumb(null);
    };
  }, [detailId, detailFrom, detailBackHref]);

  // Restore the list scroll when coming back; start detail at the top.
  useEffect(() => {
    const main = document.querySelector("main");
    if (detailId) {
      main?.scrollTo({ top: 0, left: 0, behavior: "auto" });
      return;
    }
    const y = listScrollRef.current;
    if (y == null) return;
    listScrollRef.current = null;
    requestAnimationFrame(() => {
      document.querySelector("main")?.scrollTo({ top: y, left: 0, behavior: "auto" });
    });
  }, [detailId]);

  /** Detail href for a list card (remembers which tab / program it came from). */
  function detailHrefForItem(m: LibraryMeditationItem): string {
    const from: LibraryDetailFrom =
      libraryTab === "community"
        ? "community"
        : libraryTab === "programs"
          ? "programs"
          : "creations";
    const program =
      from === "programs" && exploringProgramId
        ? (() => {
            const prog = programs.find((p) => p.id === exploringProgramId);
            return prog ? programUrlSlug(prog, programs) : null;
          })()
        : null;
    return libraryMeditationDetailHref(m, { from, program });
  }

  function rememberListScroll() {
    listScrollRef.current =
      document.querySelector("main")?.scrollTop ?? null;
  }

  function reflectOnItem(
    m: LibraryMeditationItem,
    source: JournalMeditationSource,
  ) {
    const handoff = reflectHandoffFromLibraryItem(m, source);
    if (!handoff) return;
    armReflectMeditationHandoff(handoff);
    navigate(reflectMeditationJournalHref());
  }

  function renderDetail() {
    if (!detailMatch) {
      const stillLoading = loading || !programsReady;
      return (
        <div className="mt-4 w-full min-w-0 px-4 md:px-0">
          <Link
            to={detailBackHref}
            className="inline-flex items-center text-sm font-semibold text-accent-link"
          >
            ‹ {LIBRARY_DETAIL_FROM_LABEL[detailFrom]}
          </Link>
          {stillLoading ? (
            <DelayedPlaceholder active onRetry={() => void load()}>
              {/* <p className="mt-4 text-sm text-muted">Loading…</p> */}
              <DetailPlaceholder />
            </DelayedPlaceholder>
          ) : (
            <div className="mt-4 rounded-2xl border border-border bg-card px-5 py-10 text-center">
              <h2 className="font-display text-xl font-medium tracking-tight">
                Meditation not found
              </h2>
              <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted">
                This meditation isn&apos;t in your library (or the link is
                outdated).
              </p>
            </div>
          )}
        </div>
      );
    }
    const { item, source } = detailMatch;
    const isCommunity = source === "community";
    const own = source === "own";
    const shareId = item.id?.trim() || "";
    const allowShare =
      source !== "program" &&
      !item.isDraft &&
      !isHealLinkedJob(item.jobId) &&
      (isCommunity ? Boolean(shareId) : Boolean(item.sk) && own);
    const reflectSource: JournalMeditationSource = isCommunity
      ? "community"
      : source === "program"
        ? "program"
        : "own";
    const soundscapeName = meditationSoundscapeName(item, {
      nature: mixNature,
      music: mixMusic,
      drums: mixDrums,
      noise: mixNoise,
      compositions: mixCompositions,
    });
    return (
      <>
        {searchParams.get("wb") ? (
          <div className="px-4 pt-3">
            <WhiteboardBackChip areaId={searchParams.get("wb")!} />
          </div>
        ) : null}
        <MeditationDetail
        item={item}
        source={source}
        isMobile={isMobileLayout}
        soundscapeName={soundscapeName}
        onPlay={() => {
          if (nowPlaying?.s3Key === item.s3Key) toggleCurrent();
          else playLibraryItem(item);
        }}
        onReflect={() => reflectOnItem(item, reflectSource)}
        onRating={own ? (rating) => void setRating(item, rating) : undefined}
        ratingBusy={item.sk != null && ratingBusy === item.sk}
        onFavourite={
          own ? (favourite) => void setFavourite(item, favourite) : undefined
        }
        favouriteBusy={item.sk != null && favouriteBusySk === item.sk}
        onShare={
          allowShare ? () => shareLibraryItem(item, isCommunity) : undefined
        }
        shareCopied={
          shareCopiedId != null &&
          shareCopiedId === (isCommunity ? shareId : item.sk)
        }
        onPublicChange={
          own ? (isPublic) => void setPublic(item, isPublic) : undefined
        }
        onArchive={
          own && item.sk
            ? () => setArchiveConfirm({ sk: item.sk!, title: item.title })
            : undefined
        }
        onOpenMix={(anchorEl) => {
          setMixAnchorEl(anchorEl);
          openMixEditor(item);
        }}
        mixOpen={mixEditor?.sk != null && mixEditor.sk === item.sk}
        onCloseMix={() => mixCloseRef.current?.()}
        offlineDownload={offlineDownloadPropsFor(item)}
      />
      </>
    );
  }

  function renderItem(m: LibraryMeditationRow) {
    const rowKey = isPendingRow(m) ? m.pendingKey : m.s3Key;
    const isCommunity = libraryTab === "community";
    const isProgramShelf = libraryTab === "programs";
    const hideOwnerActions = isCommunity || isProgramShelf;
    void journalTick;

    if (isPendingRow(m)) {
      return (
        <LibraryMeditationCard
          key={rowKey}
          item={m}
          viewMode={isMobileLayout ? "list" : viewMode}
          onRemovePending={removePendingJob}
          itemRef={(el) => {
            if (el) itemElsRef.current.set(m.pendingKey, el);
            else itemElsRef.current.delete(m.pendingKey);
          }}
        />
      );
    }

    const reflectSource: JournalMeditationSource = isCommunity
      ? "community"
      : isProgramShelf
        ? "program"
        : "own";
    const meditationId = meditationIdFromLibraryItem(m);
    const reflectionCount = reflectionCountForMeditation(meditationId);
    const onReflect = () => {
      const handoff = reflectHandoffFromLibraryItem(m, reflectSource);
      if (!handoff) return;
      armReflectMeditationHandoff(handoff);
      navigate(reflectMeditationJournalHref());
    };
    const cardKey = m.s3Key;
    const fishCostText = showFishCostTooltip ? fishCostTooltipText(m) : null;
    const shareId = m.id?.trim() || "";

    return (
      <LibraryMeditationCard
        key={rowKey}
        item={m}
        viewMode={isMobileLayout ? "list" : viewMode}
        hideOwnerActions={hideOwnerActions}
        hideDateLine={isProgramShelf}
        showRating={!isCommunity}
        ratingDisabled={isProgramShelf}
        allowShare={
          !isProgramShelf &&
          !m.isDraft &&
          !isHealLinkedJob(m.jobId) &&
          (isCommunity
            ? Boolean(shareId)
            : Boolean(m.sk) && !hideOwnerActions)
        }
        alwaysShowRowChrome={alwaysShowRowChrome}
        isSelected={nowPlaying?.s3Key === m.s3Key}
        isPlaying={playingS3Key === m.s3Key}
        playingTimeSeconds={playingTimeSeconds}
        onPlay={() => playLibraryItem(m)}
        onTogglePlay={() => toggleCurrent()}
        speechifyEmotion={
          m.sk ? speechifyEmotionBySk[m.sk] ?? "neutral" : "neutral"
        }
        onSpeechifyEmotionChange={
          isLocalDevHost() &&
          (m.speechifyEmotionStems?.warm || m.speechifyEmotionStems?.calm)
            ? (emotion) => setSpeechifyEmotionForItem(m, emotion)
            : undefined
        }
        scriptExpanded={m.sk != null && expandedSk === m.sk}
        onToggleScript={() =>
          setExpandedSk((v) => (v === m.sk ? null : (m.sk ?? null)))
        }
        mobileOpen={Boolean(mobileCardOpen[cardKey])}
        onToggleMobile={() =>
          setMobileCardOpen((prev) => ({
            ...prev,
            [cardKey]: !prev[cardKey],
          }))
        }
        ratingBusy={m.sk != null && ratingBusy === m.sk}
        favouriteBusy={m.sk != null && favouriteBusySk === m.sk}
        archiveBusy={m.sk != null && archiveBusySk === m.sk}
        onRating={(rating) => void setRating(m, rating)}
        onFavourite={(favourite) => void setFavourite(m, favourite)}
        onReflect={onReflect}
        detailHref={m.isDraft ? undefined : detailHrefForItem(m)}
        onOpenDetail={rememberListScroll}
        reflectionCount={reflectionCount}
        onArchive={() => {
          if (!m.sk) return;
          setArchiveConfirm({ sk: m.sk, title: m.title });
        }}
        onPublicChange={
          isHealLinkedJob(m.jobId)
            ? undefined
            : (isPublic) => void setPublic(m, isPublic)
        }
        isListenExample={Boolean(m.sk && listenExampleSks.has(m.sk))}
        onListenExampleChange={
          isAdminUser && !hideOwnerActions && !isHealLinkedJob(m.jobId)
            ? (asExample) => void setListenExample(m, asExample)
            : undefined
        }
        listenExampleBusy={m.sk != null && listenExampleBusySk === m.sk}
        onOpenMix={(anchorEl) => {
          setMixAnchorEl(anchorEl);
          openMixEditor(m);
        }}
        mixEditorSk={mixEditor?.sk ?? null}
        onCloseMix={() => mixCloseRef.current?.()}
        shareCopiedId={shareCopiedId}
        onShare={() => shareLibraryItem(m, isCommunity)}
        offlineDownload={offlineDownloadPropsFor(m)}
        offlineUnavailable={Boolean(
          offline.enabled &&
            !offline.online &&
            (() => {
              const id = meditationOfflineId(m);
              return !id || !offline.meditation(id);
            })(),
        )}
        itemRef={(el) => {
          if (el) itemElsRef.current.set(m.s3Key, el);
          else itemElsRef.current.delete(m.s3Key);
        }}
        onDevRegenCover={
          (showLibraryDevActions || isAdminUser) &&
          m.sk &&
          !hideOwnerActions
            ? () => {
                const sk = m.sk!;
                setDevRefreshBusySk(sk);
                setDevRefreshBusyAction("cover");
                void patchMeditationDevRefresh(sk, "cover")
                  .then((out) => {
                    setItems((prev) =>
                      prev.map((x) =>
                        x.sk === sk
                          ? {
                              ...x,
                              coverImageKey: out.coverImageKey ?? x.coverImageKey,
                              coverImageUrl: out.coverImageUrl ?? x.coverImageUrl,
                            }
                          : x,
                      ),
                    );
                  })
                  .catch((e) => {
                    setError(
                      e instanceof Error
                        ? e.message
                        : "Could not regenerate cover",
                    );
                  })
                  .finally(() => {
                    setDevRefreshBusySk(null);
                    setDevRefreshBusyAction(null);
                  });
              }
            : undefined
        }
        onDevRederiveTitle={
          showLibraryDevActions && m.sk && !hideOwnerActions
            ? () => {
                const sk = m.sk!;
                setDevRefreshBusySk(sk);
                setDevRefreshBusyAction("metadata");
                void patchMeditationDevRefresh(sk, "metadata")
                  .then((out) => {
                    setItems((prev) =>
                      prev.map((x) =>
                        x.sk === sk
                          ? {
                              ...x,
                              title: out.title?.trim() || x.title,
                              description:
                                out.description?.trim() || x.description,
                              meditationType:
                                out.meditationType?.trim() || x.meditationType,
                            }
                          : x,
                      ),
                    );
                  })
                  .catch((e) => {
                    setError(
                      e instanceof Error
                        ? e.message
                        : "Could not re-derive title",
                    );
                  })
                  .finally(() => {
                    setDevRefreshBusySk(null);
                    setDevRefreshBusyAction(null);
                  });
              }
            : undefined
        }
        devRefreshBusy={
          m.sk != null && devRefreshBusySk === m.sk
            ? devRefreshBusyAction
            : null
        }
        devOverlay={
          fishCostText ? <FishCostDevTooltip text={fishCostText} /> : null
        }
      />
    );
  }

  const sortDropdown = (
              <div ref={sortDropdownRef} className="relative shrink-0">
                <button
                  type="button"
                  ref={sortButtonRef}
                  aria-haspopup="listbox"
                  aria-expanded={sortDropdownOpen}
                  onClick={() => setSortDropdownOpen((v) => !v)}
                  className="flex cursor-pointer items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-sm font-semibold text-foreground/80 shadow-sm hover:border-accent/40"
                  style={
                    sortButtonWidthPx
                      ? { width: `${sortButtonWidthPx}px` }
                      : undefined
                  }
                >
                  <span className="min-w-0 flex-1 whitespace-nowrap overflow-hidden text-ellipsis">
                    {selectedSortLabel}
                  </span>
                  <SelectChevron open={sortDropdownOpen} />
                </button>
                {sortDropdownOpen ? (
                  <div
                    role="listbox"
                    aria-label="Sort library"
                    className="absolute left-0 z-20 mt-2 overflow-hidden rounded-xl border border-border bg-card shadow-lg"
                    style={
                      sortMenuWidthPx
                        ? { width: `${sortMenuWidthPx}px` }
                        : undefined
                    }
                  >
                    {sortItems.map((it) => {
                      const selected = sortBy === it.value;
                      return (
                        <button
                          key={it.value}
                          type="button"
                          role="option"
                          aria-selected={selected}
                          onClick={() => {
                            setSortBy(it.value);
                            setSortDropdownOpen(false);
                          }}
                          className={`w-full cursor-pointer px-3 py-2 text-left text-sm font-semibold text-foreground/80 dark:text-foreground/80 ${
                            selected ? "bg-selected/10 cursor-default" : "hover:bg-selected/10 bg-transparent"
                          }`}
                        >
                          {it.label}
                        </button>
                      );
                    })}
                  </div>
                ) : null}
              </div>
  );

  const layoutToggle = (
            <div
              className="hidden rounded-xl border border-border bg-card p-1 shadow-sm sm:inline-flex"
              role="group"
              aria-label="Library layout"
            >
              <button
                type="button"
                onClick={() => setViewMode("list")}
                aria-pressed={viewMode === "list"}
                className={`flex items-center rounded-lg px-3 py-2 text-sm font-medium ${
                  viewMode === "list"
                    ? "bg-surface-2 text-foreground"
                    : "text-muted hover:text-foreground"
                }`}
              >
                <IconList />
              </button>
              <button
                type="button"
                onClick={() => setViewMode("grid")}
                aria-pressed={viewMode === "grid"}
                className={`flex items-center rounded-lg px-3 py-2 text-sm font-medium ${
                  viewMode === "grid"
                    ? "bg-surface-2 text-foreground"
                    : "text-muted hover:text-foreground"
                }`}
              >
                <IconGrid />
              </button>
            </div>
  );

  const searchInput = (
            <SearchInput
              className="min-w-[10rem] flex-1"
              inputClassName="bg-card py-2 shadow-sm placeholder:text-muted"
              value={searchQuery}
              onChange={setSearchQuery}
              placeholder="Search title, description, type"
              aria-label="Search library"
            />
  );

  const mobileFilterPillClass =
    "inline-flex h-[34px] shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-card px-3 text-[13px] text-foreground";

  const exploringProgram =
    libraryTab === "programs" && exploringProgramId
      ? (programs.find((p) => p.id === exploringProgramId) ?? null)
      : null;

  const makeItYourOwnClassName =
    "inline-flex cursor-pointer items-center gap-1.5 rounded-xl text-sm font-semibold text-on-accent shadow-sm transition-opacity hover:opacity-90 hybrid:![background-image:linear-gradient(145deg,color-mix(in_srgb,var(--accent-button)_78%,white),var(--accent-button)_38%,#c9b4e8)]";
  const makeItYourOwnStyle = {
    backgroundImage:
      "linear-gradient(145deg, color-mix(in srgb, var(--accent-button) 82%, white), var(--accent-button) 52%, color-mix(in srgb, var(--accent-button) 88%, black))",
  } as const;

  const downloadedChipClass = (on: boolean) =>
    `shrink-0 whitespace-nowrap rounded-full px-3.5 py-[7px] text-[13px] ${
      on
        ? "border border-accent bg-accent-soft/50 font-semibold text-foreground"
        : "border border-border bg-card text-foreground"
    }`;

  const downloadedFilterChip =
    offline.enabled &&
    (libraryTab === "meditations" ||
      libraryTab === "community" ||
      libraryTab === "programs") ? (
      <button
        type="button"
        onClick={() => setDownloadedOnly((v) => !v)}
        aria-pressed={downloadedOnly}
        className={downloadedChipClass(downloadedOnly)}
      >
        Downloaded
      </button>
    ) : null;

  const downloadedSummaryLine =
    offline.enabled && downloadedOnly ? (
      <p className="text-[13px] text-muted">{offline.summary.label}</p>
    ) : null;

  const mobileFilterPills = (
    <div className="flex items-center gap-2">
    <div className="flex min-w-0 flex-1 gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {downloadedFilterChip}
      {libraryTab === "meditations" || libraryTab === "community" ? (
        <button
          type="button"
          onClick={() => setFavouritesOnly((v) => !v)}
          aria-pressed={favouritesOnly}
          aria-label="Favourites"
          title="Favourites"
          className={`${mobileFilterPillClass} px-2.5 ${
            favouritesOnly
              ? "border-selected/50 bg-selected/15 text-selected"
              : ""
          }`}
        >
          {favouritesOnly ? "★" : "☆"}
        </button>
      ) : null}
      <div ref={sortDropdownRef} className="relative shrink-0">
        <button
          type="button"
          ref={sortButtonRef}
          aria-haspopup="listbox"
          aria-expanded={sortDropdownOpen}
          onClick={() => setSortDropdownOpen((v) => !v)}
          className={`${mobileFilterPillClass} inline-flex items-center gap-1`}
        >
          {selectedSortLabel}
          <SelectChevron open={sortDropdownOpen} />
        </button>
        {sortDropdownOpen ? (
          <div
            role="listbox"
            aria-label="Sort library"
            className="absolute left-0 z-20 mt-2 min-w-[10rem] overflow-hidden rounded-xl border border-border bg-card shadow-lg"
          >
            {sortItems.map((it) => {
              const selected = sortBy === it.value;
              return (
                <button
                  key={it.value}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => {
                    setSortBy(it.value);
                    setSortDropdownOpen(false);
                  }}
                  className={`w-full cursor-pointer px-3 py-2 text-left text-sm font-semibold ${
                    selected
                      ? "cursor-default bg-selected/10 text-foreground"
                      : "bg-transparent text-foreground/80 hover:bg-selected/10"
                  }`}
                >
                  {it.label}
                </button>
              );
            })}
          </div>
        ) : null}
      </div>
      {libraryTab === "meditations" || libraryTab === "community" ? (
        <div ref={categoryDropdownRef} className="relative shrink-0">
          <button
            type="button"
            ref={categoryButtonRef}
            aria-haspopup="listbox"
            aria-expanded={categoryDropdownOpen}
            onClick={() => setCategoryDropdownOpen((v) => !v)}
            className={`${mobileFilterPillClass} inline-flex items-center gap-1`}
          >
            {selectedCategoryLabel}
            <SelectChevron open={categoryDropdownOpen} />
          </button>
          {categoryDropdownOpen ? (
            <div
              role="listbox"
              aria-label="Filter category"
              className="absolute left-0 z-20 mt-2 max-h-64 min-w-[12rem] overflow-y-auto rounded-xl border border-border bg-card shadow-lg"
            >
              {categoryItems.map((it) => {
                const selected = categoryFilter === it.value;
                return (
                  <button
                    key={it.value}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onClick={() => {
                      setCategoryFilter(it.value);
                      setCategoryDropdownOpen(false);
                    }}
                    className={`w-full cursor-pointer px-3 py-2 text-left text-sm font-semibold ${
                      selected
                        ? "cursor-default bg-selected/10 text-foreground"
                        : "bg-transparent text-foreground hover:bg-selected/10"
                    }`}
                  >
                    {it.label}
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
      {libraryTab === "meditations" || libraryTab === "community" ? (
        <PrimaryCreateButton
          to="/meditate/create"
          variant="compact"
          aria-label="Create new"
          className="h-[34px] w-[34px] shrink-0 rounded-full shadow-sm"
        />
      ) : null}
    </div>
  );

  const mobileSearchBlock = (
    <div className="flex flex-col gap-3.5">
      <SearchInput
        className="w-full"
        inputRef={mobileSearchRef}
        inputClassName="h-11 rounded-xl border border-border bg-card py-0 pl-10 pr-3.5 text-base leading-[44px] shadow-none placeholder:text-muted"
        value={searchQuery}
        onChange={setSearchQuery}
        placeholder="Search title, description, type"
        aria-label="Search library"
      />
      {mobileFilterPills}
      {downloadedSummaryLine}
    </div>
  );

  const listAwaitingFirstLoad =
    libraryTab !== "programs" &&
    loading &&
    pagedVisibleItems.length === 0 &&
    !showLibraryStoryPin;
  const listGate = useDelayedLoading(listAwaitingFirstLoad, loadAttempt);
  const retryLibrary = () => {
    setLoadAttempt((n) => n + 1);
    void load();
  };

  return (
    <>
    <div
      className={`mx-auto w-full max-w-6xl min-w-0 px-4 pb-24 sm:px-6 sm:pb-10 md:pb-10 [scrollbar-gutter:stable] max-md:px-0 ${
        detailId
          ? "pt-0 sm:pt-4"
          : "pt-3 sm:pt-4"
      }`}
    >
      <header
        className={`w-full min-w-0 max-md:px-4 ${
          detailId ? "max-md:p-0" : "max-md:pb-1 max-md:pt-2.5"
        }`}
      >
        <AppPrimaryTabsDesktop>
          <SegmentedPillTabs
            aria-label="Library section"
            value={libraryTab}
            onChange={(id) => goToLibraryTab(id)}
            className={HEADER_SECTION_TABS_TRACK}
            idleClassName={HEADER_SECTION_TABS_IDLE}
            selectedClassName={HEADER_SECTION_TABS_SELECTED}
            options={LIBRARY_MAIN_TABS.map((tab) => ({
              id: tab.id,
              label:
                tab.shortLabel === tab.label ? (
                  tab.label
                ) : (
                  <>
                    <span className="sm:hidden">{tab.shortLabel}</span>
                    <span className="hidden sm:inline">{tab.label}</span>
                  </>
                ),
            }))}
          />
        </AppPrimaryTabsDesktop>

        {detailId ? null : (
        <h1 className="sr-only">
          {libraryTab === "community"
            ? "Community"
            : libraryTab === "programs"
              ? exploringProgram
                ? exploringProgram.title
                : "Programs"
              : "Library"}
        </h1>
        )}

        {/* Mobile top block — section tabs in header from md+ (sidebar below). */}
        {detailId ? null : (
        <div className="flex flex-col gap-3.5 md:hidden">
          {libraryTab === "programs" && exploringProgram ? (
            <>
              <button
                type="button"
                onClick={closeProgram}
                className="cursor-pointer self-start pt-1 text-[13px] font-semibold text-muted"
              >
                ← All programs
              </button>
              <p className="font-display text-[clamp(1.375rem,5.5vw,1.625rem)] font-normal leading-[1.15] text-foreground">
                {exploringProgram.title}
              </p>
              {exploringProgram.description ? (
                <div className="flex flex-col gap-1">
                  <p
                    className={`text-[14px] leading-[1.55] text-muted ${
                      programDescExpanded ? "" : "line-clamp-4"
                    }`}
                  >
                    {exploringProgram.description}
                  </p>
                  <button
                    type="button"
                    onClick={() => setProgramDescExpanded((v) => !v)}
                    className="cursor-pointer self-start text-[13px] font-semibold text-accent-link"
                  >
                    {programDescExpanded ? "Show less" : "Read more"}
                  </button>
                </div>
              ) : null}
              <div className="flex items-center justify-between gap-3">
                <span className="text-[12px] text-muted">
                  {exploringProgram.days.length} lesson
                  {exploringProgram.days.length === 1 ? "" : "s"}
                </span>
                <Link
                  to="/meditate/create?step=shape&seed=program"
                  className="inline-flex h-10 shrink-0 items-center whitespace-nowrap rounded-full px-3.5 text-[14px] font-semibold text-on-accent shadow-sm"
                  style={makeItYourOwnStyle}
                >
                  ✦ Make it your own
                </Link>
              </div>
              {offline.enabled ? (
                <div className="flex flex-col gap-1.5">
                  <div className="flex gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    {downloadedFilterChip}
                  </div>
                  {downloadedSummaryLine}
                </div>
              ) : null}
            </>
          ) : null}
          {(libraryTab === "meditations" || libraryTab === "community")
            ? mobileSearchBlock
            : null}
        </div>
        )}

        {libraryTab === "programs" && exploringProgram ? (
          <div className="mt-5 hidden items-center justify-between gap-3 md:mt-2 md:flex">
            <p className="min-w-0 font-display text-2xl font-medium tracking-tight text-foreground sm:text-3xl">
              {exploringProgram.title}
            </p>
            <Link
              to="/meditate/create?step=shape&seed=program"
              className={`shrink-0 px-3 py-2.5 ${makeItYourOwnClassName}`}
              style={makeItYourOwnStyle}
            >
              <IconSparkles size={16} stroke={2} aria-hidden />
              Make it your own
            </Link>
          </div>
        ) : null}
        {!detailId &&
        (libraryTab === "meditations" ||
          libraryTab === "community" ||
          libraryTab === "programs") &&
        offline.enabled ? (
          <div className="mt-3 hidden w-full flex-col gap-1.5 md:mt-2 md:flex">
            <div className="flex flex-wrap items-center gap-2">
              {downloadedFilterChip}
            </div>
            {downloadedSummaryLine}
          </div>
        ) : null}
        {!detailId &&
        (libraryTab === "meditations" || libraryTab === "community") ? (
          <div className="mt-3 hidden w-full flex-wrap items-center gap-3 md:mt-2 md:flex">
            <div className="flex shrink-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setFavouritesOnly((v) => !v)}
                aria-pressed={favouritesOnly}
                className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold shadow-sm ${
                  favouritesOnly
                    ? "border-selected/60 bg-selected text-on-selected"
                    : "border-border bg-card text-foreground hover:border-accent/40"
                }`}
              >
                <IconHeart filled={favouritesOnly} />
                <span className="hidden sm:inline">Favourites</span>
              </button>
              {sortDropdown}
              <div ref={categoryDropdownRef} className="relative shrink-0">
                <button
                  type="button"
                  ref={categoryButtonRef}
                  aria-haspopup="listbox"
                  aria-expanded={categoryDropdownOpen}
                  onClick={() => setCategoryDropdownOpen((v) => !v)}
                  className="flex cursor-pointer items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-sm font-semibold text-foreground shadow-sm hover:border-accent/40"
                  style={
                    categoryButtonWidthPx
                      ? { width: `${categoryButtonWidthPx}px` }
                      : undefined
                  }
                >
                  <span className="min-w-0 flex-1 whitespace-nowrap overflow-hidden text-ellipsis">
                    {selectedCategoryLabel}
                  </span>
                  <SelectChevron open={categoryDropdownOpen} />
                </button>
                {categoryDropdownOpen ? (
                  <div
                    role="listbox"
                    aria-label="Filter category"
                    className="absolute left-0 z-20 mt-2 overflow-hidden rounded-xl border border-border bg-card shadow-lg"
                    style={
                      categoryMenuWidthPx
                        ? { width: `${categoryMenuWidthPx}px` }
                        : undefined
                    }
                  >
                    {categoryItems.map((it) => {
                      const selected = categoryFilter === it.value;
                      return (
                        <button
                          key={it.value}
                          type="button"
                          role="option"
                          aria-selected={selected}
                          onClick={() => {
                            setCategoryFilter(it.value);
                            setCategoryDropdownOpen(false);
                          }}
                          className={`w-full cursor-pointer px-3 py-2 text-left text-sm font-semibold text-foreground dark:text-foreground ${
                            selected ? "bg-selected/10 cursor-default" : "hover:bg-selected/10 bg-transparent"
                          }`}
                        >
                          {it.label}
                        </button>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            </div>
            {searchInput}
            <div className="ml-auto flex shrink-0 items-center gap-3">
              {layoutToggle}
              <PrimaryCreateButton
                to="/meditate/create"
                className="shrink-0 shadow-sm"
              >
                Create new
              </PrimaryCreateButton>
            </div>
          </div>
        ) : null}
      </header>

      {detailId ? (
        renderDetail()
      ) : (
      <>
      {libraryTab === "programs" ? (
        programsError && programs.length === 0 && programsReady ? (
          <p className="mt-3 w-full min-w-0 rounded-xl border border-border bg-card px-4 py-3 text-sm text-danger md:mt-2">
            {programsError}
          </p>
        ) : programsLoading && programs.length === 0 ? (
          <div className="mt-3 md:mt-2">
            {/* <p className="mt-3 text-sm text-muted md:mt-2">Loading programs…</p> */}
            <DelayedPlaceholder active onRetry={() => window.location.reload()}>
              <LibraryListPlaceholder mode="list" />
            </DelayedPlaceholder>
          </div>
        ) : programsReady && programs.length === 0 ? (
          <div className="mt-3 w-full min-w-0 rounded-2xl border border-border bg-card px-5 py-10 text-center md:mt-2 sm:px-10">
            <h2 className="font-display text-xl font-medium tracking-tight">
              Programs
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted">
              Curated programs will show up here once published from Admin →
              Programs.
            </p>
          </div>
        ) : (() => {
          const exploring = exploringProgramId
            ? programs.find((p) => p.id === exploringProgramId)
            : null;
          if (
            programPathKey &&
            programsReady &&
            !programsLoading &&
            !exploring
          ) {
            return (
              <div className="mt-10 w-full min-w-0 rounded-2xl border border-border bg-card px-5 py-10 text-center sm:px-10">
                <h2 className="font-display text-xl font-medium tracking-tight">
                  Program not found
                </h2>
                <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted">
                  This course isn&apos;t on the shelf (or the link is outdated).
                </p>
                <button
                  type="button"
                  onClick={closeProgram}
                  className="mt-5 cursor-pointer rounded-full accent-fill-gradient px-4 py-2 text-sm font-semibold text-on-accent"
                >
                  All programs
                </button>
              </div>
            );
          }
          if (programPathKey && !exploring) {
            return (
              <>
                {/* <p className="mt-10 text-sm text-muted">Loading programs…</p> */}
                <DelayedPlaceholder active onRetry={() => window.location.reload()}>
                  <LibraryListPlaceholder mode="list" count={3} />
                </DelayedPlaceholder>
              </>
            );
          }
          if (exploring) {
            return (
              <div className="mt-2 w-full min-w-0 max-md:mt-2 md:mt-8">
                <button
                  type="button"
                  onClick={closeProgram}
                  className="mb-4 hidden cursor-pointer items-center gap-1.5 text-sm font-semibold text-muted hover:text-foreground md:inline-flex"
                >
                  <span aria-hidden>←</span> All programs
                </button>
                {(exploring.description || exploring.days.length > 0) ? (
                  <header className="mb-6 hidden md:block">
                    {exploring.description ? (
                      <p className="w-full text-sm leading-relaxed text-muted sm:text-base">
                        {exploring.description}
                      </p>
                    ) : null}
                    <p
                      className={`${exploring.description ? "mt-2" : ""} text-xs text-muted`}
                    >
                      {exploring.days.length} lesson
                      {exploring.days.length === 1 ? "" : "s"}
                    </p>
                  </header>
                ) : null}
                {exploring.days.length === 0 ? (
                  <p className="px-4 text-sm text-muted md:px-0">No lessons ready yet.</p>
                ) : (
                  <ul className="mt-2 flex w-full min-w-0 max-w-full flex-col max-sm:gap-2.5 sm:max-md:gap-0 md:gap-3">
                    {exploring.days
                      .map((day) => libraryItemFromProgramDay(day, exploring))
                      .filter((row) => {
                        if (!downloadedOnly || !offline.enabled) return true;
                        const id = meditationOfflineId(row);
                        return Boolean(id && offline.meditation(id));
                      })
                      .map((row) => renderItem(row))}
                  </ul>
                )}
              </div>
            );
          }
          return (
            <ul className="mt-3 flex w-full min-w-0 max-w-full flex-col gap-3 px-4 md:mt-2 md:gap-4 md:px-0">
              {programs.map((program) => {
                const lessonCount = program.days.length;
                return (
                  <li
                    key={program.id}
                    className="flex w-full min-w-0 flex-col gap-2.5 rounded-[14px] border border-border bg-card p-3.5 md:flex-row md:items-start md:gap-4 md:rounded-2xl md:p-4 md:shadow-sm sm:md:gap-5 sm:md:p-5"
                  >
                    <div className="flex gap-3 md:contents">
                    <div
                      className="shrink-0 overflow-hidden rounded-[10px] bg-background md:rounded-xl"
                      style={{
                        width: isMobileLayout ? 72 : PROGRAM_COVER_EDGE_PX,
                        height: isMobileLayout ? 72 : PROGRAM_COVER_EDGE_PX,
                        minWidth: isMobileLayout ? 72 : PROGRAM_COVER_EDGE_PX,
                        minHeight: isMobileLayout ? 72 : PROGRAM_COVER_EDGE_PX,
                      }}
                      aria-hidden
                    >
                      {program.coverImageUrl ? (
                        <img
                          src={program.coverImageUrl}
                          alt=""
                          width={isMobileLayout ? 72 : PROGRAM_COVER_EDGE_PX}
                          height={isMobileLayout ? 72 : PROGRAM_COVER_EDGE_PX}
                          className="h-full w-full object-cover"
                          loading="eager"
                          decoding="async"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center">
                          <svg
                            viewBox="0 0 48 48"
                            className="h-10 w-10 text-muted/50"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.5"
                          >
                            <rect x="8" y="12" width="32" height="24" rx="3" />
                            <circle cx="18" cy="22" r="3" />
                            <path d="M8 30l8-6 6 4 10-8 8 6" />
                          </svg>
                        </div>
                      )}
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col gap-1 md:gap-0">
                      <h2 className="font-display text-[18px] font-normal leading-[1.25] tracking-tight text-foreground md:text-xl md:font-medium sm:md:text-2xl">
                        {program.title}
                      </h2>
                      <span className="text-[12px] text-muted md:hidden">
                        {lessonCount} lesson{lessonCount === 1 ? "" : "s"}
                      </span>
                      {program.description ? (
                        <p
                          className="line-clamp-3 text-[13px] leading-[1.5] text-muted md:mt-1.5 md:text-sm md:leading-5"
                          style={
                            isMobileLayout
                              ? undefined
                              : { minHeight: PROGRAM_DESC_BLOCK_MIN_PX }
                          }
                        >
                          {program.description}
                        </p>
                      ) : (
                        <p
                          className="mt-1.5 hidden text-sm leading-5 text-muted md:block"
                          style={{ minHeight: PROGRAM_DESC_BLOCK_MIN_PX }}
                        >
                          {lessonCount} lesson{lessonCount === 1 ? "" : "s"}
                          {lessonCount === 0 ? " · audio coming soon" : ""}
                        </p>
                      )}
                      <div className="mt-auto flex items-center gap-2 pt-1 md:flex-wrap md:gap-3 md:pt-3">
                        {program.description ? (
                          <span className="hidden text-xs text-muted md:inline">
                            {lessonCount} lesson
                            {lessonCount === 1 ? "" : "s"}
                          </span>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => openProgram(program)}
                          className="h-[38px] flex-1 cursor-pointer whitespace-nowrap rounded-full accent-fill-gradient px-2 text-[12px] font-semibold text-on-accent shadow-sm transition-opacity hover:opacity-90 hybrid:!bg-surface-2 hybrid:!text-foreground md:flex-none md:px-4 md:py-2 md:text-sm"
                        >
                          Explore course →
                        </button>
                        <Link
                          to="/meditate/create?step=shape&seed=program"
                          className={
                            isMobileLayout
                              ? "inline-flex h-[38px] flex-1 items-center justify-center whitespace-nowrap rounded-full border border-border bg-card px-2 text-[12px] font-semibold text-foreground"
                              : `px-4 py-2 ${makeItYourOwnClassName}`
                          }
                          style={isMobileLayout ? undefined : makeItYourOwnStyle}
                        >
                          {!isMobileLayout ? (
                            <IconSparkles size={16} stroke={2} aria-hidden />
                          ) : null}
                          Make it your own
                        </Link>
                      </div>
                    </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          );
        })()
      ) : error && pagedVisibleItems.length === 0 && !loading ? (
        <LoadError onRetry={retryLibrary} />
      ) : null}

      {error && pagedVisibleItems.length > 0 ? (
        <LoadError compact onRetry={retryLibrary} />
      ) : null}

      {libraryTab !== "programs" && listAwaitingFirstLoad ? (
        listGate.timedOut ? (
          <LoadError onRetry={retryLibrary} />
        ) : listGate.showPlaceholder ? (
          // <p className="mt-6 text-sm text-muted">Loading…</p>
          <LibraryListPlaceholder
            mode={!isMobileLayout && viewMode === "grid" ? "grid" : "list"}
          />
        ) : null
      ) : libraryTab !== "programs" &&
        pagedVisibleItems.length === 0 &&
        !showLibraryStoryPin ? (
        searchQuery.trim() ||
        (libraryTab === "community" && categoryFilter !== "all") ||
        favouritesOnly ||
        downloadedOnly ? (
          <EmptyState
            message={
              downloadedOnly && !searchQuery.trim() && !favouritesOnly
                ? "No downloaded meditations yet"
                : "Nothing matches these filters"
            }
            actionLabel="Clear filters"
            onAction={() => {
              setSearchQuery("");
              setFavouritesOnly(false);
              setDownloadedOnly(false);
              setCategoryFilter("all");
            }}
          />
        ) : (
          <EmptyState
            message={
              libraryTab === "community"
                ? "No community meditations yet"
                : "No meditations yet"
            }
            actionLabel={libraryTab === "community" ? undefined : "Create"}
            href={libraryTab === "community" ? undefined : "/meditate/create"}
          />
        )
      ) : libraryTab !== "programs" ? (
        <ul
          className={
            viewMode === "grid" && !isMobileLayout
              ? `${libraryTab === "community" ? "mt-4" : "mt-6"} flex w-full min-w-0 max-w-full flex-col gap-3 sm:grid sm:grid-cols-2 sm:gap-4 lg:grid-cols-3`
              : `${libraryTab === "community" ? "mt-4" : "mt-6"} flex w-full min-w-0 max-w-full flex-col max-md:mt-2 max-sm:gap-2.5 sm:max-md:gap-0 md:gap-3`
          }
        >
          {showLibraryStoryPin && storyPlacement ? (
            <li className="col-span-full list-none">
              <div className="md:hidden">
                <StoryPlacementCard
                  placement={storyPlacement}
                  firstName={storyFirstName}
                  variant="library"
                  compact
                />
              </div>
              <div className="hidden md:block">
                <StoryPlacementCard
                  placement={storyPlacement}
                  firstName={storyFirstName}
                  variant="library"
                />
              </div>
            </li>
          ) : null}
          {pagedVisibleItems.map((m, i) => {
            const rowKey = isPendingRow(m) ? m.pendingKey : m.sk || m.s3Key;
            const showDateMarkers = sortBy === "newest" || sortBy === "oldest";
            const marker = showDateMarkers
              ? libraryListDateMarker(m.createdAt)
              : null;
            const prev = i > 0 ? pagedVisibleItems[i - 1] : null;
            const prevMarker =
              prev && showDateMarkers
                ? libraryListDateMarker(prev.createdAt)
                : null;
            const insertMarker = Boolean(marker && marker.id !== prevMarker?.id);
            return (
              <Fragment key={rowKey}>
                {insertMarker && marker ? (
                  <li
                    className={`col-span-full list-none max-sm:px-3 sm:max-md:px-4 max-md:pb-1.5 max-md:pt-[18px] ${
                      i === 0 ? "" : "md:pt-2"
                    }`}
                  >
                    <h2 className="text-[11px] font-semibold uppercase tracking-[1.4px] text-accent-link md:text-xs md:tracking-wide md:text-muted">
                      {marker.label}
                    </h2>
                  </li>
                ) : null}
                {renderItem(m)}
              </Fragment>
            );
          })}
        </ul>
      ) : null}

      {pagination ? (
        <div className="mt-8 flex w-full flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={pagination.current <= 1}
            className="cursor-pointer rounded-full border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground shadow-sm transition-colors hover:border-accent/40 hover:bg-accent-soft/20 disabled:cursor-not-allowed disabled:opacity-50"
            aria-label="Previous page"
          >
            ←
          </button>

          {pagination.pages[0] && pagination.pages[0] > 1 ? (
            <>
              <button
                type="button"
                onClick={() => setPage(1)}
                className={`cursor-pointer rounded-full border px-4 py-2 text-sm font-semibold shadow-sm transition-colors ${
                  pagination.current === 1
                    ? "border-accent bg-accent-soft/30 text-foreground"
                    : "border-border bg-card text-foreground hover:border-accent/40 hover:bg-accent-soft/20"
                }`}
                aria-label="Page 1"
              >
                1
              </button>
              <span className="px-1 text-sm text-muted">…</span>
            </>
          ) : null}

          {pagination.pages.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPage(p)}
              className={`cursor-pointer rounded-full border px-4 py-2 text-sm font-semibold shadow-sm transition-colors ${
                pagination.current === p
                  ? "border-accent bg-accent-soft/30 text-foreground"
                  : "border-border bg-card text-foreground hover:border-accent/40 hover:bg-accent-soft/20"
              }`}
              aria-label={`Page ${p}`}
              aria-current={pagination.current === p ? "page" : undefined}
            >
              {p}
            </button>
          ))}

          {pagination.pages[pagination.pages.length - 1] &&
          pagination.pages[pagination.pages.length - 1] < pagination.totalPages ? (
            <>
              <span className="px-1 text-sm text-muted">…</span>
              <button
                type="button"
                onClick={() => setPage(pagination.totalPages)}
                className={`cursor-pointer rounded-full border px-4 py-2 text-sm font-semibold shadow-sm transition-colors ${
                  pagination.current === pagination.totalPages
                    ? "border-accent bg-accent-soft/30 text-foreground"
                    : "border-border bg-card text-foreground hover:border-accent/40 hover:bg-accent-soft/20"
                }`}
                aria-label={`Page ${pagination.totalPages}`}
              >
                {pagination.totalPages}
              </button>
            </>
          ) : null}

          <button
            type="button"
            onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
            disabled={pagination.current >= pagination.totalPages}
            className="cursor-pointer rounded-full border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground shadow-sm transition-colors hover:border-accent/40 hover:bg-accent-soft/20 disabled:cursor-not-allowed disabled:opacity-50"
            aria-label="Next page"
          >
            →
          </button>
        </div>
      ) : null}
      </>
      )}
    </div>

    {mobileFilterOpen ? (
      <div
        className="fixed inset-0 z-[60] flex items-end justify-center bg-overlay/45 p-4 backdrop-blur-[2px] sm:hidden"
        role="presentation"
        onClick={() => setMobileFilterOpen(false)}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="library-mobile-filter-title"
          className="max-h-[min(85vh,32rem)] w-full max-w-md overflow-y-auto rounded-2xl border border-border bg-card p-5 shadow-xl"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-start justify-between gap-3">
            <h2
              id="library-mobile-filter-title"
              className="font-display text-lg font-medium text-foreground"
            >
              Sort & filter
            </h2>
            <button
              type="button"
              onClick={() => setMobileFilterOpen(false)}
              className="cursor-pointer rounded-lg px-2 py-1 text-sm text-muted hover:bg-accent-soft/50 hover:text-foreground"
            >
              Done
            </button>
          </div>
          <section className="mt-5">
            <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted">
              Sort
            </h3>
            <div className="mt-2 flex flex-col gap-1" role="listbox" aria-label="Sort library">
              {sortItems.map((it) => {
                const selected = sortBy === it.value;
                return (
                  <button
                    key={it.value}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onClick={() => setSortBy(it.value)}
                    className={`w-full cursor-pointer rounded-xl px-3 py-2.5 text-left text-sm font-semibold ${
                      selected
                        ? "bg-selected/15 text-foreground"
                        : "text-muted hover:bg-accent-soft/40 hover:text-foreground"
                    }`}
                  >
                    {it.label}
                  </button>
                );
              })}
            </div>
          </section>
          <section className="mt-5">
            <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted">
              Category
            </h3>
            <div
              className="mt-2 flex flex-col gap-1"
              role="listbox"
              aria-label="Filter category"
            >
              {categoryItems.map((it) => {
                const selected = categoryFilter === it.value;
                return (
                  <button
                    key={it.value}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onClick={() => setCategoryFilter(it.value)}
                    className={`w-full cursor-pointer rounded-xl px-3 py-2.5 text-left text-sm font-semibold ${
                      selected
                        ? "bg-selected/15 text-foreground"
                        : "text-muted hover:bg-accent-soft/40 hover:text-foreground"
                    }`}
                  >
                    {it.label}
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    ) : null}

    <LibraryEditMixSidebar
      open={Boolean(mixEditor)}
      title={mixEditor?.title ?? "Background mix"}
      natureItems={mixNature}
      musicItems={mixMusic}
      drumsItems={mixDrums}
      noiseItems={mixNoise}
      compositionItems={mixCompositions}
      factoryMixes={mixFactoryMixes}
      factoryMixesLoading={mixFactoryLoading}
      error={mixError}
      initialMix={
        mixEditor
          ? mixValuesFromItem(mixEditor, "current")
          : {
              natureKey: "",
              musicKey: "",
              drumsKey: "",
              noiseKey: "",
              natureGain: 25,
              musicGain: 50,
              drumsGain: 40,
              noiseGain: 10,
              voiceFxDial: 100,
            }
      }
      resetMix={
        mixEditor
          ? mixValuesFromItem(
              mixEditor,
              libraryTab === "community" ? "publisher" : "created",
            )
          : {
              natureKey: "",
              musicKey: "",
              drumsKey: "",
              noiseKey: "",
              natureGain: 25,
              musicGain: 50,
              drumsGain: 40,
              noiseGain: 10,
              voiceFxDial: 100,
            }
      }
      stripPlayingMusicKey={
        mixEditor && nowPlaying?.s3Key === mixEditor.s3Key
          ? (nowPlaying.musicKey ?? null)
          : null
      }
      onLiveVolume={(channel, gain) => {
        if (!mixEditor || nowPlaying?.s3Key !== mixEditor.s3Key) return;
        bedVolumeApiRef.current?.setBedVolume(channel, gain);
      }}
      onLiveVoiceFx={(dial) => {
        if (!mixEditor || nowPlaying?.s3Key !== mixEditor.s3Key) return;
        bedVolumeApiRef.current?.setVoiceFxDial(dial);
      }}
      onPreview={applyMixPreview}
      onPersist={persistMix}
      onClose={closeMixEditor}
      closeRef={mixCloseRef}
    />

    {listenShareItem ? (
      <ListenShareSheet
        open
        item={listenShareItem}
        onClose={() => setListenShareItem(null)}
        onShared={(next) => {
          if (listenShareItem.sk) {
            applyListenShareUpdate(listenShareItem.sk, next);
          }
        }}
      />
    ) : null}

    <OfflineMeditationDownloadSheet
      open={Boolean(offlineConfirm)}
      title={offlineConfirm?.item.title ?? ""}
      soundscapeName={
        offlineConfirm
          ? offlineDownloadPropsFor(offlineConfirm.item)?.soundscapeName ?? null
          : null
      }
      sizeLabel={
        offlineConfirm
          ? offlineDownloadPropsFor(offlineConfirm.item)?.sizeLabel ?? "—"
          : "—"
      }
      busy={Boolean(
        offlineConfirm &&
          offlineBusyId === meditationOfflineId(offlineConfirm.item),
      )}
      mode={offlineConfirm?.mode ?? "download"}
      onConfirm={() => void confirmOfflineDownload()}
      onClose={() => {
        if (offlineBusyId) return;
        setOfflineConfirm(null);
      }}
    />

    {archiveConfirm ? (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-overlay/50 p-4">
        <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-5 text-sm text-foreground shadow-xl">
          <div className="text-base font-semibold">
            Archive meditation?
          </div>
          <div className="mt-2 text-sm text-muted">
            This will hide it from your Library list.
          </div>
          <div className="mt-2 text-sm text-muted">
            <span className="font-semibold text-foreground">“{archiveConfirm.title}”</span>
          </div>

          <div className="mt-4 flex justify-between gap-2">
            <button
              type="button"
              onClick={() => setArchiveConfirm(null)}
              className="cursor-pointer rounded-lg border border-border bg-background px-3 py-2 text-sm font-semibold hover:border-accent/40"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                const sk = archiveConfirm.sk;
                const item = items.find((x) => x.sk === sk);
                setArchiveConfirm(null);
                if (item) void setArchived(item, true);
                if (detailId) navigate(detailBackHref);
              }}
              className="cursor-pointer rounded-lg accent-fill-gradient px-3 py-2 text-sm font-semibold text-on-accent transition-opacity hover:opacity-90"
            >
              Archive
            </button>
          </div>
        </div>
      </div>
    ) : null}
    </>
  );
}
