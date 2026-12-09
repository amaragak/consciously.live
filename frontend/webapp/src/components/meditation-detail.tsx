import * as Switch from "@radix-ui/react-switch";
import { MoreHorizontal, Pause, Play, SquarePen } from "lucide-react";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useLocation } from "react-router-dom";
import { AttachedJournalList } from "@/components/attached-journal-list";
import { LibraryHowMadeModal } from "@/components/library-how-made-modal";
import {
  formatLibraryMeditationDuration,
  formatWhen,
  IconHeart,
  IconMixer,
} from "@/components/library-meditation-card";
import { CardActionsMenuSurface } from "@/components/card-actions-menu-surface";
import { HomePinMenuItem } from "@/components/home-pin-menu-item";
import {
  isMeditationPinned,
  tryPinHomeOrToast,
  unpinMeditation,
} from "@/lib/home-pins";
import { useLibraryPlayer } from "@/components/library-player-provider";
import { PRIMARY_ACCENT_FILL_STYLE } from "@/components/primary-create-button";
/* Was: tabs in the floating header sub-pill (consciously-meditation-detail-mobile
   → segmented control under the top card + sticky underline tabs).
import {
  MobileHeaderSubPillPortal,
  MobileHeaderSubPillTabs,
} from "@/components/mobile-header-sub-pill";
*/
import { CardSegmentTabs } from "@/components/card-segment-tabs";
import { meditationIdFromLibraryItem } from "@/lib/journal-meditation-reflect";
import { journalRowsForMeditation, type HealJournalRow } from "@/lib/journal-links";
import { subscribeJournalStore } from "@/lib/journal-storage";
import {
  formatChunkClock,
  meditationMadeFrom,
  scriptChunksFromLibraryItem,
  scriptChunksHaveTimings,
  scriptChunksPlainText,
  scriptWordCount,
  /* Was: title in header crumb (detail-mobile → title stays on the card).
  setLibraryDetailTitle,
  */
  type ScriptChunk,
} from "@/lib/library-meditation-detail";

const FOLLOW_ALONG_PREF_KEY = "consciously.library.followAlong";

function readFollowAlongPref(): boolean {
  try {
    return window.localStorage.getItem(FOLLOW_ALONG_PREF_KEY) === "1";
  } catch {
    return false;
  }
}

function writeFollowAlongPref(on: boolean) {
  try {
    window.localStorage.setItem(FOLLOW_ALONG_PREF_KEY, on ? "1" : "0");
  } catch {
    /* */
  }
}
import {
  libraryMeditationCategoryLabel,
  type LibraryMeditationItem,
} from "@/lib/medimade-api";
import { parseMeditationCreationProvenance } from "@/lib/meditation-creation-provenance";

export type MeditationDetailSource = "own" | "community" | "program";

export type MeditationDetailProps = {
  item: LibraryMeditationItem;
  source: MeditationDetailSource;
  isMobile: boolean;
  soundscapeName: string | null;
  /** Play / pause through the global player. */
  onPlay: () => void;
  onReflect: () => void;
  onRating?: (rating: number | null) => void;
  ratingBusy?: boolean;
  onFavourite?: (favourite: boolean) => void;
  favouriteBusy?: boolean;
  onShare?: () => void;
  shareCopied?: boolean;
  onPublicChange?: (isPublic: boolean) => void;
  onArchive?: () => void;
  onOpenMix?: (anchorEl: HTMLElement) => void;
  mixOpen?: boolean;
  onCloseMix?: () => void;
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
};

const SECTION_LABEL =
  "text-[10px] font-semibold uppercase tracking-[1.4px] text-accent-link";
const CARD =
  "rounded-2xl border border-border bg-card shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]";
const OUTLINE_BTN =
  "inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full border border-border bg-card text-sm font-semibold text-foreground transition-colors hover:border-accent/40 disabled:cursor-not-allowed disabled:opacity-50";

/* ------------------------------------------------------------------ */
/* Small pieces                                                        */
/* ------------------------------------------------------------------ */

function voiceInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
}

function VoiceAvatar({
  name,
  src,
  px,
}: {
  name: string;
  src?: string | null;
  px: number;
}) {
  const url = src?.trim() || "";
  return (
    <span
      aria-hidden
      className="relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-accent-soft text-[8px] font-semibold text-accent-link"
      style={{ width: px, height: px }}
    >
      {url ? (
        <img
          src={url}
          alt=""
          className="absolute inset-0 h-full w-full object-cover"
        />
      ) : (
        voiceInitials(name)
      )}
    </span>
  );
}

