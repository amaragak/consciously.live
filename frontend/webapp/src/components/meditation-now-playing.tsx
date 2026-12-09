/**
 * Meditation now-playing viewer
 * (consciously-now-playing-rebuild).
 *
 * Frame rules (do not break):
 * - Card bottom always = mini-player strip bottom.
 * - In-flow strut = square art + base chrome → art top never moves on toggle.
 * - Show/hide only grows the absolute navy panel up over the art + fades script.
 */

import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { AlignLeft, Pause, Play, X } from "lucide-react";
import { useLibraryPlayer } from "@/components/library-player-provider";
import { SelectChevron } from "@/components/select-chevron";
import {
  formatLibraryMeditationDuration,
  libraryMeditationDisplaySeconds,
} from "@/components/library-meditation-card";
import {
  formatChunkClock,
  libraryMeditationDetailHref,
  scriptChunksFromLibraryItem,
  scriptChunksHaveTimings,
  type ScriptChunk,
} from "@/lib/library-meditation-detail";
import {
  libraryMeditationCategoryLabel,
  type LibraryMeditationItem,
} from "@/lib/medimade-api";
import { formatAudioClock } from "@consciously/common";
import { useRouter } from "@/lib/spa-nav";
import { isLibraryStoryItem } from "@/lib/manifesto-story-placement";
import { firstVisionArtworkForLifeArea } from "@/lib/story-slideshow";
import {
  APP_MOBILE_TAB_BAR_CHANGED,
  APP_MOBILE_TAB_BAR_GAP_PX,
  APP_MOBILE_TAB_BAR_H_PX,
  getAppMobileTabBarState,
} from "@/lib/app-mobile-tab-bar";

const SCRIPT_PREF_KEY = "consciously.meditation.nowPlaying.showScript";
const NAVY = "#0E1626";

type ScriptMode = "hidden" | "preview" | "full";

type TimedLine = ScriptChunk & { startMs: number };

function readScriptPref(): boolean {
  try {
    return window.localStorage.getItem(SCRIPT_PREF_KEY) === "1";
  } catch {
    return false;
  }
}

function writeScriptPref(on: boolean) {
  try {
    window.localStorage.setItem(SCRIPT_PREF_KEY, on ? "1" : "0");
  } catch {
    /* */
  }
}

/** Real timings when present; else estimate by character share of total length. */
function linesWithTiming(
  chunks: ScriptChunk[],
  totalSec: number,
): TimedLine[] {
  if (chunks.length === 0) return [];
  const span = Math.max(totalSec, 0.001) * 1000;
  if (scriptChunksHaveTimings(chunks)) {
    return chunks.map((c) => ({
      ...c,
      startMs: typeof c.startMs === "number" ? c.startMs : 0,
    }));
  }
  const weights = chunks.map((c) => Math.max(1, c.text.trim().length));
  const sum = weights.reduce((a, b) => a + b, 0);
  let acc = 0;
  return chunks.map((c, i) => {
    const startMs = Math.round((acc / sum) * span);
    acc += weights[i]!;
    return { ...c, startMs };
  });
}

function activeLineAt(lines: TimedLine[], nowSec: number): TimedLine | null {
  if (lines.length === 0) return null;
  const ms = nowSec * 1000;
  let hit = lines[0]!;
  for (const c of lines) {
    if (c.startMs > ms) break;
    hit = c;
  }
  return hit;
}

function sectionBreakSecs(lines: TimedLine[]): number[] {
  const out: number[] = [];
  let last: string | undefined;
  for (const c of lines) {
    if (!c.section || c.section === last) continue;
    last = c.section;
    if (c.startMs > 0) out.push(c.startMs / 1000);
  }
  return out;
}

