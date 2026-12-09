/**
 * Meditation now-playing viewer
 * (rebuild + script-motion: scrubber head, fixed script panel, line animation).
 *
 * Frame rules (do not break):
 * - Card bottom always = mini-player strip bottom.
 * - In-flow strut = square art + base chrome → art top never moves on toggle.
 * - Show/hide only grows the absolute navy panel up over the art.
 */

import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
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

function sameSpokenLine(a: string, b: string): boolean {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/[.!?…]+$/g, "")
      .replace(/\s+/g, " ")
      .trim();
  return norm(a) === norm(b);
}

/** Title is spoken before the body. Show it at 0:00 until the first script line. */
function withSpokenTitleLine(lines: TimedLine[], title: string | null | undefined): TimedLine[] {
  const name = (title ?? "").trim();
  if (!name || lines.length === 0) return lines;
  const first = lines[0]!;
  if (first.startMs <= 0 || sameSpokenLine(first.text, name)) return lines;
  return [{ index: -1, text: name, startMs: 0, endMs: first.startMs }, ...lines];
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

/** Full script list. Follow point is 30% down; no top padding. */
function ScriptLyrics({
  lines,
  activePos,
  playing,
  scrubbing,
  followNonce,
  onSeek,
}: {
  lines: TimedLine[];
  activePos: number;
  playing: boolean;
  scrubbing: boolean;
  followNonce: number;
  onSeek: (line: TimedLine) => void;
}) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const rowRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const userScrollingRef = useRef(false);
  const pointerRef = useRef(false);
  const progRef = useRef(false);
  const activeRef = useRef(activePos);
  const restTimer = useRef<number | null>(null);
  const returnTimer = useRef<number | null>(null);
  const progTimer = useRef<number | null>(null);
  const [viewH, setViewH] = useState(0);
  activeRef.current = activePos;

  const clearTimer = (timer: { current: number | null }) => {
    if (timer.current != null) window.clearTimeout(timer.current);
    timer.current = null;
  };

  const scrollToPos = (pos: number, smooth: boolean) => {
    const scroller = scrollerRef.current;
    const row = rowRefs.current[pos];
    if (!scroller || !row) return;
    const top = Math.max(0, row.offsetTop - scroller.clientHeight * 0.3);
    progRef.current = true;
    clearTimer(progTimer);
    scroller.scrollTo({ top, behavior: smooth ? "smooth" : "auto" });
    progTimer.current = window.setTimeout(() => {
      progRef.current = false;
    }, smooth ? 700 : 50);
  };

  const stopSmooth = () => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    progRef.current = true;
    scroller.scrollTo({ top: scroller.scrollTop, behavior: "auto" });
    clearTimer(progTimer);
    progTimer.current = window.setTimeout(() => {
      progRef.current = false;
    }, 50);
  };

  function armReturn() {
    clearTimer(returnTimer);
    returnTimer.current = window.setTimeout(() => {
      userScrollingRef.current = false;
      requestAnimationFrame(() => scrollToPos(activeRef.current, true));
    }, 3000);
  }

  function armRest() {
    clearTimer(restTimer);
    restTimer.current = window.setTimeout(() => {
      if (pointerRef.current) return;
      armReturn();
    }, 150);
  }

  function beginUserScroll() {
    userScrollingRef.current = true;
    clearTimer(returnTimer);
    clearTimer(restTimer);
    stopSmooth();
  }

  useLayoutEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const measure = () => setViewH(el.clientHeight);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const jumped = useRef(false);
  useLayoutEffect(() => {
    if (viewH <= 0 || jumped.current) return;
    jumped.current = true;
    requestAnimationFrame(() => scrollToPos(activeRef.current, false));
  }, [viewH]);

  useEffect(() => {
    if (!scrubbing) return;
    userScrollingRef.current = false;
    clearTimer(restTimer);
    clearTimer(returnTimer);
  }, [scrubbing]);

  const prevPos = useRef(activePos);
  useEffect(() => {
    if (prevPos.current === activePos) return;
    prevPos.current = activePos;
    if (userScrollingRef.current) return;
    if (!playing && !scrubbing) return;
    requestAnimationFrame(() => scrollToPos(activePos, true));
  }, [activePos, playing, scrubbing]);

  const skipPlay = useRef(true);
  useEffect(() => {
    if (skipPlay.current) {
      skipPlay.current = false;
      return;
    }
    if (!playing) return;
    userScrollingRef.current = false;
    clearTimer(restTimer);
    clearTimer(returnTimer);
    requestAnimationFrame(() => scrollToPos(activeRef.current, true));
  }, [playing]);

  useEffect(() => {
    if (followNonce === 0) return;
    userScrollingRef.current = false;
    clearTimer(restTimer);
    clearTimer(returnTimer);
    requestAnimationFrame(() => scrollToPos(activeRef.current, true));
  }, [followNonce]);

  useEffect(() => {
    return () => {
      clearTimer(restTimer);
      clearTimer(returnTimer);
      clearTimer(progTimer);
    };
  }, []);

  let lastSection: string | undefined;
  const mask =
    "linear-gradient(to bottom, black 0, black calc(100% - 40px), transparent 100%)";
  const rowEase =
    "opacity 400ms cubic-bezier(0, 0, 0.2, 1), transform 400ms cubic-bezier(0, 0, 0.2, 1), background-color 300ms ease-out, box-shadow 300ms ease-out";

  return (
    <div
      ref={scrollerRef}
      className="np-script-list relative min-h-0 w-full flex-1 overflow-y-auto overscroll-contain"
      style={{
        scrollbarWidth: "none",
        paddingTop: 0,
        paddingBottom: viewH * 0.7,
        maskImage: mask,
        WebkitMaskImage: mask,
      }}
      onPointerDown={() => {
        pointerRef.current = true;
        beginUserScroll();
      }}
      onPointerUp={() => {
        pointerRef.current = false;
        armRest();
      }}
      onPointerCancel={() => {
        pointerRef.current = false;
        armRest();
      }}
      onWheel={() => {
        beginUserScroll();
        armRest();
      }}
      onScroll={() => {
        if (progRef.current) {
          clearTimer(progTimer);
          progTimer.current = window.setTimeout(() => {
            progRef.current = false;
          }, 180);
          return;
        }
        if (!userScrollingRef.current && !pointerRef.current) return;
        userScrollingRef.current = true;
        clearTimer(returnTimer);
        armRest();
      }}
    >
      <div className="flex flex-col gap-[14px]">
        {lines.map((line, pos) => {
          const showSection = Boolean(line.section && line.section !== lastSection);
          if (line.section) lastSection = line.section;
          const current = pos === activePos;
          return (
            <div key={line.index} className="flex flex-col gap-[14px]">
              {showSection ? (
                <p className="pl-[54px] text-[10.5px] font-semibold uppercase tracking-[1.4px] text-accent/70">
                  {line.section}
                </p>
              ) : null}
              <button
                type="button"
                ref={(el) => {
                  rowRefs.current[pos] = el;
                }}
                onClick={() => {
                  userScrollingRef.current = false;
                  clearTimer(restTimer);
                  clearTimer(returnTimer);
                  onSeek(line);
                }}
                className="flex w-full cursor-pointer gap-3 rounded-xl text-left"
                style={{
                  opacity: current ? 1 : 0.38,
                  transform: current ? "scale(1)" : "scale(0.92)",
                  transformOrigin: "left center",
                  backgroundColor: current
                    ? "color-mix(in srgb, var(--accent) 14%, transparent)"
                    : "transparent",
                  boxShadow: current
                    ? "inset 3px 0 0 var(--accent)"
                    : "inset 3px 0 0 transparent",
                  padding: "9px 10px 9px 12px",
                  transition: rowEase,
                }}
              >
                <span
                  className={`w-[30px] shrink-0 pt-1 text-[11.5px] tabular-nums ${
                    current ? "text-accent" : "text-[#F6F1E7]/70"
                  }`}
                >
                  {formatChunkClock(line.startMs)}
                </span>
                <span className="min-w-0 text-[16px] leading-[1.5] text-[#F6F1E7]">
                  {line.text}
                </span>
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/*
 * --- Commented out (lyrics-v2). Do not delete. ---
 * Three-slot script area (script-motion §2–3) and the navy panel that grew
 * up over the artwork. Show script is now the full list inside the same card.
 *
 * function scriptShift(activePos, len) {
 *   if (activePos <= 0) return 0;
 *   if (activePos >= len - 1) return -Math.max(0, len - 3) * SCRIPT_PITCH;
 *   return -(activePos - 1) * SCRIPT_PITCH;
 * }
 * ScriptFollowLines: equal rows, current line centered in the middle row,
 * translateY by one pitch. Hidden state overlaid that list on the artwork
 * with margin / paddingTop 100 and a navy fade.
 */

/* function ScriptFollowLines(...) { equal-row three-slot list — see note above } */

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
  /** Same bottom as the floating mini-player strip — always. */
  const [stripBottomPx, setStripBottomPx] = useState(0);

  const [scrubbing, setScrubbing] = useState(false);
  const [scrubSec, setScrubSec] = useState(0);
  const [followNonce, setFollowNonce] = useState(0);
  const trackRef = useRef<HTMLDivElement | null>(null);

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
  const liveSec = Math.max(0, playbackTimeSeconds);
  const nowSec = scrubbing ? scrubSec : liveSec;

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
    () => withSpokenTitleLine(linesWithTiming(chunks, voiceSec), item?.title),
    [chunks, voiceSec, item?.title],
  );
  const playing = Boolean(item?.s3Key && playingS3Key === item.s3Key);
  const active = activeLineAt(lines, nowSec);
  const activeIndex = active?.index ?? null;
  const activePos =
    activeIndex == null
      ? 0
      : Math.max(
          0,
          lines.findIndex((c) => c.index === activeIndex),
        );
  const breaks = useMemo(() => sectionBreakSecs(lines), [lines]);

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
  const showScript = scriptMode === "preview" || scriptMode === "full";
  const headPx = scrubbing ? 18 : 14;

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
    setFollowNonce((n) => n + 1);
  }

  function secFromClientX(clientX: number): number {
    const el = trackRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    const t = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    return t * sessionSec;
  }

  function onScrubPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const sec = secFromClientX(e.clientX);
    setScrubbing(true);
    setScrubSec(sec);
  }

  function onScrubPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    if (!scrubbing) return;
    setScrubSec(secFromClientX(e.clientX));
  }

  function onScrubPointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    if (!scrubbing) return;
    const sec = secFromClientX(e.clientX);
    setScrubSec(sec);
    setScrubbing(false);
    seekTo(sec);
    setFollowNonce((n) => n + 1);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* */
    }
  }

  function progressBlock(captureRef: boolean) {
    return (
    <div className="flex flex-col gap-1.5">
      {/* 44px touch target; track stays visually 4px */}
      <div
        ref={captureRef ? trackRef : undefined}
        role="slider"
        aria-valuemin={0}
        aria-valuemax={Math.round(sessionSec)}
        aria-valuenow={Math.round(nowSec)}
        aria-label="Playback position"
        tabIndex={0}
        className="relative flex h-11 w-full cursor-pointer touch-none items-center"
        onPointerDown={onScrubPointerDown}
        onPointerMove={onScrubPointerMove}
        onPointerUp={onScrubPointerUp}
        onPointerCancel={onScrubPointerUp}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") {
            seekTo(Math.min(sessionSec, liveSec + 5));
            setFollowNonce((n) => n + 1);
          }
          if (e.key === "ArrowLeft") {
            seekTo(Math.max(0, liveSec - 5));
            setFollowNonce((n) => n + 1);
          }
        }}
      >
        <div className="relative h-1 w-full rounded-full bg-[#F6F1E7]/[0.18]">
          <div
            className="absolute inset-y-0 left-0 rounded-full bg-accent"
            style={{ width: `${progress * 100}%` }}
          />
          {breaks.map((sec) => {
            const left = Math.min(100, Math.max(0, (sec / sessionSec) * 100));
            return (
              <span
                key={sec}
                aria-hidden
                className="pointer-events-none absolute top-1/2 h-2 w-0.5 -translate-x-1/2 -translate-y-1/2 bg-[#F6F1E7]/[0.45]"
                style={{ left: `${left}%` }}
              />
            );
          })}
          {/* Scrubber head at end of gold fill */}
          <span
            aria-hidden
            className="pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent"
            style={{
              left: `${progress * 100}%`,
              width: headPx,
              height: headPx,
              boxShadow: "0 0 0 4px color-mix(in srgb, var(--accent) 25%, transparent)",
              transition: scrubbing
                ? "width 80ms ease-out, height 80ms ease-out"
                : "width 120ms ease-out, height 120ms ease-out",
            }}
          />
        </div>
      </div>
      <div className="flex items-center justify-between text-[11.5px] tabular-nums text-[#F6F1E7]/60">
        <span>{formatAudioClock(nowSec)}</span>
        <span>{formatAudioClock(sessionSec)}</span>
      </div>
    </div>
  );
  }

  function controlsRow() {
    return (
    <div className="flex items-center justify-between gap-3">
      <div className="flex min-w-0 flex-wrap items-center gap-x-[18px] gap-y-1">
        <button
          type="button"
          onClick={() =>
            showScript ? setShowScript(false) : setShowScript(true)
          }
          className="inline-flex cursor-pointer items-center gap-1.5 text-[14px] font-semibold text-accent"
        >
          <AlignLeft className="size-3.5" strokeWidth={2} aria-hidden />
          {showScript ? "Hide script" : "Show script"}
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
  }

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

  const fade = "opacity 250ms ease-out";

  return createPortal(
    <div className="fixed inset-0 z-[220]" onClick={onClose}>
      <style>
        {`.np-script-list::-webkit-scrollbar{display:none}`}
      </style>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Now playing"
        className="absolute left-[14px] right-[14px] flex w-auto max-w-none flex-col overflow-hidden rounded-[22px] text-[#F6F1E7] shadow-[0_30px_80px_rgba(0,0,0,0.5)]"
        style={{
          backgroundColor: NAVY,
          bottom: stripBottomPx,
          maxHeight: `calc(100dvh - var(--app-header-h) - ${stripBottomPx}px - 12px)`,
          height: "auto",
        }}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="relative w-full">
          {/* Script hidden — in flow, so the card bounds stay put. */}
          <div
            style={{
              opacity: showScript ? 0 : 1,
              transition: fade,
              pointerEvents: showScript ? "none" : "auto",
            }}
          >
            {artwork}
            <div className="flex flex-col gap-2.5 bg-[#0E1626] px-[18px] pb-[18px] pt-4">
              {eyebrowEl}
              {titleEl}
              {progressBlock(!showScript)}
              {controlsRow()}
            </div>
          </div>

          {/*
            Commented out (lyrics-v2), do not delete:
            the navy panel that grew up over the artwork and hosted the
            three-slot ScriptFollowLines list (paddingTop 100, fade, grid-rows).
          */}

          <div
            className="absolute inset-0 flex h-full min-h-0 flex-col overflow-hidden bg-[#0E1626] px-[18px] pb-[18px] pt-4"
            style={{
              opacity: showScript ? 1 : 0,
              transition: fade,
              pointerEvents: showScript ? "auto" : "none",
            }}
          >
            <div className="flex shrink-0 items-center gap-3">
              <button
                type="button"
                aria-label="Hide script"
                onClick={() => setShowScript(false)}
                className="relative size-[52px] shrink-0 overflow-hidden rounded-[12px]"
              >
                {cover ? (
                  <img src={cover} alt="" className="block h-full w-full object-cover" />
                ) : (
                  <span className="block h-full w-full bg-gradient-to-br from-[#2a3c5a] to-[#0E1626]" />
                )}
              </button>
              <div className="min-w-0 flex-1">
                {eyebrow ? (
                  <p className="text-[11px] font-semibold uppercase tracking-[1.4px] text-accent">
                    {eyebrow}
                  </p>
                ) : null}
                <p className="font-display text-[16.5px] leading-[1.25] text-[#F6F1E7]">
                  {item.title?.trim() || "Untitled"}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={onClose}
                className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#F6F1E7]/[0.12] text-[#F6F1E7]"
              >
                <X className="size-4" strokeWidth={1.8} />
              </button>
            </div>
            <div className="my-3 h-px shrink-0 bg-[#F6F1E7]/[0.12]" />
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              {showScript ? (
                <ScriptLyrics
                  lines={lines}
                  activePos={activePos}
                  playing={playing}
                  scrubbing={scrubbing}
                  followNonce={followNonce}
                  onSeek={seekChunk}
                />
              ) : null}
            </div>
            <div className="flex shrink-0 flex-col gap-2.5 pt-1">
              {progressBlock(showScript)}
              {controlsRow()}
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
