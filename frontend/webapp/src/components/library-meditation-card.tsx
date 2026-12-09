import { Link, useNavigate } from "react-router-dom";
import * as Switch from "@radix-ui/react-switch";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ChatMarkdown } from "@/components/chat-markdown";
import { LibraryHowMadeModal } from "@/components/library-how-made-modal";
import {
  type LibraryMeditationItem,
  libraryMeditationCategoryLabel,
} from "@/lib/medimade-api";
import { parseMeditationCreationProvenance } from "@/lib/meditation-creation-provenance";
import {
  MEDITATION_TYPE_PILL_CLASS,
  meditationTypePillColors,
  meditationTypePillSurfaceFromDom,
  type MeditationTypePillSurface,
} from "@/lib/meditation-type-pill";
import { type PendingLibraryGeneration } from "@/lib/pending-library-generations";
import { stripPauseMarkers } from "@/lib/meditation-analytics";
import {
  CoverArtThumb,
  TypewriterReveal,
  meditationSessionDurationSeconds,
} from "@consciously/common";
import { BookOpen, SquarePen } from "lucide-react";
import { isLocalDevHost } from "@/lib/dev-ui-settings";
import { CardActionsMenuSurface } from "@/components/card-actions-menu-surface";
import { HomePinMenuItem } from "@/components/home-pin-menu-item";
import {
  isMeditationPinned,
  tryPinHomeOrToast,
  unpinMeditation,
} from "@/lib/home-pins";
import { firstVisionArtworkForLifeArea } from "@/lib/story-slideshow";

function isPendingMetaReady(raw: string | null | undefined): boolean {
  const t = (raw ?? "").trim();
  if (!t) return false;
  const lower = t.toLowerCase();
  return (
    lower !== "generating meditation…" &&
    lower !== "generating meditation..."
  );
}

export type SpeechifyEmotionPlayback = "neutral" | "warm" | "calm";

/** Exactly 3 rows of text-sm / leading-5 (line-height 1.25rem × 3). */
const DESC_BLOCK_MIN_PX = 60;
/** text-lg / leading-snug — one title line (covers never grow with wrapped titles). */
const TITLE_LINE_PX = 25;
/** Meta row with speaker avatar (h-4) + name · date · time. */
const META_LINE_PX = 20;
/**
 * List cover edge: 1 title row + 3 desc rows + meta (desktop; pill sits on title row).
 * Title wrap / show-more must not change this.
 */
const LIST_COVER_EDGE_DESKTOP_PX =
  TITLE_LINE_PX + 4 + DESC_BLOCK_MIN_PX + 8 + META_LINE_PX;

function SpeakerMetaAvatar({
  src,
  label,
}: {
  src?: string | null;
  label: string;
}) {
  const url = typeof src === "string" ? src.trim() : "";
  return (
    <span
      aria-hidden
      title={label}
      className="relative inline-block h-4 w-4 shrink-0 overflow-hidden rounded-full bg-muted/40"
    >
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt=""
          className="absolute inset-0 h-full w-full object-cover"
        />
      ) : null}
    </span>
  );
}

function buildSpeakerDateTimeMetaBits(opts: {
  speakerName?: string | null;
  speakerPortraitUrl?: string | null;
  createdAt?: string | null;
  hideDateLine?: boolean;
}): ReactNode[] {
  const speakerLabel = opts.speakerName?.trim() || "";
  const createdAt = opts.createdAt ?? null;
  const dateOnly = opts.hideDateLine ? "" : formatDateOnly(createdAt);
  const timeOnly = opts.hideDateLine ? "" : formatTimeOnly(createdAt);
  const bits: ReactNode[] = [];
  if (speakerLabel) {
    bits.push(
      <span key="speaker" className="inline-flex min-w-0 items-center gap-1.5">
        <SpeakerMetaAvatar
          src={opts.speakerPortraitUrl}
          label={speakerLabel}
        />
        <span className="truncate">{speakerLabel}</span>
      </span>,
    );
  }
  if (dateOnly) bits.push(<span key="date">{dateOnly}</span>);
  if (timeOnly) bits.push(<span key="time">{timeOnly}</span>);
  return bits;
}
/** Mobile adds type pill under title + play control in the text column. */
const LIST_COVER_EDGE_MOBILE_PX =
  TITLE_LINE_PX +
  8 +
  18 + // pill mt-2 + pill
  4 +
  DESC_BLOCK_MIN_PX +
  12 +
  38 + // play mt-3 + button
  8 +
  META_LINE_PX;

function LibraryCardDescription({
  text,
  expanded,
  onExpandedChange,
}: {
  text: string;
  expanded: boolean;
  onExpandedChange: (next: boolean) => void;
}) {
  const ref = useRef<HTMLParagraphElement | null>(null);
  const [overflows, setOverflows] = useState(false);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () => {
      if (expanded) return;
      setOverflows(el.scrollHeight > el.clientHeight + 1);
    };
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [text, expanded]);

  return (
    <div className="mt-1">
      <p
        ref={ref}
        className={`text-sm leading-5 text-muted ${
          expanded ? "" : "line-clamp-3"
        }`}
        style={{ minHeight: DESC_BLOCK_MIN_PX }}
      >
        {text}
      </p>
      {overflows || expanded ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onExpandedChange(!expanded);
          }}
          className="mt-0.5 cursor-pointer text-xs font-semibold text-muted underline-offset-2 hover:text-foreground hover:underline"
        >
          {expanded ? "Show less" : "Show more"}
        </button>
      ) : null}
    </div>
  );
}

function MeditationTypePill({
  label,
  className = "",
}: {
  label: string;
  className?: string;
}) {
  const [surface, setSurface] = useState<MeditationTypePillSurface>("light");
  useEffect(() => {
    const apply = () => setSurface(meditationTypePillSurfaceFromDom());
    apply();
    const root = document.documentElement;
    const obs = new MutationObserver(apply);
    obs.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => obs.disconnect();
  }, []);
  const colors = meditationTypePillColors(label, surface);
  return (
    <span
      className={`${MEDITATION_TYPE_PILL_CLASS} ${className}`}
      style={{ backgroundColor: colors.bg, color: colors.fg }}
    >
      {label}
    </span>
  );
}

function IconDotsHorizontal({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="currentColor"
      aria-hidden
    >
      <circle cx="4" cy="12" r="2.15" />
      <circle cx="12" cy="12" r="2.15" />
      <circle cx="20" cy="12" r="2.15" />
    </svg>
  );
}

export function formatAudioClock(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function formatDuration(seconds: number | null): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) {
    return "—";
  }
  const m = Math.floor(seconds / 60);
  const s = Math.max(0, Math.floor(seconds % 60));
  return `${m}m ${s}s`;
}