export function MeditationNowPlaying({
  open,
  item,
  onClose,
}: {
  open: boolean;
  item: LibraryMeditationItem | null;
  onClose: () => void;
}) {
  const router = useRouter();
  const {
    playingS3Key,
    playbackTimeSeconds,
    toggleCurrent,
    seekTo,
  } = useLibraryPlayer();

  const [scriptMode, setScriptMode] = useState<ScriptMode>("hidden");
  const activeLineRef = useRef<HTMLButtonElement | null>(null);
  /** Same bottom as the floating mini-player strip — always. */
  const [stripBottomPx, setStripBottomPx] = useState(0);

  useEffect(() => {
    const sync = () => {
      const s = getAppMobileTabBarState();
      setStripBottomPx(
        s.visible
          ? s.bottomOffsetPx +
              APP_MOBILE_TAB_BAR_H_PX +
              APP_MOBILE_TAB_BAR_GAP_PX
          : 0,
      );
    };
    sync();
    window.addEventListener(APP_MOBILE_TAB_BAR_CHANGED, sync);
    return () => window.removeEventListener(APP_MOBILE_TAB_BAR_CHANGED, sync);
  }, []);

  useEffect(() => {
    if (!open) return;
    setScriptMode(readScriptPref() ? "preview" : "hidden");
  }, [open, item?.s3Key]);

  /* Strip publishes playbackTimeSeconds ~4×/sec (and on seek) — same source
     the detail Script tab uses for follow-along. */
  const nowSec = Math.max(0, playbackTimeSeconds);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === " ") {
        event.preventDefault();
        toggleCurrent();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose, toggleCurrent]);

  const chunks = useMemo(
    () => (item ? scriptChunksFromLibraryItem(item) : []),
    [item],
  );

  const sessionSec = Math.max(
    libraryMeditationDisplaySeconds(item ?? {}) ??
      item?.durationSeconds ??
      0,
    0.0001,
  );
  const voiceSec = Math.max(
    typeof item?.durationSeconds === "number" && item.durationSeconds > 0
      ? item.durationSeconds
      : sessionSec,
    0.0001,
  );

  const lines = useMemo(
    () => linesWithTiming(chunks, voiceSec),
    [chunks, voiceSec],
  );
  const playing = Boolean(item?.s3Key && playingS3Key === item.s3Key);
  const active = activeLineAt(lines, nowSec);
  const activeIndex = active?.index ?? null;
  const breaks = useMemo(() => sectionBreakSecs(lines), [lines]);

  const prevLine = useMemo(() => {
    if (activeIndex == null) return null;
    const i = lines.findIndex((c) => c.index === activeIndex);
    return i > 0 ? lines[i - 1] ?? null : null;
  }, [lines, activeIndex]);
  const nextLine = useMemo(() => {
    if (activeIndex == null) return null;
    const i = lines.findIndex((c) => c.index === activeIndex);
    return i >= 0 ? lines[i + 1] ?? null : null;
  }, [lines, activeIndex]);

  useEffect(() => {
    if (scriptMode !== "full" || activeIndex == null) return;
    activeLineRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "center",
    });
  }, [scriptMode, activeIndex]);

  if (!open || !item || typeof document === "undefined") return null;
  if (isLibraryStoryItem(item)) return null;

  const typeLabel = libraryMeditationCategoryLabel(item);
  const lengthLabel = formatLibraryMeditationDuration(item);
  const eyebrow = [
    typeLabel !== "—" ? typeLabel : "",
    lengthLabel !== "—" ? lengthLabel.toUpperCase() : "",
  ]
    .filter(Boolean)
    .join(" · ");
  /* Same source as Library meditation cards. */
  const cover =
    firstVisionArtworkForLifeArea(item.lifeAreaId)?.trim() ||
    item.coverImageUrl?.trim() ||
    "";
  const progress = Math.min(1, Math.max(0, nowSec / sessionSec));
  const showScript = scriptMode === "preview";
  const fullScript = scriptMode === "full";

  function setShowScript(on: boolean) {
    writeScriptPref(on);
    setScriptMode(on ? "preview" : "hidden");
  }

  function openDetails() {
    onClose();
    router.push(libraryMeditationDetailHref(item!));
  }

  function seekChunk(c: TimedLine) {
    seekTo(Math.max(0, c.startMs) / 1000);
  }

  function seekFromBar(clientX: number, el: HTMLElement) {
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const t = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    seekTo(t * sessionSec);
  }

  let lastSection: string | undefined;

  const progressBlock = (
    <div className="flex flex-col gap-1.5">
      <div
        role="slider"
        aria-valuemin={0}
        aria-valuemax={Math.round(sessionSec)}
        aria-valuenow={Math.round(nowSec)}
        aria-label="Playback position"
        tabIndex={0}
        className="relative h-1 w-full cursor-pointer rounded-full bg-[#F6F1E7]/[0.18]"
        onClick={(e) => seekFromBar(e.clientX, e.currentTarget)}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") {
            seekTo(Math.min(sessionSec, nowSec + 5));
          }
          if (e.key === "ArrowLeft") {
            seekTo(Math.max(0, nowSec - 5));
          }
        }}
      >
        <div
          className="absolute inset-y-0 left-0 rounded-full bg-accent"
          style={{ width: `${progress * 100}%` }}
        />
        {breaks.map((sec) => {
          const left = Math.min(100, Math.max(0, (sec / sessionSec) * 100));
          return (
            <button
              key={sec}
              type="button"
              aria-label="Section"
              className="absolute top-1/2 h-2 w-0.5 -translate-x-1/2 -translate-y-1/2 cursor-pointer bg-[#F6F1E7]/[0.45]"
              style={{ left: `${left}%` }}
              onClick={(e) => {
                e.stopPropagation();
                seekTo(sec + 0.05);
              }}
            />
          );
        })}
      </div>
      <div className="flex items-center justify-between text-[11.5px] tabular-nums text-[#F6F1E7]/60">
        <span>{formatAudioClock(nowSec)}</span>
        <span>{formatAudioClock(sessionSec)}</span>
      </div>
    </div>
  );

  const controlsRow = (
    <div className="flex items-center justify-between gap-3">
      <div className="flex min-w-0 flex-wrap items-center gap-x-[18px] gap-y-1">
        <button
          type="button"
          onClick={() =>
            showScript || fullScript
              ? setShowScript(false)
              : setShowScript(true)
          }
          className="inline-flex cursor-pointer items-center gap-1.5 text-[14px] font-semibold text-accent"
        >
          <AlignLeft className="size-3.5" strokeWidth={2} aria-hidden />
          {showScript || fullScript ? "Hide script" : "Show script"}
        </button>
        <button
          type="button"
          onClick={openDetails}
          className="inline-flex cursor-pointer items-center gap-0.5 text-[14px] font-semibold text-accent"
        >
          Open details
          <SelectChevron direction="right" className="text-accent" />
        </button>
      </div>
      <button
        type="button"
        aria-label={playing ? "Pause" : "Play"}
        onClick={() => toggleCurrent()}
        className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[#F6F1E7]/30 bg-transparent"
      >
        {playing ? (
          <Pause className="size-4 text-[#F6F1E7]" />
        ) : (
          <Play className="size-4 text-[#F6F1E7]" fill="currentColor" />
        )}
      </button>
    </div>
  );

  const eyebrowEl = eyebrow ? (
    <p className="text-[12px] font-semibold uppercase tracking-[1.6px] text-accent">
      {eyebrow}
    </p>
  ) : null;

  const titleEl = (
    <h1 className="font-display text-[20px] font-normal leading-[1.25] text-[#F6F1E7]">
      {item.title?.trim() || "Untitled"}
    </h1>
  );

  const scriptLines =
    lines.length > 0 ? (
      <button
        type="button"
        className="flex w-full cursor-pointer flex-col gap-2 text-left"
        onClick={() => setScriptMode("full")}
        aria-label="Open full script"
        tabIndex={showScript ? 0 : -1}
      >
        <p className="text-[13.5px] leading-[1.45] text-[#F6F1E7]/[0.38]">
          {prevLine?.text || "\u00a0"}
        </p>
        <p className="text-[16px] leading-[1.5] text-[#F6F1E7]">
          {active?.text || "\u00a0"}
        </p>
        <p className="text-[13.5px] leading-[1.45] text-[#F6F1E7]/[0.38]">
          {nextLine?.text || "\u00a0"}
        </p>
      </button>
    ) : (
      <p className="text-[13.5px] text-[#F6F1E7]/45">
        No script for this meditation.
      </p>
    );

  const artwork = (
    <div className="relative aspect-square w-full overflow-hidden">
      {cover ? (
        <img
          src={cover}
          alt=""
          draggable={false}
          className="block h-full w-full object-cover"
        />
      ) : (
        <div className="h-full w-full bg-gradient-to-br from-[#2a3c5a] via-[#1a2438] to-[#0E1626]" />
      )}
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="absolute right-3 top-3 z-10 inline-flex size-9 cursor-pointer items-center justify-center rounded-full bg-black/35 text-[#F6F1E7]"
      >
        <X className="size-[17px]" strokeWidth={1.8} />
      </button>
    </div>
  );

  return createPortal(
    <div className="fixed inset-0 z-[220]" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Now playing"
        className="absolute left-[14px] right-[14px] flex w-auto max-w-none flex-col overflow-hidden rounded-[22px] text-[#F6F1E7] shadow-[0_30px_80px_rgba(0,0,0,0.5)]"
        style={{
          backgroundColor: NAVY,
          bottom: stripBottomPx,
          maxHeight: `calc(100dvh - var(--app-header-h) - ${stripBottomPx}px - 12px)`,
          height: fullScript
            ? `calc(100dvh - var(--app-header-h) - ${stripBottomPx}px - 12px)`
            : "auto",
        }}
        onClick={(event) => event.stopPropagation()}
      >
        {fullScript ? (
          <>
            <div className="flex shrink-0 items-start gap-3 px-[18px] pb-3 pt-3.5">
              <button
                type="button"
                aria-label="Back to script preview"
                onClick={() => setScriptMode("preview")}
                className="relative size-[52px] shrink-0 overflow-hidden rounded-[10px]"
                style={{ backgroundColor: NAVY }}
              >
                {cover ? (
                  <img
                    src={cover}
                    alt=""
                    className="block h-full w-full object-cover"
                  />
                ) : (
                  <span className="block h-full w-full bg-gradient-to-br from-[#2a3c5a] to-[#0E1626]" />
                )}
              </button>
              <div className="min-w-0 flex-1 pt-0.5">
                {eyebrowEl}
                <p className="mt-0.5 line-clamp-2 font-display text-[16.5px] leading-[1.25] text-[#F6F1E7]">
                  {item.title?.trim() || "Untitled"}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={onClose}
                className="inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-black/35 text-[#F6F1E7]"
              >
                <X className="size-[17px]" strokeWidth={1.8} />
              </button>
            </div>
            <div className="mx-[18px] h-px shrink-0 bg-[#F6F1E7]/[0.12]" />
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-2 pt-1">
              {lines.map((c) => {
                const showSection = Boolean(
                  c.section && c.section !== lastSection,
                );
                if (c.section) lastSection = c.section;
                const activeLine = activeIndex === c.index;
                return (
                  <div key={c.index}>
                    {showSection ? (
                      <p className="px-3 pb-1 pt-3 text-[10.5px] font-semibold uppercase tracking-[1.4px] text-accent">
                        {c.section}
                      </p>
                    ) : null}
                    <button
                      ref={activeLine ? activeLineRef : undefined}
                      type="button"
                      onClick={() => seekChunk(c)}
                      className={`flex w-full gap-3 rounded-xl px-3 py-2.5 text-left ${
                        activeLine
                          ? "bg-[color-mix(in_srgb,var(--accent)_14%,transparent)] shadow-[inset_3px_0_0_var(--accent)]"
                          : ""
                      }`}
                    >
                      <span
                        className={`w-[30px] shrink-0 pt-[2px] text-[12px] tabular-nums ${
                          activeLine
                            ? "text-[#F6F1E7]/60"
                            : "text-[#F6F1E7]/45"
                        }`}
                      >
                        {formatChunkClock(c.startMs)}
                      </span>
                      <span
                        className={`text-[14px] leading-[1.5] ${
                          activeLine
                            ? "text-[#F6F1E7]"
                            : "text-[#F6F1E7]/70"
                        }`}
                      >
                        {c.text}
                      </span>
                    </button>
                  </div>
                );
              })}
            </div>
            <div className="flex shrink-0 flex-col gap-2.5 px-[18px] pb-[18px] pt-3">
              {progressBlock}
              {controlsRow}
            </div>
          </>
        ) : (
          /*
           * In-flow strut (art + base chrome) sets a fixed card height.
           * Visible navy is absolute, bottom-anchored — grows up over art when
           * script shows. Art top + card bottom never move.
           */
          <div className="relative w-full shrink-0">
            {artwork}
            {/*
              Invisible strut: art sibling with the hidden-state chrome height only.
              Keeps card height fixed so art top never jumps when script opens.
            */}
            <div
              className="invisible pointer-events-none flex flex-col gap-2.5 px-[18px] pb-[18px] pt-4"
              aria-hidden
            >
              {eyebrow ? (
                <p className="text-[12px] font-semibold uppercase tracking-[1.6px]">
                  {eyebrow}
                </p>
              ) : null}
              <h1 className="font-display text-[20px] font-normal leading-[1.25]">
                {item.title?.trim() || "Untitled"}
              </h1>
              <div className="flex flex-col gap-1.5">
                <div className="h-1 w-full" />
                <div className="h-[11.5px]" />
              </div>
              <div className="flex items-center justify-between gap-3">
                <div className="h-[20px] flex-1" />
                <div className="size-11 shrink-0" />
              </div>
            </div>

            {/* Visible navy — bottom-locked to strut; grows upward only */}
            <div
              className="absolute inset-x-0 bottom-0 z-[1] flex flex-col gap-2.5 px-[18px] pb-[18px] transition-[padding,background] duration-[250ms] ease-out"
              style={
                showScript
                  ? {
                      paddingTop: 100,
                      backgroundImage: `linear-gradient(to bottom, transparent 0%, ${NAVY} 100px)`,
                    }
                  : {
                      paddingTop: 16,
                      backgroundColor: NAVY,
                    }
              }
            >
              {eyebrowEl}
              {titleEl}

              <div
                className={`grid transition-[grid-template-rows,opacity] duration-[250ms] ease-out ${
                  showScript
                    ? "grid-rows-[1fr] opacity-100"
                    : "grid-rows-[0fr] opacity-0"
                }`}
              >
                <div className="min-h-0 overflow-hidden">{scriptLines}</div>
              </div>

              {progressBlock}
              {controlsRow}
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