function Stars({
  rating,
  px,
  editable,
  busy,
  onRating,
}: {
  rating: number | null;
  px: number;
  editable: boolean;
  busy?: boolean;
  onRating?: (r: number | null) => void;
}) {
  return (
    <span className="inline-flex items-center">
      {[1, 2, 3, 4, 5].map((star) => {
        const on = rating != null && star <= rating;
        const cls = on ? "text-star-filled" : "text-star-idle";
        const style = { fontSize: px, lineHeight: 1 } as const;
        if (!editable) {
          return (
            <span key={star} className={`${cls} px-px`} style={style} aria-hidden>
              ★
            </span>
          );
        }
        return (
          <button
            key={star}
            type="button"
            disabled={busy}
            aria-label={`Rate ${star} star${star === 1 ? "" : "s"}`}
            onClick={() => onRating?.(rating === star ? null : star)}
            className={`${cls} cursor-pointer rounded px-px disabled:cursor-not-allowed disabled:opacity-60`}
            style={style}
          >
            ★
          </button>
        );
      })}
    </span>
  );
}

function IconCircleButton({
  label,
  children,
  onClick,
  disabled,
  active,
  buttonRef,
  expanded,
}: {
  label: string;
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  active?: boolean;
  buttonRef?: React.Ref<HTMLButtonElement>;
  expanded?: boolean;
}) {
  return (
    <button
      ref={buttonRef}
      type="button"
      aria-label={label}
      aria-expanded={expanded}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border bg-card text-foreground/80 transition-colors hover:border-accent/40 disabled:cursor-not-allowed disabled:opacity-50"
    >
      {children}
    </button>
  );
}