/** Fields needed to show full listen length (voice + lead-in + fade-out). */
export type LibraryDurationFields = {
  durationSeconds?: number | null;
  liveMix?: boolean | null;
  leadInSeconds?: number | null;
  fadeOut?: boolean | null;
  backgroundNatureKey?: string | null;
  backgroundMusicKey?: string | null;
  backgroundDrumsKey?: string | null;
  backgroundNoiseKey?: string | null;
};

/** Same seconds the Library card + audio strip use (includes bed fade-out). */
export function libraryMeditationDisplaySeconds(
  m: LibraryDurationFields,
): number | null {
  return meditationSessionDurationSeconds({
    voiceSeconds: m.durationSeconds,
    liveMix: m.liveMix,
    leadInSeconds: m.leadInSeconds,
    fadeOut: m.fadeOut,
    backgroundNatureKey: m.backgroundNatureKey,
    backgroundMusicKey: m.backgroundMusicKey,
    backgroundDrumsKey: m.backgroundDrumsKey,
    backgroundNoiseKey: m.backgroundNoiseKey,
  });
}

/** Formatted full listen length — use everywhere a meditation length is shown. */
export function formatLibraryMeditationDuration(
  m: LibraryDurationFields,
): string {
  return formatDuration(libraryMeditationDisplaySeconds(m));
}

export function formatWhen(iso: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    });
  } catch {
    return iso;
  }
}

export function formatDateOnly(iso: string | null): string | null {
  if (!iso) return null;
  try {
    return new Date(iso).toLocaleDateString(undefined, { dateStyle: "medium" });
  } catch {
    return iso;
  }
}

export function formatTimeOnly(iso: string | null): string | null {
  if (!iso) return null;
  try {
    return new Date(iso).toLocaleTimeString(undefined, { timeStyle: "short" });
  } catch {
    return null;
  }
}

export function IconMixer({ className }: { className?: string }) {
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
      <path d="M4 21V10M4 6V3M12 21v-7M12 8V3M20 21v-5M20 10V3" />
      <circle cx="4" cy="8" r="2.2" fill="currentColor" stroke="none" />
      <circle cx="12" cy="10" r="2.2" fill="currentColor" stroke="none" />
      <circle cx="20" cy="12" r="2.2" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function IconHeart({
  filled,
  className,
  strokeWidth = 2,
}: {
  filled: boolean;
  className?: string;
  strokeWidth?: number;
}) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path
        d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 0 0 0-7.78z"
        fill={filled ? "currentColor" : "none"}
      />
    </svg>
  );
}

export type PendingLibraryMeditationItem = {
  kind: "pending";
  pendingKey: string;
  jobId: string;
  title: string;
  description: string | null;
  createdAt: string;
  meditationStyle: string | null;
  speakerName: string | null;
  speakerModelId: string | null;
  /** CDN portrait for the speaker (meta row). */
  speakerPortraitUrl?: string | null;
  status: "pending" | "running" | "failed";
  error: string | null;
};

export type LibraryMeditationRow =
  | LibraryMeditationItem
  | PendingLibraryMeditationItem;

export function isPendingRow(
  x: LibraryMeditationRow,
): x is PendingLibraryMeditationItem {
  return (x as PendingLibraryMeditationItem).kind === "pending";
}

export function pendingGenerationToRow(
  p: PendingLibraryGeneration,
): PendingLibraryMeditationItem {
  return {
    kind: "pending",
    pendingKey: `pending:${p.jobId}`,
    jobId: p.jobId,
    title: p.title,
    description: p.description ?? null,
    createdAt: p.createdAt,
    meditationStyle: p.meditationStyle ?? null,
    speakerName: p.speakerName ?? null,
    speakerModelId: p.speakerModelId ?? null,
    speakerPortraitUrl: p.speakerPortraitUrl ?? null,
    status: p.status ?? "pending",
    error: p.error ?? null,
  };
}

export type LibraryMeditationCardProps = {
  item: LibraryMeditationRow;
  viewMode: "list" | "grid";
  hideOwnerActions?: boolean;
  /** Community tab hides stars entirely; program shelf shows disabled stars. */
  showRating?: boolean;
  ratingDisabled?: boolean;
  /** Hide the date · speaker footer (program lesson rows). */
  hideDateLine?: boolean;
  allowShare?: boolean;
  alwaysShowRowChrome?: boolean;
  isSelected?: boolean;
  isPlaying?: boolean;
  playingTimeSeconds?: number;
  onPlay?: () => void;
  onTogglePlay?: () => void;
  scriptExpanded?: boolean;
  onToggleScript?: () => void;
  mobileOpen?: boolean;
  onToggleMobile?: () => void;
  ratingBusy?: boolean;
  favouriteBusy?: boolean;
  archiveBusy?: boolean;
  onRating?: (rating: number | null) => void;
  onFavourite?: (favourite: boolean) => void;
  onArchive?: () => void;
  onPublicChange?: (isPublic: boolean) => void;
  /** Admin: pin/unpin as a /listen marketing example (not SPA Community Public). */
  isListenExample?: boolean;
  onListenExampleChange?: (asExample: boolean) => void;
  listenExampleBusy?: boolean;
  onOpenMix?: (anchorEl: HTMLElement) => void;
  mixEditorSk?: string | null;
  onCloseMix?: () => void;
  shareCopiedId?: string | null;
  onShare?: () => void;
  onRemovePending?: (jobId: string) => void;
  itemRef?: (el: HTMLLIElement | null) => void;
  devOverlay?: ReactNode;
  /** Localhost libraryDevFlyout — regenerate cover / re-derive metadata. */
  onDevRegenCover?: () => void;
  onDevRederiveTitle?: () => void;
  devRefreshBusy?: "cover" | "metadata" | null;
  /** Dev: selected Speechify emotion stem (neutral = default dry/wet). */
  speechifyEmotion?: SpeechifyEmotionPlayback;
  onSpeechifyEmotionChange?: (emotion: SpeechifyEmotionPlayback) => void;
  /** Reflect → new journal entry linked to this meditation. */
  onReflect?: () => void;
  /** Journal entries attached to this meditation, reflections included. */
  reflectionCount?: number;
  /** Meditation detail page (`/meditate/library/:id`). Card body taps open it. */
  detailHref?: string;
  /** Runs just before navigating to the detail page (e.g. remember scroll). */
  onOpenDetail?: () => void;
  /** Native offline download — omit on web. */
  offlineDownload?: {
    downloaded: boolean;
    stale?: boolean;
    soundscapeName?: string | null;
    sizeLabel?: string;
    busy?: boolean;
    onDownload: () => void;
    onRemove: () => void;
    onUpdate?: () => void;
  } | null;
  /** Native offline: grey out when the device is offline and this row isn't downloaded. */
  offlineUnavailable?: boolean;
};

export function LibraryMeditationCard({
  item,
  viewMode,
  hideOwnerActions = false,
  showRating = true,
  ratingDisabled = false,
  hideDateLine = false,
  allowShare = false,
  alwaysShowRowChrome = false,
  isSelected = false,
  isPlaying = false,
  playingTimeSeconds = 0,
  onPlay,
  onTogglePlay,
  scriptExpanded = false,
  onToggleScript,
  mobileOpen: _mobileOpen = false,
  onToggleMobile: _onToggleMobile,
  ratingBusy = false,
  favouriteBusy = false,
  archiveBusy = false,
  onRating,
  onFavourite,
  onArchive,
  onPublicChange,
  isListenExample = false,
  onListenExampleChange,
  listenExampleBusy = false,
  onOpenMix,
  mixEditorSk = null,
  onCloseMix,
  shareCopiedId = null,
  onShare,
  onRemovePending,
  onReflect,
  reflectionCount = 0,
  detailHref,
  onOpenDetail,
  itemRef,
  devOverlay,
  onDevRegenCover,
  onDevRederiveTitle,
  devRefreshBusy = null,
  speechifyEmotion = "neutral",
  onSpeechifyEmotionChange,
  offlineDownload = null,
  offlineUnavailable = false,
}: LibraryMeditationCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [howMadeOpen, setHowMadeOpen] = useState(false);
  const [descExpanded, setDescExpanded] = useState(false);
  const navigate = useNavigate();
  const menuRef = useRef<HTMLDivElement | null>(null);
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);
  /** Phone footer ⋯ — same menu state, its own anchor. */
  const mobileMenuRef = useRef<HTMLDivElement | null>(null);
  const mobileMenuButtonRef = useRef<HTMLButtonElement | null>(null);

  // Outside / Escape for the ⋯ menu are handled by CardActionsMenuSurface.

  if (isPendingRow(item)) {
    const isFailed = item.status === "failed";
    const titleReady = isPendingMetaReady(item.title);
    const descReady = isPendingMetaReady(item.description);
    const coverEdge = LIST_COVER_EDGE_DESKTOP_PX;
    const spinner = (
      <svg
        className="h-5 w-5 animate-spin"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        aria-hidden
      >
        <path d="M21 12a9 9 0 1 1-2.64-6.36" />
      </svg>
    );
    const failIcon = (
      <svg
        className="h-5 w-5"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
        <path d="M12 9v4" />
        <path d="M12 17h.01" />
      </svg>
    );
    const coverSlot = isFailed ? (
      <CoverArtThumb src={null} alt="" edgePx={coverEdge} className="self-start" />
    ) : (
      <div
        aria-hidden
        className="mm-skeleton shrink-0 self-start rounded-xl"
        style={{
          width: coverEdge,
          height: coverEdge,
          minWidth: coverEdge,
          minHeight: coverEdge,
        }}
      />
    );
    const titleSlot =
      titleReady ? (
        <TypewriterReveal
          as="h2"
          text={item.title.trim()}
          className="font-display text-lg font-medium leading-snug"
          charMs={32}
          maxMs={1200}
        />
      ) : isFailed ? (
        <h2 className="font-display text-lg font-medium leading-snug">
          Generation failed
        </h2>
      ) : (
        <div
          aria-hidden
          className="mm-skeleton h-5 w-[72%] max-w-[16rem] rounded-md"
        />
      );
    const descSlot = descReady ? (
      <TypewriterReveal
        as="p"
        text={(item.description ?? "").trim()}
        className="text-sm leading-5 text-muted"
        style={{ minHeight: DESC_BLOCK_MIN_PX }}
        charMs={18}
        maxMs={1600}
      />
    ) : isFailed ? (
      <div style={{ minHeight: DESC_BLOCK_MIN_PX }} />
    ) : (
      <div className="space-y-2" style={{ minHeight: DESC_BLOCK_MIN_PX }} aria-hidden>
        <div className="mm-skeleton h-3.5 w-full max-w-md rounded-md" />
        <div className="mm-skeleton h-3.5 w-[82%] max-w-sm rounded-md" />
      </div>
    );
    return (
      <li
        ref={itemRef}
        aria-busy={!isFailed}
        aria-label={
          isFailed
            ? "Generation failed"
            : titleReady
              ? `Generating ${item.title}`
              : "Generating meditation"
        }
        className={`relative min-w-0 overflow-hidden rounded-[6px] border p-4 shadow-sm ${
          isFailed
            ? "border-danger/35 bg-danger/5"
            : "border-accent/35 bg-accent-soft/20"
        }`}
      >
        {!isFailed ? (
          <>
            <div
              aria-hidden
              className="pointer-events-none absolute left-0 top-0 h-1 w-full bg-accent/10"
            >
              <div className="mm-indeterminate-bar h-full w-1/3 bg-accent/60" />
            </div>
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 animate-pulse bg-accent-soft/30"
            />
          </>
        ) : null}
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 flex-1 items-start gap-3.5">
            {coverSlot}
            <div
              className="flex min-w-0 flex-1 flex-col"
              style={{ minHeight: coverEdge }}
            >
              {titleSlot}
              <div className="mt-1">{descSlot}</div>
              {isFailed ? (
                <p className="mt-2 text-sm text-danger">
                  {item.error ?? "Generation failed."}
                </p>
              ) : null}
              {(() => {
                const pendingMeta = buildSpeakerDateTimeMetaBits({
                  speakerName: item.speakerName,
                  speakerPortraitUrl: item.speakerPortraitUrl,
                  createdAt: item.createdAt,
                });
                if (pendingMeta.length === 0) return null;
                return (
                  <p className="mt-auto pt-2 inline-flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                    {pendingMeta.map((bit, i) => (
                      <span key={i} className="inline-flex items-center gap-x-2">
                        {i > 0 ? <span aria-hidden>·</span> : null}
                        {bit}
                      </span>
                    ))}
                  </p>
                );
              })()}
            </div>
          </div>
          <div className="flex flex-shrink-0 items-center gap-2">
            <div
              className={`flex h-11 w-11 items-center justify-center rounded-full ${
                isFailed
                  ? "bg-danger/10 text-danger"
                  : "bg-selected/10 text-selected"
              }`}
              aria-label={isFailed ? "Generation failed" : "Generating"}
              title={isFailed ? "Generation failed" : "Generating"}
            >
              {isFailed ? failIcon : spinner}
            </div>
            {onRemovePending ? (
              <button
                type="button"
                onClick={() => onRemovePending(item.jobId)}
                className="cursor-pointer rounded-full border border-border bg-background px-3 py-2 text-xs font-semibold text-foreground transition-colors hover:border-accent/35 hover:bg-accent-soft/20"
              >
                Remove
              </button>
            ) : null}
          </div>
        </div>
      </li>
    );
  }

  const m = item;

  if (m.isDraft === true) {
    const href =
      m.sk != null
        ? `/meditate/create?draftSk=${encodeURIComponent(m.sk)}`
        : "/meditate/create";
    const continueBtn = (
      <Link
        to={href}
        className="inline-flex shrink-0 items-center justify-center rounded-full accent-fill-gradient px-4 py-2.5 text-sm font-semibold text-on-accent transition-opacity hover:opacity-90"
      >
        Continue
      </Link>
    );
    if (viewMode === "grid") {
      return (
        <li
          ref={itemRef}
          className="group relative flex min-w-0 flex-col overflow-hidden rounded-[6px] border border-border bg-card p-5 shadow-sm"
        >
          <p className="text-xs font-medium uppercase tracking-wide text-muted">
            Draft
          </p>
          <h2 className="font-display mt-2 text-lg font-medium leading-snug">
            {m.title}
          </h2>
          <p className="mt-1 text-sm text-muted">
            {m.meditationStyle?.trim() ? m.meditationStyle : "—"}
          </p>
          <p className="mt-3 text-xs text-muted">{formatWhen(m.createdAt)}</p>
          <div className="mt-auto pt-4">{continueBtn}</div>
        </li>
      );
    }
    return (
      <li
        ref={itemRef}
        className="group relative min-w-0 overflow-hidden rounded-[6px] border border-border bg-card p-4"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 flex-1">
            <span className="inline-block rounded-[10px] border border-border bg-background px-[9px] py-[3px] text-[10px] font-medium uppercase tracking-[0.06em] text-muted">
              Draft
            </span>
            <h2 className="font-display mt-2 text-lg font-medium leading-snug">
              {m.title}
            </h2>
            <p className="mt-1 text-sm text-muted">
              {m.meditationStyle?.trim()
                ? m.meditationStyle
                : "Style not set yet"}
            </p>
            <p className="mt-2 text-xs text-muted">
              Saved {formatWhen(m.createdAt)}
            </p>
          </div>
          {continueBtn}
        </div>
      </li>
    );
  }

  const open = scriptExpanded;
  const styleLine = libraryMeditationCategoryLabel(m);
  const lengthLine = formatLibraryMeditationDuration(m);

  const stars = showRating ? (
    <div className="flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((star) => (
        <button
          key={star}
          type="button"
          disabled={!m.sk || ratingBusy || ratingDisabled}
          onClick={(e) => {
            e.stopPropagation();
            onRating?.(m.rating === star ? null : star);
          }}
          className={`rounded px-0.5 text-[11px] leading-none sm:text-[13px] ${
            m.rating != null && star <= m.rating
              ? "text-star-filled"
              : "text-star-idle"
          } ${!m.sk || ratingDisabled ? "cursor-not-allowed opacity-40" : ""}`}
          title={
            ratingDisabled
              ? "Ratings aren’t available on program classes"
              : m.sk
                ? undefined
                : "Ratings need a catalogued row (generated after metadata deploy)"
          }
        >
          ★
        </button>
      ))}
    </div>
  ) : null;

  const favouriteDisabled = !m.sk || favouriteBusy;
  const canEditMix = m.liveMix === true && Boolean(m.sk) && !m.isDraft;
  const archiveDisabled = !m.sk || archiveBusy || ratingBusy || favouriteBusy;
  const publicDisabled = !m.sk;
  const shareId = isPendingRow(item)
    ? ""
    : hideOwnerActions
      ? m.id?.trim() || m.sk?.trim() || ""
      : m.sk?.trim() || m.id?.trim() || "";
  const canShare = Boolean(allowShare && onShare && shareId);
  const canFavourite = !hideOwnerActions && Boolean(onFavourite);
  const canArchive = !hideOwnerActions && Boolean(onArchive);
  const canPublic =
    !hideOwnerActions && Boolean(m.sk) && !m.isDraft && Boolean(onPublicChange);
  const canListenExample =
    !hideOwnerActions &&
    Boolean(m.sk) &&
    !m.isDraft &&
    Boolean(onListenExampleChange);
  const canScript = Boolean(m.scriptText && m.sk != null && onToggleScript);
  const canHowMade = !isPendingRow(item) && !hideOwnerActions;
  const canDevRefresh =
    !hideOwnerActions &&
    !isPendingRow(item) &&
    Boolean(m.sk) &&
    (Boolean(onDevRegenCover) || Boolean(onDevRederiveTitle));
  const emotionStems =
    !isPendingRow(item) && !hideOwnerActions
      ? item.speechifyEmotionStems
      : null;
  const canSpeechifyEmotion =
    isLocalDevHost() &&
    Boolean(onSpeechifyEmotionChange) &&
    Boolean(emotionStems?.warm || emotionStems?.calm);
  const howMadeProvenance = !isPendingRow(item)
    ? parseMeditationCreationProvenance(item.creationProvenance) ??
      item.creationProvenance ??
      null
    : null;
  const canOffline = Boolean(offlineDownload && m.audioUrl);
  const hasMenuItems =
    canFavourite ||
    (canEditMix && Boolean(onOpenMix)) ||
    canPublic ||
    canListenExample ||
    canArchive ||
    canShare ||
    canScript ||
    canHowMade ||
    canOffline ||
    canDevRefresh ||
    canSpeechifyEmotion ||
    Boolean(m.s3Key);

  const playButtonClass = alwaysShowRowChrome
    ? "flex h-[38px] w-[38px] shrink-0 cursor-pointer items-center justify-center rounded-full accent-fill-gradient text-on-accent opacity-100 pointer-events-auto transition-opacity sm:h-11 sm:w-11"
    : "flex h-[38px] w-[38px] shrink-0 cursor-pointer items-center justify-center rounded-full accent-fill-gradient text-on-accent opacity-100 pointer-events-auto transition-opacity sm:h-11 sm:w-11 sm:opacity-0 sm:pointer-events-none sm:group-hover:opacity-100 sm:group-hover:pointer-events-auto sm:group-focus-within:opacity-100 sm:group-focus-within:pointer-events-auto";

  const playButton = (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        if (isPlaying || isSelected) onTogglePlay?.();
        else onPlay?.();
      }}
      className={
        isPlaying
          ? "flex h-[38px] w-[38px] shrink-0 cursor-pointer items-center justify-center rounded-full accent-fill-gradient text-on-accent sm:h-11 sm:w-11"
          : playButtonClass
      }
      aria-label={isPlaying ? "Pause" : "Play"}
    >
      <svg
        viewBox="0 0 24 24"
        width="22"
        height="22"
        fill="currentColor"
        aria-hidden
      >
        {isPlaying ? (
          <path d="M6 5h4v14H6V5zm8 0h4v14h-4V5z" />
        ) : (
          <path d="M8 5v14l11-7L8 5z" />
        )}
      </svg>
    </button>
  );

  /** Play/pause centered on cover (list + grid). Clock sits under the button while playing. */
  function coverWithPlay(opts: {
    edgePx?: number;
    size?: "card";
    className?: string;
  }) {
    const edge =
      opts.edgePx != null && opts.edgePx > 0
        ? Math.round(opts.edgePx)
        : opts.size === "card"
          ? 113
          : LIST_COVER_EDGE_DESKTOP_PX;
    return (
      <span
        className={`relative block shrink-0 self-start ${opts.className ?? ""}`}
        style={{ width: edge, height: edge }}
      >
        <CoverArtThumb
          src={
            firstVisionArtworkForLifeArea(m.lifeAreaId) || m.coverImageUrl
          }
          alt=""
          edgePx={edge}
          className="!mb-0"
        />
        <span className="pointer-events-auto absolute left-1/2 top-1/2 z-[1] -translate-x-1/2 -translate-y-1/2">
          {isPlaying ? (
            <span className="absolute bottom-full left-1/2 mb-1 -translate-x-1/2 rounded-full bg-black/45 px-1.5 py-0.5 tabular-nums text-[10px] font-semibold text-white">
              {formatAudioClock(playingTimeSeconds)}
            </span>
          ) : null}
          {playButton}
        </span>
      </span>
    );
  }

  // Responsive row: ≥48px on the mobile sheet, compact on the desktop flyout.
  const menuItemClass =
    "flex w-full min-h-12 cursor-pointer items-center gap-2.5 px-4 py-3 text-left text-[15px] text-foreground hover:bg-background disabled:cursor-not-allowed disabled:opacity-40 sm:min-h-0 sm:gap-2 sm:px-3 sm:py-2 sm:text-sm";
  const menuSwitchRowClass =
    "flex min-h-12 items-center justify-between gap-3 px-4 py-3 sm:min-h-0 sm:px-3 sm:py-2";

  const mixAnchorEl = () =>
    menuButtonRef.current ?? mobileMenuButtonRef.current;

  const menuItems = (
    <>
      {canFavourite ? (
        <button
          type="button"
          role="menuitem"
          disabled={favouriteDisabled}
          onClick={() => {
            onFavourite?.(!m.favourite);
            setMenuOpen(false);
          }}
          className={menuItemClass}
        >
          <IconHeart
            filled={m.favourite}
            strokeWidth={2.5}
            className="h-4 w-4"
          />
          <span>{m.favourite ? "Unfavourite" : "Favourite"}</span>
        </button>
      ) : null}
      {canEditMix && onOpenMix ? (
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            const anchor = mixAnchorEl();
            setMenuOpen(false);
            if (!anchor) return;
            if (mixEditorSk === m.sk) {
              onCloseMix?.();
              return;
            }
            onOpenMix(anchor);
          }}
          className={menuItemClass}
        >
          <IconMixer className="h-4 w-4" />
          <span>{mixEditorSk === m.sk ? "Close mix" : "Edit mix"}</span>
        </button>
      ) : null}
      {canScript ? (
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onToggleScript?.();
            setMenuOpen(false);
          }}
          className={menuItemClass}
        >
          {open ? "Hide script" : "Show script"}
        </button>
      ) : null}
      {canHowMade ? (
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            setHowMadeOpen(true);
            setMenuOpen(false);
          }}
          className={menuItemClass}
        >
          How this was made
        </button>
      ) : null}
      {canOffline && offlineDownload ? (
        <button
          type="button"
          role="menuitem"
          disabled={offlineDownload.busy}
          onClick={() => {
            if (offlineDownload.downloaded && offlineDownload.stale) {
              if (offlineDownload.onUpdate) offlineDownload.onUpdate();
              else offlineDownload.onDownload();
            } else if (offlineDownload.downloaded) {
              offlineDownload.onRemove();
            } else {
              offlineDownload.onDownload();
            }
            setMenuOpen(false);
          }}
          className={menuItemClass}
        >
          {offlineDownload.downloaded && offlineDownload.stale
            ? "Update download"
            : offlineDownload.downloaded
              ? "Remove download"
              : "Download"}
        </button>
      ) : null}
      {onDevRegenCover ? (
        <button
          type="button"
          role="menuitem"
          disabled={devRefreshBusy != null}
          onClick={() => {
            onDevRegenCover();
            setMenuOpen(false);
          }}
          className={menuItemClass}
        >
          {devRefreshBusy === "cover"
            ? "Regenerating artwork…"
            : "Regenerate artwork"}
        </button>
      ) : null}
      {onDevRederiveTitle ? (
        <button
          type="button"
          role="menuitem"
          disabled={devRefreshBusy != null}
          onClick={() => {
            onDevRederiveTitle();
            setMenuOpen(false);
          }}
          className={menuItemClass}
        >
          {devRefreshBusy === "metadata"
            ? "Re-deriving title…"
            : "Re-derive title"}
        </button>
      ) : null}
      {canSpeechifyEmotion ? (
        <>
          <div
            role="separator"
            className="my-1 border-t border-border"
            aria-hidden
          />
          <div className="px-4 py-1 text-[10px] font-semibold uppercase tracking-wide text-muted sm:px-3">
            Dev · emotion
          </div>
          {(
            [
              ["neutral", "Neutral"],
              ["warm", "Warm"],
              ["calm", "Calm"],
            ] as const
          ).map(([value, label]) => {
            const available =
              value === "neutral" || Boolean(emotionStems?.[value]);
            const selected = speechifyEmotion === value;
            return (
              <button
                key={value}
                type="button"
                role="menuitemradio"
                aria-checked={selected}
                disabled={!available}
                onClick={() => {
                  onSpeechifyEmotionChange?.(value);
                  setMenuOpen(false);
                }}
                className={menuItemClass}
              >
                <span className="w-3 tabular-nums text-accent-link">
                  {selected ? "✓" : ""}
                </span>
                <span>{label}</span>
              </button>
            );
          })}
        </>
      ) : null}
      {canShare ? (
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onShare?.();
            setMenuOpen(false);
          }}
          className={menuItemClass}
        >
          {shareCopiedId === shareId ? "Copied!" : "Share"}
        </button>
      ) : null}
      {canPublic ? (
        <div
          role="menuitem"
          className={menuSwitchRowClass}
          onClick={(e) => e.stopPropagation()}
        >
          <span
            className={`text-[15px] sm:text-sm ${
              m.isPublic === true ? "text-accent-link" : "text-foreground"
            }`}
          >
            Public
          </span>
          <Switch.Root
            checked={m.isPublic === true}
            onCheckedChange={(v) => onPublicChange?.(Boolean(v))}
            disabled={publicDisabled}
            aria-label={
              m.isPublic ? "Remove from community library" : "Make public"
            }
            className="relative h-5 w-9 shrink-0 cursor-pointer rounded-full border border-border bg-muted/40 transition-colors data-[state=checked]:border-accent-button data-[state=checked]:bg-accent-button disabled:cursor-not-allowed"
          >
            <Switch.Thumb className="block h-4 w-4 translate-x-[2px] rounded-full bg-surface shadow-sm transition-transform will-change-transform data-[state=checked]:translate-x-[16px]" />
          </Switch.Root>
        </div>
      ) : null}
      {canListenExample ? (
        <div
          role="menuitem"
          className={menuSwitchRowClass}
          onClick={(e) => e.stopPropagation()}
        >
          <span
            className={`text-[15px] sm:text-sm ${
              isListenExample ? "text-accent-link" : "text-foreground"
            }`}
          >
            Set as example
          </span>
          <Switch.Root
            checked={isListenExample}
            onCheckedChange={(v) => onListenExampleChange?.(Boolean(v))}
            disabled={!m.sk || listenExampleBusy}
            aria-label={
              isListenExample
                ? "Remove from Listen examples"
                : "Set as Listen example"
            }
            className="relative h-5 w-9 shrink-0 cursor-pointer rounded-full border border-border bg-muted/40 transition-colors data-[state=checked]:border-accent-button data-[state=checked]:bg-accent-button disabled:cursor-not-allowed"
          >
            <Switch.Thumb className="block h-4 w-4 translate-x-[2px] rounded-full bg-surface shadow-sm transition-transform will-change-transform data-[state=checked]:translate-x-[16px]" />
          </Switch.Root>
        </div>
      ) : null}
      {canArchive ? (
        <button
          type="button"
          role="menuitem"
          disabled={archiveDisabled}
          onClick={() => {
            if (!m.sk) return;
            onArchive?.();
            setMenuOpen(false);
          }}
          className={`${menuItemClass} text-muted`}
        >
          Archive
        </button>
      ) : null}
      {m.s3Key ? (
        <HomePinMenuItem
          className={menuItemClass}
          pinned={isMeditationPinned(m.s3Key)}
          onPin={() => {
            tryPinHomeOrToast({
              kind: "meditation",
              meditationKey: m.s3Key,
              title: m.title?.trim() || "Untitled",
              coverImageUrl: m.coverImageUrl,
              speakerName: m.speakerName,
              durationSeconds: m.durationSeconds,
            });
            setMenuOpen(false);
          }}
          onUnpin={() => {
            unpinMeditation(m.s3Key);
            setMenuOpen(false);
          }}
        />
      ) : null}
    </>
  );

  /* Old fixed flyout (absolute right-0 top-full) — replaced by CardActionsMenuSurface
   * (mobile bottom sheet + desktop flip-to-fit). Kept for reference:
   * <div role="menu" className="absolute right-0 top-full z-[90] mt-1 min-w-[12.5rem] …">
   *   {menuItems}
   * </div>
   */

  const renderCardMenu = (variant: "desktop" | "mobile") => {
    if (!hasMenuItems) return null;
    const isMobileBtn = variant === "mobile";
    const wrapRef = isMobileBtn ? mobileMenuRef : menuRef;
    const btnRef = isMobileBtn ? mobileMenuButtonRef : menuButtonRef;
    return (
      <div
        ref={wrapRef}
        className={`relative shrink-0 transition-opacity ${
          menuOpen || alwaysShowRowChrome
            ? "opacity-100 pointer-events-auto"
            : "opacity-100 pointer-events-auto sm:opacity-0 sm:pointer-events-none sm:group-hover:opacity-100 sm:group-hover:pointer-events-auto"
        }`}
      >
        <button
          ref={btnRef}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setMenuOpen((v) => !v);
          }}
          aria-label="More actions"
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          className={
            isMobileBtn
              ? "flex h-[34px] w-[34px] cursor-pointer items-center justify-center rounded-full text-foreground/70 transition-colors hover:bg-background/80 hover:text-foreground"
              : "flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-muted transition-colors hover:bg-background/80 hover:text-foreground"
          }
        >
          <IconDotsHorizontal />
        </button>
      </div>
    );
  };
  const cardMenu = renderCardMenu("desktop");
  const mobileMenu = renderCardMenu("mobile");
  const cardMenuSurface = hasMenuItems ? (
    <CardActionsMenuSurface
      open={menuOpen}
      onClose={() => setMenuOpen(false)}
      title={m.title}
      anchorRef={mobileMenuButtonRef}
      desktopAnchorRef={menuButtonRef}
    >
      {menuItems}
    </CardActionsMenuSurface>
  ) : null;

  const metaBits = buildSpeakerDateTimeMetaBits({
    speakerName: m.speakerName,
    speakerPortraitUrl: m.speakerPortraitUrl,
    createdAt: m.createdAt,
    hideDateLine,
  });

  const metaLine =
    metaBits.length > 0 ? (
      <span className="inline-flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted sm:text-xs">
        {metaBits.map((bit, i) => (
          <span key={i} className="inline-flex min-w-0 items-center gap-x-2">
            {i > 0 ? <span aria-hidden>·</span> : null}
            {bit}
          </span>
        ))}
      </span>
    ) : null;

  function openJournal(event: React.MouseEvent) {
    event.stopPropagation();
    event.preventDefault();
    if (!detailHref) return;
    onOpenDetail?.();
    navigate(`${detailHref}#journal`);
  }

  const journalCount = reflectionCount > 0 && detailHref ? (
    <button
      type="button"
      onClick={openJournal}
      title={`${reflectionCount} journal ${reflectionCount === 1 ? "entry" : "entries"}`}
      aria-label={`${reflectionCount} journal ${reflectionCount === 1 ? "entry" : "entries"}`}
      className="inline-flex shrink-0 cursor-pointer items-center gap-1 text-[12px] font-semibold text-foreground"
    >
      <BookOpen className="size-3.5" strokeWidth={1.8} aria-hidden />
      {reflectionCount}
    </button>
  ) : null;

  const reflectButton = onReflect ? (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onReflect();
      }}
      aria-label="Reflect on this meditation"
      className="inline-flex h-[34px] cursor-pointer items-center justify-center gap-1.5 rounded-full border border-border bg-card px-3 text-[13px] font-semibold text-foreground transition-colors hover:border-accent/40 max-sm:w-[34px] max-sm:px-0"
    >
      <SquarePen
        className="size-3.5 shrink-0 text-accent-link"
        strokeWidth={2}
        aria-hidden
      />
      <span className="max-sm:hidden">Reflect</span>
    </button>
  ) : null;

  const downloadedTag =
    offlineDownload?.downloaded ? (
      <span
        className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${
          offlineDownload.stale
            ? "bg-amber-50 text-amber-900"
            : "bg-[color-mix(in_srgb,var(--success,#067647)_12%,white)] text-[color:var(--success,#067647)]"
        }`}
      >
        {offlineDownload.stale
          ? "Soundscape changed · download again"
          : "Downloaded"}
      </span>
    ) : null;

  const metaRow =
    metaLine || stars || journalCount || downloadedTag ? (
      <div className="mt-2 hidden flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted sm:flex">
        {metaLine}
        {offlineDownload?.downloaded && offlineDownload.soundscapeName ? (
          <>
            {metaLine ? <span aria-hidden>·</span> : null}
            <span>{offlineDownload.soundscapeName}</span>
          </>
        ) : null}
        {downloadedTag}
        {stars}
        {journalCount ? (
          <>
            {metaLine || stars || downloadedTag ? (
              <span aria-hidden className="h-3 w-px shrink-0 bg-border" />
            ) : null}
            {journalCount}
          </>
        ) : null}
      </div>
    ) : null;

  const scriptBlock =
    open && m.scriptText ? (
      <div className="max-h-64 overflow-y-auto rounded-xl border border-border bg-background/80 p-3">
        <ChatMarkdown
          text={stripPauseMarkers(m.scriptText)}
          className="font-serif text-[13px] leading-relaxed text-foreground/95"
        />
        {m.scriptTruncated ? (
          <p className="mt-2 text-xs text-muted">
            Script was truncated for storage.
          </p>
        ) : null}
      </div>
    ) : null;

  const titleNode: ReactNode = detailHref ? (
    <Link
      to={detailHref}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        onOpenDetail?.();
        navigate(detailHref);
      }}
      className="text-inherit"
    >
      {m.title}
    </Link>
  ) : (
    m.title
  );

  /** Mobile (below `sm`): LibraryCardMobile — three rows, one action line. */
  const mobileTypeLabel = styleLine && styleLine !== "—" ? styleLine : "";
  const mobileDate =
    !hideDateLine && m.createdAt
      ? new Date(m.createdAt).toLocaleDateString(undefined, {
          day: "numeric",
          month: "short",
        })
      : "";
  const mobileSpeaker = m.speakerName?.trim() || "";
  const mobileSoundscape =
    offlineDownload?.downloaded && offlineDownload.soundscapeName
      ? offlineDownload.soundscapeName
      : "";
  const mobileFooterMeta = [
    mobileSpeaker,
    mobileDate === "Invalid Date" ? "" : mobileDate,
    mobileSoundscape,
  ]
    .filter(Boolean)
    .join(" · ");
  const mobileIconBtn =
    "relative flex h-[34px] w-[34px] shrink-0 cursor-pointer items-center justify-center rounded-full text-foreground/70 transition-colors hover:bg-background/80 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40";
  const mobileHeart =
    canFavourite && onFavourite ? (
      <button
        type="button"
        disabled={favouriteDisabled}
        aria-label={m.favourite ? "Remove from favourites" : "Add to favourites"}
        aria-pressed={m.favourite}
        onClick={(e) => {
          e.stopPropagation();
          onFavourite(!m.favourite);
        }}
        className={`${mobileIconBtn} ${m.favourite ? "!text-gold" : ""}`}
      >
        <IconHeart filled={m.favourite} strokeWidth={2} className="h-[18px] w-[18px]" />
      </button>
    ) : null;
  const mobileReflect = onReflect ? (
    <button
      type="button"
      aria-label="Reflect on this meditation"
      onClick={(e) => {
        e.stopPropagation();
        onReflect();
      }}
      className={mobileIconBtn}
    >
      <SquarePen className="size-[18px]" strokeWidth={2} aria-hidden />
    </button>
  ) : null;

  const mobileCardBody = (
    <div className="flex flex-col gap-2.5 sm:hidden">
      <div className="flex items-start gap-3">
        <span className="relative block h-[72px] w-[72px] shrink-0 overflow-hidden rounded-[10px]">
          <CoverArtThumb
            src={
              firstVisionArtworkForLifeArea(m.lifeAreaId) || m.coverImageUrl
            }
            alt=""
            edgePx={72}
            className="shrink-0 self-start [&_img]:rounded-[10px] [&]:!rounded-[10px]"
          />
          <button
            type="button"
            aria-label={isPlaying ? "Pause" : "Play"}
            onClick={(e) => {
              e.stopPropagation();
              if (isPlaying || isSelected) onTogglePlay?.();
              else onPlay?.();
            }}
            className="accent-fill-gradient absolute left-1/2 top-1/2 flex h-[30px] w-[30px] -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-black/10 text-on-accent"
          >
            <svg
              viewBox="0 0 24 24"
              width="12"
              height="12"
              fill="currentColor"
              aria-hidden
            >
              {isPlaying ? (
                <path d="M6 5h4v14H6V5zm8 0h4v14h-4V5z" />
              ) : (
                <path d="M8 5v14l11-7L8 5z" />
              )}
            </svg>
          </button>
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[1.2px] text-accent-link">
            {mobileTypeLabel ? (
              <span className="min-w-0 truncate">{mobileTypeLabel}</span>
            ) : null}
            {lengthLine !== "—" ? (
              <span className="shrink-0 text-[12px] font-normal normal-case tracking-normal text-muted">
                {mobileTypeLabel ? "· " : ""}
                {lengthLine}
              </span>
            ) : null}
          </span>
          <span className="line-clamp-2 font-display text-base font-normal leading-[1.3] text-foreground">
            {titleNode}
          </span>
        </span>
      </div>
      <span className="line-clamp-2 text-[13px] leading-[1.45] text-foreground/80">
        {m.description?.trim() || "—"}
      </span>
      <div className="flex items-center gap-1.5 border-t border-border pt-2">
        <span className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden text-ellipsis whitespace-nowrap text-xs text-muted">
          {mobileSpeaker ? (
            <span
              aria-hidden
              className="relative inline-block h-[18px] w-[18px] shrink-0 overflow-hidden rounded-full bg-muted/40"
            >
              {m.speakerPortraitUrl?.trim() ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={m.speakerPortraitUrl}
                  alt=""
                  className="absolute inset-0 h-full w-full object-cover"
                />
              ) : null}
            </span>
          ) : null}
          <span className="min-w-0 truncate">{mobileFooterMeta}</span>
          {downloadedTag}
          {journalCount ? (
            <button
              type="button"
              onClick={openJournal}
              title={`${reflectionCount} journal ${reflectionCount === 1 ? "entry" : "entries"}`}
              aria-label={`${reflectionCount} journal ${reflectionCount === 1 ? "entry" : "entries"}`}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1 text-[11.5px] font-semibold text-foreground"
            >
              <span aria-hidden className="font-normal text-border">·</span>
              <BookOpen className="size-3.5" strokeWidth={1.8} aria-hidden />
              {reflectionCount}
            </button>
          ) : null}
        </span>
        {mobileReflect}
        {mobileHeart}
        {mobileMenu}
      </div>
      {scriptBlock ? <div className="mt-1">{scriptBlock}</div> : null}
    </div>
  );

  /** Card body → detail page (play / menu / reflect / links keep their own clicks). */
  const openDetailFromBody = detailHref
    ? (e: React.MouseEvent<HTMLElement>) => {
        const t = e.target as HTMLElement;
        if (
          t.closest(
            "button, a, input, label, select, textarea, [role='menu'], [role='menuitem'], [role='tooltip']",
          )
        ) {
          return;
        }
        if (window.getSelection()?.toString()) return;
        onOpenDetail?.();
        navigate(detailHref);
      }
    : undefined;
  const detailCursor = detailHref ? "cursor-pointer" : "";
  const offlineDim = offlineUnavailable ? "opacity-45" : "";

  if (viewMode === "grid") {
    return (
      <>
      <li
        ref={itemRef}
        onClick={openDetailFromBody}
        className={`${detailCursor} ${offlineDim} group relative flex min-w-0 flex-col overflow-visible rounded-[6px] border bg-card p-5 shadow-sm ${
          menuOpen ? "z-50" : "z-0 hover:z-50 focus-within:z-50"
        } ${
          isPlaying
            ? "border-accent hybrid:!border-surface-2-edge"
            : "border-border hover:border-accent/80 hybrid:hover:!border-surface-2-edge transition-colors"
        }`}
      >
        {devOverlay}
        {isPlaying ? (
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 rounded-[6px] border-2 border-accent border-accent-pulse hybrid:!border-surface-2-edge"
          />
        ) : null}
        {cardMenu ? (
          <div className="absolute right-3 top-3 z-20">{cardMenu}</div>
        ) : null}
        {mobileCardBody}
        <div className="hidden min-w-0 flex-1 flex-col sm:flex">
          {coverWithPlay({ size: "card", className: "mb-3" })}
          <div className="flex items-start justify-between gap-3 pr-8">
            <p className="text-xs font-medium uppercase tracking-wide text-accent-link">
              {styleLine}
            </p>
          </div>
          <div className="mt-2 flex items-start gap-3">
            <div className="min-w-0">
              <h2 className="font-display text-lg font-medium leading-snug">
                {titleNode}
              </h2>
            </div>
            <span className="mt-1.5 shrink-0 tabular-nums text-xs font-semibold text-muted">
              {lengthLine}
            </span>
          </div>
          <div className="mt-1 text-sm text-muted">{m.description ?? "—"}</div>
          {metaRow}
          {scriptBlock ? <div className="mt-4">{scriptBlock}</div> : null}
          {reflectButton ? (
            <div className="mt-auto flex translate-y-2 items-center justify-end gap-3">
              {reflectButton}
            </div>
          ) : null}
        </div>
      </li>
      <LibraryHowMadeModal
        open={howMadeOpen}
        title={m.title}
        provenance={howMadeProvenance}
        meditationStyleFallback={m.meditationStyle}
        onClose={() => setHowMadeOpen(false)}
      />
      {cardMenuSurface}
      </>
    );
  }

  return (
    <>
    <li
      ref={itemRef}
      onClick={openDetailFromBody}
      className={`${detailCursor} ${offlineDim} group relative min-w-0 overflow-visible bg-card ${
        menuOpen ? "z-50" : "z-0 hover:z-50 focus-within:z-50"
      } max-sm:mx-3 max-sm:rounded-[14px] max-sm:border max-sm:border-border max-sm:p-3 max-sm:shadow-none sm:rounded-[6px] sm:border sm:p-4 sm:shadow-sm ${
        isPlaying
          ? "sm:border-accent hybrid:sm:!border-surface-2-edge"
          : "sm:border-border sm:hover:border-accent/80 hybrid:sm:hover:!border-surface-2-edge sm:transition-colors"
      }`}
    >
      {devOverlay}
      {isPlaying ? (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 hidden rounded-[6px] border-2 border-accent border-accent-pulse hybrid:!border-surface-2-edge sm:block"
        />
      ) : null}
      {cardMenu ? (
        <div className="absolute right-2 top-2 z-20 hidden sm:hidden">{cardMenu}</div>
      ) : null}
      {mobileCardBody}
      {/* Desktop: play centered on cover; menu + Reflect on the right. */}
      <div className="pointer-events-none absolute inset-0 z-10 hidden sm:block">
        {cardMenu ? (
          <div className="pointer-events-auto absolute right-1.5 top-1.5 z-20">
            {cardMenu}
          </div>
        ) : null}
        {reflectButton ? (
          <div className="pointer-events-auto absolute right-3 top-1/2 flex -translate-y-1/2 flex-col items-end gap-2">
            {reflectButton}
          </div>
        ) : null}
      </div>
      <div
        className={`relative hidden min-w-0 sm:block ${
          reflectButton ? "pr-[8.5rem]" : ""
        }`}
      >
        <div className="flex min-w-0 items-start gap-3.5">
          {coverWithPlay({ edgePx: LIST_COVER_EDGE_DESKTOP_PX })}
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 flex-wrap items-center gap-2 gap-y-1">
              <div className="flex min-w-0 items-start gap-3">
                <div className="min-w-0">
                  <h2 className="min-w-0 font-display text-lg font-medium leading-snug">
                    {titleNode}
                  </h2>
                </div>
                <span className="mt-1.5 shrink-0 tabular-nums text-xs font-semibold text-muted">
                  {lengthLine}
                </span>
              </div>
              <MeditationTypePill label={styleLine} />
            </div>
            <LibraryCardDescription
              text={m.description ?? "—"}
              expanded={descExpanded}
              onExpandedChange={setDescExpanded}
            />
            {metaRow}
          </div>
        </div>
      </div>
      {scriptBlock ? (
        <div className="mt-4 hidden border-t border-border pt-4 sm:block">
          {scriptBlock}
        </div>
      ) : null}
    </li>
    <LibraryHowMadeModal
      open={howMadeOpen}
      title={m.title}
      provenance={howMadeProvenance}
      meditationStyleFallback={m.meditationStyle}
      onClose={() => setHowMadeOpen(false)}
    />
    {cardMenuSurface}
    </>
  );
}