function PlayButton({
  isPlaying,
  durationLabel,
  onClick,
  compact,
}: {
  isPlaying: boolean;
  durationLabel: string | null;
  onClick: () => void;
  compact?: boolean;
}) {
  const Icon = isPlaying ? Pause : Play;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={isPlaying ? "Pause" : "Play"}
      className={`inline-flex h-12 cursor-pointer items-center gap-2.5 rounded-full border border-black/10 pl-2 pr-[22px] text-[15px] font-semibold text-on-accent transition-opacity hover:opacity-90 ${
        compact ? "min-w-0 flex-1" : ""
      }`}
      style={PRIMARY_ACCENT_FILL_STYLE}
    >
      <span
        className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-full border border-black/10"
        style={PRIMARY_ACCENT_FILL_STYLE}
      >
        <Icon
          className="size-3 translate-x-px"
          fill="currentColor"
          strokeWidth={0}
          aria-hidden
        />
      </span>
      {compact
        ? isPlaying
          ? "Pause"
          : "Play"
        : `${isPlaying ? "Pause" : "Play"}${durationLabel ? ` · ${durationLabel}` : ""}`}
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* ⋯ menu                                                              */
/* ------------------------------------------------------------------ */

function DetailMenu({
  item,
  source,
  onShare,
  shareCopied,
  onPublicChange,
  onArchive,
  onOpenMix,
  mixOpen,
  onCloseMix,
  onHowMade,
  offlineDownload,
}: Pick<
  MeditationDetailProps,
  | "item"
  | "source"
  | "onShare"
  | "shareCopied"
  | "onPublicChange"
  | "onArchive"
  | "onOpenMix"
  | "mixOpen"
  | "onCloseMix"
  | "offlineDownload"
> & { onHowMade: () => void }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);

  // Outside / Escape handled by CardActionsMenuSurface.

  const own = source === "own";
  const canShare = Boolean(onShare);
  const canMix = item.liveMix === true && Boolean(item.sk) && Boolean(onOpenMix);
  const canHowMade = own;
  const canPublic = own && Boolean(item.sk) && Boolean(onPublicChange);
  const canArchive = own && Boolean(item.sk) && Boolean(onArchive);
  const canOffline = Boolean(offlineDownload && item.audioUrl);
  if (
    !canShare &&
    !canMix &&
    !canHowMade &&
    !canPublic &&
    !canArchive &&
    !canOffline
  ) {
    return null;
  }

  const itemCls =
    "flex w-full min-h-12 cursor-pointer items-center gap-2.5 px-4 py-3 text-left text-[15px] text-foreground hover:bg-background disabled:cursor-not-allowed disabled:opacity-40 sm:min-h-0 sm:gap-2 sm:px-3 sm:py-2 sm:text-sm";
  const switchRowCls =
    "flex min-h-12 items-center justify-between gap-3 px-4 py-3 sm:min-h-0 sm:px-3 sm:py-2";

  /* Old fixed flyout — replaced by CardActionsMenuSurface:
   * <div role="menu" className="absolute right-0 top-full z-[90] mt-1 min-w-[12.5rem] …">
   */

  return (
    <div ref={rootRef} className="relative shrink-0">
      <IconCircleButton
        label="More actions"
        buttonRef={btnRef}
        expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <MoreHorizontal className="size-[18px]" strokeWidth={2} aria-hidden />
      </IconCircleButton>
      <CardActionsMenuSurface
        open={open}
        onClose={() => setOpen(false)}
        title={item.title}
        anchorRef={btnRef}
      >
        {canMix ? (
          <button
            type="button"
            role="menuitem"
            className={itemCls}
            onClick={() => {
              setOpen(false);
              if (mixOpen) onCloseMix?.();
              else if (btnRef.current) onOpenMix?.(btnRef.current);
            }}
          >
            <IconMixer className="h-4 w-4" />
            {mixOpen ? "Close mix" : "Edit mix"}
          </button>
        ) : null}
        {canHowMade ? (
          <button
            type="button"
            role="menuitem"
            className={itemCls}
            onClick={() => {
              setOpen(false);
              onHowMade();
            }}
          >
            How this was made
          </button>
        ) : null}
        {canOffline && offlineDownload ? (
          <button
            type="button"
            role="menuitem"
            disabled={offlineDownload.busy}
            className={itemCls}
            onClick={() => {
              if (offlineDownload.downloaded && offlineDownload.stale) {
                if (offlineDownload.onUpdate) offlineDownload.onUpdate();
                else offlineDownload.onDownload();
              } else if (offlineDownload.downloaded) {
                offlineDownload.onRemove();
              } else {
                offlineDownload.onDownload();
              }
              setOpen(false);
            }}
          >
            {offlineDownload.downloaded && offlineDownload.stale
              ? "Update download"
              : offlineDownload.downloaded
                ? "Remove download"
                : "Download"}
          </button>
        ) : null}
        {canShare ? (
          <button
            type="button"
            role="menuitem"
            className={itemCls}
            onClick={() => {
              onShare?.();
              setOpen(false);
            }}
          >
            {shareCopied ? "Copied!" : "Share"}
          </button>
        ) : null}
        {canPublic ? (
          <div role="menuitem" className={switchRowCls}>
            <span
              className={`text-[15px] sm:text-sm ${
                item.isPublic === true ? "text-accent-link" : "text-foreground"
              }`}
            >
              Public
            </span>
            <Switch.Root
              checked={item.isPublic === true}
              onCheckedChange={(v) => onPublicChange?.(Boolean(v))}
              aria-label={
                item.isPublic ? "Remove from community library" : "Make public"
              }
              className="relative h-5 w-9 shrink-0 cursor-pointer rounded-full border border-border bg-muted/40 transition-colors data-[state=checked]:border-accent-button data-[state=checked]:bg-accent-button"
            >
              <Switch.Thumb className="block h-4 w-4 translate-x-[2px] rounded-full bg-surface shadow-sm transition-transform will-change-transform data-[state=checked]:translate-x-[16px]" />
            </Switch.Root>
          </div>
        ) : null}
        {canArchive ? (
          <button
            type="button"
            role="menuitem"
            className={`${itemCls} text-muted`}
            onClick={() => {
              setOpen(false);
              onArchive?.();
            }}
          >
            Archive
          </button>
        ) : null}
        {item.s3Key ? (
          <HomePinMenuItem
            className={itemCls}
            pinned={isMeditationPinned(item.s3Key)}
            onPin={() => {
              tryPinHomeOrToast({
                kind: "meditation",
                meditationKey: item.s3Key,
                title: item.title?.trim() || "Untitled",
                coverImageUrl: item.coverImageUrl,
                speakerName: item.speakerName,
                durationSeconds: item.durationSeconds,
              });
              setOpen(false);
            }}
            onUnpin={() => {
              unpinMeditation(item.s3Key);
              setOpen(false);
            }}
          />
        ) : null}
      </CardActionsMenuSurface>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Script                                                              */
/* ------------------------------------------------------------------ */

/** Sticky bar under the app header (title row + tabs + bottom border). */
/* const MOBILE_STICKY_BAR_PX = 64; — was for the removed sticky title band. */

function ScriptCard({
  chunks,
  wordCount,
  mobile,
  activeIndex,
  scrollMarginTopPx = 0,
  onSeekChunk,
}: {
  chunks: ScriptChunk[];
  wordCount: number;
  mobile: boolean;
  /** Only ever set when chunks carry timings. */
  activeIndex: number | null;
  /** Extra offset while the mobile sticky bar overlays the scroller. */
  scrollMarginTopPx?: number;
  /** Click-to-seek when timings exist. */
  onSeekChunk?: (startMs: number) => void;
}) {
  const timed = scriptChunksHaveTimings(chunks);
  const [followAlong, setFollowAlong] = useState(readFollowAlongPref);
  const [copied, setCopied] = useState(false);
  const activeRef = useRef<HTMLDivElement | null>(null);
  const followPausedUntilRef = useRef(0);

  useEffect(() => {
    if (!timed || !followAlong || activeIndex == null) return;
    if (Date.now() < followPausedUntilRef.current) return;
    activeRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [timed, followAlong, activeIndex]);

  useEffect(() => {
    if (!timed) return;
    const scroller = document.querySelector("main");
    if (!(scroller instanceof HTMLElement)) return;
    const onScroll = () => {
      followPausedUntilRef.current = Date.now() + 5000;
    };
    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => scroller.removeEventListener("scroll", onScroll);
  }, [timed]);

  function setFollowAlongPref(on: boolean) {
    setFollowAlong(on);
    writeFollowAlongPref(on);
  }

  async function copyScript() {
    try {
      await navigator.clipboard.writeText(scriptChunksPlainText(chunks));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  const followToggle =
    timed ? (
      <label className="inline-flex cursor-pointer items-center gap-2 text-[13px] text-foreground/80">
        <Switch.Root
          checked={followAlong}
          onCheckedChange={setFollowAlongPref}
          aria-label="Follow along"
          className="relative h-[18px] w-8 shrink-0 cursor-pointer rounded-full border border-border bg-muted/40 transition-colors data-[state=checked]:border-accent-button data-[state=checked]:bg-accent-button"
        >
          <Switch.Thumb className="block h-3.5 w-3.5 translate-x-[1px] rounded-full bg-surface shadow-sm transition-transform will-change-transform data-[state=checked]:translate-x-[15px]" />
        </Switch.Root>
        Follow along
      </label>
    ) : null;

  if (chunks.length === 0) {
    return (
      <div className={`${CARD} min-w-0 flex-1 px-5 py-4`}>
        <h2 className="font-display text-[22px] font-normal text-foreground">
          Script
        </h2>
        <p className="mt-2 text-sm text-muted">
          The script for this meditation isn&apos;t available.
        </p>
      </div>
    );
  }

  const textCls = mobile ? "text-base" : "text-[17px]";
  let lastSection: string | undefined;

  return (
    <div className={`${CARD} min-w-0 flex-1`}>
      {!mobile ? (
        <div className="flex items-center gap-3 border-b border-border px-5 py-4">
          <h2 className="font-display text-[22px] font-normal text-foreground">
            Script
          </h2>
          <span className="text-[13px] text-muted">
            {wordCount.toLocaleString()} words
          </span>
          <div className="ml-auto flex items-center gap-3.5">
            {followToggle}
            <button
              type="button"
              onClick={() => void copyScript()}
              className="cursor-pointer text-[13px] font-semibold text-accent-link hover:opacity-80"
            >
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-3 px-4 pt-3 text-[13px]">
          <span className="text-muted">{wordCount.toLocaleString()} words</span>
          <div className="flex items-center gap-3">
            {followToggle}
            <button
              type="button"
              onClick={() => void copyScript()}
              className="cursor-pointer font-semibold text-accent-link"
            >
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
        </div>
      )}
      <div className={mobile ? "px-1 pb-3 pt-1.5" : "px-2.5 pb-4 pt-2"}>
        {chunks.map((c) => {
          const showSection = c.section && c.section !== lastSection;
          lastSection = c.section ?? lastSection;
          const active = timed && activeIndex === c.index;
          const seekable =
            timed && typeof c.startMs === "number" && Boolean(onSeekChunk);
          return (
            <div key={c.index}>
              {showSection ? (
                <div
                  className={`px-3.5 pb-1 pt-3.5 text-[10px] font-semibold uppercase tracking-[1.4px] ${
                    mobile ? "text-accent-link" : "text-muted"
                  }`}
                >
                  {c.section}
                </div>
              ) : null}
              <div
                ref={active ? activeRef : undefined}
                role={seekable ? "button" : undefined}
                tabIndex={seekable ? 0 : undefined}
                onClick={
                  seekable
                    ? () => onSeekChunk?.(c.startMs as number)
                    : undefined
                }
                onKeyDown={
                  seekable
                    ? (e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onSeekChunk?.(c.startMs as number);
                        }
                      }
                    : undefined
                }
                style={
                  scrollMarginTopPx > 0
                    ? { scrollMarginTop: scrollMarginTopPx }
                    : undefined
                }
                className={`flex gap-4 rounded-[10px] px-3.5 py-2.5 ${
                  seekable ? "cursor-pointer" : ""
                } ${
                  active
                    ? "bg-accent-soft shadow-[inset_3px_0_0_var(--accent)]"
                    : ""
                }`}
              >
                {timed ? (
                  <span
                    className={`w-10 shrink-0 pt-[3px] text-xs tabular-nums ${
                      active ? "text-accent-link" : "text-muted"
                    }`}
                  >
                    {formatChunkClock(c.startMs ?? 0)}
                  </span>
                ) : null}
                <span
                  className={`font-display ${textCls} leading-[1.65] ${
                    active ? "text-foreground" : "text-foreground/80"
                  }`}
                >
                  {c.text}
                </span>
              </div>
              {typeof c.pauseAfterMs === "number" && c.pauseAfterMs > 0 ? (
                <div className="my-0.5 ml-16 flex items-center gap-2.5 text-[11px] text-muted">
                  <span className="h-px max-w-[120px] flex-1 bg-border" />
                  pause · {Math.round(c.pauseAfterMs / 1000)}s
                  <span className="h-px max-w-[120px] flex-1 bg-border" />
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Rail cards                                                          */
/* ------------------------------------------------------------------ */

function RailCard({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className={CARD}>
      <div className="flex flex-col gap-2 px-[18px] py-4">
        <span className={SECTION_LABEL}>{label}</span>
        {children}
      </div>
    </div>
  );
}

function MadeFromCard({ item }: { item: LibraryMeditationItem }) {
  const made = useMemo(() => meditationMadeFrom(item), [item]);
  if (!made) return null;
  return (
    <RailCard label="Made from">
      {made.brief ? (
        <span className="font-display text-[15px] italic leading-[1.5] text-foreground">
          “{made.brief}”
        </span>
      ) : null}
      {made.tags.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {made.tags.map((t) => (
            <span
              key={t}
              className="whitespace-nowrap rounded-full bg-accent-soft px-[9px] py-0.5 text-[11px] text-accent-link"
            >
              {t}
            </span>
          ))}
        </div>
      ) : null}
    </RailCard>
  );
}

function SoundVoiceCard({
  item,
  soundscapeName,
}: {
  item: LibraryMeditationItem;
  soundscapeName: string | null;
}) {
  const voice = item.speakerName?.trim() || "";
  const fx = item.createdVoiceFxDial ?? item.voiceFxDial;
  const rows: { label: string; value: ReactNode }[] = [];
  if (voice) {
    rows.push({
      label: "Voice",
      value: (
        <span className="inline-flex items-center gap-1.5">
          <VoiceAvatar name={voice} src={item.speakerPortraitUrl} px={18} />
          {voice}
        </span>
      ),
    });
  }
  if (soundscapeName) rows.push({ label: "Soundscape", value: soundscapeName });
  if (typeof fx === "number" && Number.isFinite(fx)) {
    rows.push({ label: "Voice FX", value: `${Math.round(fx)}` });
  }
  const length = formatLibraryMeditationDuration(item);
  if (length !== "—") rows.push({ label: "Length", value: length });
  if (rows.length === 0) return null;
  return (
    <RailCard label="Sound & voice">
      {rows.map((r) => (
        <div
          key={r.label}
          className="flex justify-between gap-2.5 border-t border-border py-[7px] text-[13px]"
        >
          <span className="text-muted">{r.label}</span>
          <span className="text-right text-foreground">{r.value}</span>
        </div>
      ))}
    </RailCard>
  );
}

function useJournalRows(meditationId: string): HealJournalRow[] {
  const [tick, setTick] = useState(0);
  useEffect(() => subscribeJournalStore(() => setTick((n) => n + 1)), []);
  return useMemo(() => {
    void tick;
    return journalRowsForMeditation(meditationId);
  }, [meditationId, tick]);
}

function ReflectAction({
  onReflect,
  pill,
}: {
  onReflect: () => void;
  pill?: boolean;
}) {
  if (pill) {
    return (
      <button
        type="button"
        onClick={onReflect}
        className={`${OUTLINE_BTN} h-[38px] self-start px-3.5 text-[13px]`}
      >
        <SquarePen className="size-3.5 text-accent-link" strokeWidth={1.8} aria-hidden />
        Reflect
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={onReflect}
      className="inline-flex cursor-pointer items-center gap-1.5 text-[13px] font-semibold text-accent-link"
    >
      <SquarePen className="size-3.5" strokeWidth={1.8} aria-hidden />
      Reflect
    </button>
  );
}

function JournalEntriesCard({
  rows,
  meditationId,
  onReflect,
  mobile,
}: {
  rows: HealJournalRow[];
  meditationId: string;
  onReflect: () => void;
  mobile?: boolean;
}) {
  const label =
    rows.length > 0 ? `Journal entries · ${rows.length}` : "Journal entries";
  const card = (
    <div id="meditation-journal" className={CARD}>
      <div className="flex flex-col px-[18px] pb-3.5 pt-4">
        <p className="text-[11px] font-semibold uppercase tracking-[1.4px] text-accent-link">
          {label}
        </p>
        {rows.length ? (
          <>
            <AttachedJournalList
              rows={rows}
              current={{ targetType: "meditation", targetId: meditationId }}
            />
            {mobile ? null : (
              <div className="border-t border-border pt-2.5">
                <ReflectAction onReflect={onReflect} />
              </div>
            )}
          </>
        ) : (
          <>
            <p className="mt-2 text-[13px] leading-[1.5] text-muted">
              Reflect after listening, or attach this meditation to any journal entry, and it shows up here.
            </p>
            {mobile ? null : (
              <div className="mt-2">
                <ReflectAction onReflect={onReflect} />
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
  if (!mobile) return card;
  return (
    <div className="flex flex-col gap-3">
      {card}
      <ReflectAction onReflect={onReflect} pill />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

type MobileTab = "script" | "details" | "journal";

export default function MeditationDetail(props: MeditationDetailProps) {
  const {
    item,
    source,
    isMobile,
    soundscapeName,
    onPlay,
    onReflect,
    onRating,
    ratingBusy,
    onFavourite,
    favouriteBusy,
  } = props;
  const {
    nowPlaying,
    playingS3Key,
    playbackTimeSeconds,
    playerStripHeightPx,
    playItem,
    seekTo,
  } = useLibraryPlayer();
  const location = useLocation();
  const [howMadeOpen, setHowMadeOpen] = useState(false);
  const [mobileTab, setMobileTab] = useState<MobileTab>("script");
  /* stickyBarVisible / tabsSentinelRef removed with the old sticky band. */
  const tabPanelRef = useRef<HTMLDivElement | null>(null);

  const own = source === "own";
  const isCurrent = nowPlaying?.s3Key === item.s3Key;
  const isPlaying = playingS3Key === item.s3Key;
  const typeLabel = libraryMeditationCategoryLabel(item);
  const eyebrowType = typeLabel && typeLabel !== "—" ? typeLabel : "";
  const durationLabel = formatLibraryMeditationDuration(item);
  const hasDuration = durationLabel !== "—";
  const voice = item.speakerName?.trim() || "";
  const meditationId = meditationIdFromLibraryItem(item);
  const journalRows = useJournalRows(meditationId);

  const chunks = useMemo(
    () => scriptChunksFromLibraryItem(item),
    [item.scriptText, item.scriptChunks],
  );
  const wordCount = useMemo(() => scriptWordCount(chunks), [chunks]);
  const timed = scriptChunksHaveTimings(chunks);
  const activeIndex = useMemo(() => {
    if (!timed || !isCurrent) return null;
    const ms = playbackTimeSeconds * 1000;
    let hit: ScriptChunk | null = null;
    for (const c of chunks) {
      if (typeof c.startMs !== "number") break;
      if (c.startMs > ms) break;
      hit = c;
    }
    return hit ? hit.index : null;
  }, [timed, isCurrent, chunks, playbackTimeSeconds]);

  function handleSeekChunk(startMs: number) {
    if (!isCurrent) playItem(item);
    else if (!isPlaying) playItem(item);
    seekTo(Math.max(0, startMs) / 1000);
  }

  const provenance = useMemo(
    () =>
      parseMeditationCreationProvenance(item.creationProvenance) ??
      item.creationProvenance ??
      null,
    [item.creationProvenance],
  );

  const canFavourite = own && Boolean(item.sk) && Boolean(onFavourite);
  const canRate = own && Boolean(item.sk) && Boolean(onRating);
  const showStars = own;

  const heart = canFavourite ? (
    <IconCircleButton
      label={item.favourite ? "Remove from favourites" : "Add to favourites"}
      active={item.favourite}
      disabled={favouriteBusy}
      onClick={() => onFavourite?.(!item.favourite)}
    >
      <IconHeart
        filled={item.favourite}
        strokeWidth={1.8}
        className={`h-[18px] w-[18px] ${item.favourite ? "text-gold" : ""}`}
      />
    </IconCircleButton>
  ) : null;

  const menu = (
    <DetailMenu
      item={item}
      source={source}
      onShare={props.onShare}
      shareCopied={props.shareCopied}
      onPublicChange={props.onPublicChange}
      onArchive={props.onArchive}
      onOpenMix={props.onOpenMix}
      mixOpen={props.mixOpen}
      onCloseMix={props.onCloseMix}
      offlineDownload={props.offlineDownload}
      onHowMade={() => setHowMadeOpen(true)}
    />
  );

  const cover = item.coverImageUrl?.trim() ? (
    <img
      src={item.coverImageUrl}
      alt=""
      className="h-full w-full object-cover"
    />
  ) : (
    <span className="block h-full w-full bg-muted/35" />
  );

  const stripPad = { paddingBottom: Math.max(playerStripHeightPx, 0) + 24 };

  const howMadeModal = (
    <LibraryHowMadeModal
      open={howMadeOpen}
      title={item.title}
      provenance={provenance}
      meditationStyleFallback={item.meditationStyle}
      onClose={() => setHowMadeOpen(false)}
    />
  );

  /* ---------------- Mobile ---------------- */
  const [stickyBarVisible, setStickyBarVisible] = useState(false);
  const stickySentinelRef = useRef<HTMLDivElement | null>(null);
  const editMixBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (location.hash !== "#journal") return;
    if (isMobile) setMobileTab("journal");
    const timer = window.setTimeout(() => {
      document.getElementById("meditation-journal")?.scrollIntoView({ block: "start" });
    }, 60);
    return () => window.clearTimeout(timer);
  }, [location.hash, isMobile, journalRows.length]);

  /* Was: setLibraryDetailTitle(item.title) in the header crumb
     (consciously-meditation-detail-mobile — breadcrumb stays at Library). */

  useEffect(() => {
    if (!isMobile) {
      setStickyBarVisible(false);
      return;
    }
    const sentinel = stickySentinelRef.current;
    if (!sentinel) return;
    const root =
      sentinel.closest("[data-app-scroll-root]") ??
      document.querySelector("[data-app-scroll-root]");
    const io = new IntersectionObserver(
      ([entry]) => {
        setStickyBarVisible(!(entry?.isIntersecting ?? true));
      },
      {
        root: root instanceof Element ? root : null,
        rootMargin: "0px 0px 0px 0px",
        threshold: 0,
      },
    );
    io.observe(sentinel);
    return () => io.disconnect();
  }, [isMobile, item.s3Key]);

  /*
   * Previous sticky title+tabs band under the header — replaced by header
   * title crumb + sub-pill tabs (consciously-mobile-header-subtabs-v2), then
   * restored under the top card (consciously-meditation-detail-mobile).
   */

  if (isMobile) {
    const meta: ReactNode[] = [];
    if (voice) {
      meta.push(
        <span key="voice" className="inline-flex min-w-0 items-center gap-2">
          <VoiceAvatar name={voice} src={item.speakerPortraitUrl} px={18} />
          <span className="truncate">{voice}</span>
        </span>,
      );
    }
    const dateShort = item.createdAt
      ? new Date(item.createdAt).toLocaleDateString(undefined, {
          day: "numeric",
          month: "short",
        })
      : "";
    if (dateShort && dateShort !== "Invalid Date") {
      meta.push(<span key="date">{dateShort}</span>);
    }
    if (showStars) {
      meta.push(
        <Stars
          key="stars"
          rating={item.rating}
          px={13}
          editable={canRate}
          busy={ratingBusy}
          onRating={onRating}
        />,
      );
    }

    const tabOptions: { id: MobileTab; label: string }[] = [
      { id: "script", label: "Script" },
      { id: "details", label: "Details" },
      {
        id: "journal",
        label: journalRows.length ? `Journal · ${journalRows.length}` : "Journal",
      },
    ];
    const stickyTabLabels: { id: MobileTab; label: string }[] = [
      { id: "script", label: "Script" },
      { id: "details", label: "Details" },
      {
        id: "journal",
        label: journalRows.length ? `Journal · ${journalRows.length}` : "Journal",
      },
    ];

    function selectMobileTab(next: MobileTab) {
      setMobileTab(next);
    }

    const eyebrowLine = [eyebrowType, hasDuration ? durationLabel.toUpperCase() : ""]
      .filter(Boolean)
      .join(" · ");

    const canEditMix =
      own && item.liveMix === true && Boolean(item.sk) && Boolean(props.onOpenMix);
    const stickyPadPx = stickyBarVisible ? (isPlaying ? 34 : 44 + 34) : 0;

    return (
      <div className="relative flex flex-col gap-3 px-3 pt-0" style={stripPad}>
        {/* Sticky compact bar under the floating header (consciously-meditation-detail-mobile). */}
        {stickyBarVisible ? (
          <div
            className="fixed left-0 right-0 z-[125] border-b border-border bg-background"
            style={{ top: "var(--app-header-h)" }}
          >
            {!isPlaying ? (
              <div className="flex h-11 items-center gap-3 px-3">
                <p className="min-w-0 flex-1 truncate font-display text-[17px] leading-tight text-foreground">
                  {item.title}
                </p>
                <button
                  type="button"
                  aria-label={isPlaying ? "Pause" : "Play"}
                  onClick={onPlay}
                  className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/10 text-on-accent"
                  style={PRIMARY_ACCENT_FILL_STYLE}
                >
                  {isPlaying ? (
                    <Pause className="size-3" fill="currentColor" strokeWidth={0} aria-hidden />
                  ) : (
                    <Play className="size-3 translate-x-px" fill="currentColor" strokeWidth={0} aria-hidden />
                  )}
                </button>
              </div>
            ) : null}
            <div className="flex h-[34px] items-end gap-5 px-3">
              {stickyTabLabels.map((tab) => {
                const active = mobileTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => selectMobileTab(tab.id)}
                    className={`relative h-full cursor-pointer pb-1.5 text-[13px] font-semibold ${
                      active ? "text-foreground" : "text-muted"
                    }`}
                  >
                    {tab.label}
                    {active ? (
                      <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-accent" />
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {/*
         * Was: MobileHeaderSubPillPortal tabs above the artwork
         * (consciously-meditation-detail-mobile → under the top card).
         */}

        <div className={`${CARD} overflow-hidden`}>
          <div className="aspect-[16/10] w-full bg-muted/35 sm:h-[200px] sm:aspect-auto">
            {cover}
          </div>
          <div className="flex flex-col gap-2.5 p-4">
            {eyebrowLine ? (
              <span className={SECTION_LABEL}>{eyebrowLine}</span>
            ) : null}
            <h1 className="font-display text-[26px] font-normal leading-[1.2] text-foreground">
              {item.title}
            </h1>
            <div ref={stickySentinelRef} aria-hidden className="h-px w-full" />
            {meta.length > 0 ? (
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                {meta.map((m, i) => (
                  <span key={i} className="inline-flex items-center gap-2">
                    {i > 0 ? <span aria-hidden>·</span> : null}
                    {m}
                  </span>
                ))}
              </span>
            ) : null}
            <div className="flex gap-2">
              <PlayButton
                compact
                isPlaying={isPlaying}
                durationLabel={null}
                onClick={onPlay}
              />
              {canEditMix ? (
                <IconCircleButton
                  label="Edit mix"
                  buttonRef={editMixBtnRef}
                  onClick={() => {
                    if (editMixBtnRef.current) props.onOpenMix?.(editMixBtnRef.current);
                  }}
                >
                  <SquarePen
                    className="size-4 text-accent-link"
                    strokeWidth={2}
                    aria-hidden
                  />
                </IconCircleButton>
              ) : null}
              {heart}
              {menu}
            </div>
          </div>
        </div>

        <CardSegmentTabs
          aria-label="Meditation sections"
          value={mobileTab}
          onChange={selectMobileTab}
          equalWidth
          options={tabOptions}
        />

        <div
          ref={tabPanelRef}
          style={stickyPadPx > 0 ? { scrollMarginTop: stickyPadPx } : undefined}
        >
          {mobileTab === "script" ? (
            <ScriptCard
              chunks={chunks}
              wordCount={wordCount}
              mobile
              activeIndex={activeIndex}
              scrollMarginTopPx={stickyPadPx}
              onSeekChunk={timed ? handleSeekChunk : undefined}
            />
          ) : null}
          {mobileTab === "details" ? (
            <div className="flex flex-col gap-3">
              {/* Was: duplicate title above Sound & voice (detail-mobile → title on top card). */}
              {own ? <MadeFromCard item={item} /> : null}
              <SoundVoiceCard item={item} soundscapeName={soundscapeName} />
            </div>
          ) : null}
          {mobileTab === "journal" ? (
            <JournalEntriesCard
              rows={journalRows}
              meditationId={meditationId}
              onReflect={onReflect}
              mobile
            />
          ) : null}
        </div>
        {howMadeModal}
      </div>
    );
  }

  /* ---------------- Desktop ---------------- */
  const metaParts: ReactNode[] = [];
  if (voice) {
    metaParts.push(
      <span key="voice" className="flex items-center gap-1.5">
        <VoiceAvatar name={voice} src={item.speakerPortraitUrl} px={22} />
        {voice}
      </span>,
    );
  }
  if (soundscapeName) metaParts.push(<span key="sound">{soundscapeName}</span>);
  if (showStars) {
    metaParts.push(
      <span key="stars" className="flex items-center gap-1.5">
        <Stars
          rating={item.rating}
          px={16}
          editable={canRate}
          busy={ratingBusy}
          onRating={onRating}
        />
        <span className="text-muted">Your rating</span>
      </span>,
    );
  }

  const description = item.description?.trim();
  const made = item.createdAt ? formatWhen(item.createdAt) : "";

  return (
    <div className="mt-2 flex flex-col gap-3.5" style={stripPad}>
      <div className={CARD}>
        <div className="flex gap-7 p-6">
          <span className="block h-[240px] w-[240px] shrink-0 overflow-hidden rounded-[14px] bg-muted/35">
            {cover}
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-3">
            <span className="flex items-center gap-2">
              {eyebrowType ? (
                <span className="text-[10px] font-semibold uppercase tracking-[1.4px] text-accent-link">
                  {eyebrowType}
                </span>
              ) : null}
              {made && made !== "—" ? (
                <span className="text-xs text-muted">· Made {made}</span>
              ) : null}
            </span>
            <h1 className="font-display text-[34px] font-normal leading-[1.15] text-foreground">
              {item.title}
            </h1>
            {description ? (
              <p className="max-w-[720px] text-[15px] leading-[1.6] text-foreground/80">
                {description}
              </p>
            ) : null}
            {metaParts.length > 0 ? (
              <div className="flex flex-wrap items-center gap-3.5 text-[13px] text-foreground/80">
                {metaParts.map((p, i) => (
                  <span key={i} className="inline-flex items-center gap-3.5">
                    {i > 0 ? (
                      <span aria-hidden className="text-border">
                        |
                      </span>
                    ) : null}
                    {p}
                  </span>
                ))}
              </div>
            ) : null}
            <div className="mt-auto flex flex-wrap items-center gap-2.5 pt-2">
              <PlayButton
                isPlaying={isPlaying}
                durationLabel={hasDuration ? durationLabel : null}
                onClick={onPlay}
              />
              <button
                type="button"
                onClick={onReflect}
                className={`${OUTLINE_BTN} h-11 px-4`}
              >
                <SquarePen
                  className="size-4 text-accent-link"
                  strokeWidth={2}
                  aria-hidden
                />
                Reflect
              </button>
              {heart}
              {menu}
            </div>
          </div>
        </div>
      </div>

      <div className="flex items-start gap-5">
        <ScriptCard
          chunks={chunks}
          wordCount={wordCount}
          mobile={false}
          activeIndex={activeIndex}
          onSeekChunk={timed ? handleSeekChunk : undefined}
        />
        <aside className="flex w-[320px] shrink-0 flex-col gap-3.5">
          {own ? <MadeFromCard item={item} /> : null}
          <SoundVoiceCard item={item} soundscapeName={soundscapeName} />
          <JournalEntriesCard
            rows={journalRows}
            meditationId={meditationId}
            onReflect={onReflect}
          />
        </aside>
      </div>
      {howMadeModal}
    </div>
  );
}
