/**
 * Full-screen story slideshow — same chrome language as the vision-board
 * viewer: square picture on top, dark panel below with eyebrow, two-line
 * narration, progress with section marks, pause/play.
 */

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { Pause, Play, X } from "lucide-react";
import { useLibraryPlayer } from "@/components/library-player-provider";
import {
  loadIdeateVisionBoardStore,
  type VisionBoardItem,
} from "@/lib/ideate-vision-board";
import { loadIdeateStore } from "@/lib/plan-ideate-store";
import { type StoryVersion } from "@/lib/manifesto-story";
import {
  isLibraryStoryItem,
  resolveNarratedStoryPlacement,
} from "@/lib/manifesto-story-placement";
import { isDemoIdeateDream } from "@/lib/ideate-demo-seed";
import {
  activePageForChunk,
  activePictureIndex,
  buildSlideshowSections,
  ensureStorySlideshowMeta,
  paginateChunkToTwoLines,
  visionPictureUrl,
  visionPicturesForLifeArea,
  type StorySlideshowSection,
  type StoryTextPage,
} from "@/lib/story-slideshow";
import {
  scriptChunksFromLibraryItem,
  scriptChunksHaveTimings,
  type ScriptChunk,
} from "@/lib/library-meditation-detail";
import { formatAudioClock } from "@consciously/common";
import {
  listLibraryMeditations,
  type LibraryMeditationItem,
} from "@/lib/medimade-api";

function StagePicture({ src, fading }: { src: string; fading?: boolean }) {
  if (!src) {
    return <div className="absolute inset-0 bg-[#0E1626]" />;
  }
  return (
    <div
      className={`absolute inset-0 transition-opacity duration-700 ${
        fading ? "opacity-0" : "opacity-100"
      }`}
    >
      <img
        src={src}
        alt=""
        aria-hidden
        className="pointer-events-none absolute -inset-10 h-[calc(100%+5rem)] w-[calc(100%+5rem)] max-w-none object-cover brightness-[0.45] saturate-110 blur-[36px]"
      />
      <div className="absolute inset-0 flex items-center justify-center p-3">
        <img
          src={src}
          alt=""
          draggable={false}
          className="h-full w-full rounded-[4px] object-contain shadow-[0_20px_60px_rgba(0,0,0,0.45)]"
        />
      </div>
    </div>
  );
}

function useTextMeasure(font: string) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  return useCallback(
    (text: string) => {
      if (typeof document === "undefined") return text.length * 8;
      if (!canvasRef.current) canvasRef.current = document.createElement("canvas");
      const ctx = canvasRef.current.getContext("2d");
      if (!ctx) return text.length * 8;
      ctx.font = font;
      return ctx.measureText(text).width;
    },
    [font],
  );
}

export function StorySlideshow({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const {
    nowPlaying,
    playingS3Key,
    playbackTimeSeconds,
    toggleCurrent,
    seekTo,
  } = useLibraryPlayer();
  const [version, setVersion] = useState<StoryVersion | null>(null);
  const [libraryItem, setLibraryItem] = useState<LibraryMeditationItem | null>(
    null,
  );
  const [ready, setReady] = useState(false);
  const [lineWidth, setLineWidth] = useState(0);
  const textBoxRef = useRef<HTMLDivElement | null>(null);
  const touchStartX = useRef<number | null>(null);
  const measure = useTextMeasure(
    '400 15px ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif',
  );

  const playing =
    Boolean(nowPlaying) &&
    Boolean(playingS3Key) &&
    nowPlaying?.s3Key === playingS3Key;
  const durationSec = Math.max(
    1,
    nowPlaying?.durationSeconds ??
      libraryItem?.durationSeconds ??
      version?.narrationDurationSec ??
      1,
  );

  useEffect(() => {
    if (!open) return;
    let cancel = false;
    void (async () => {
      setReady(false);
      const libraryItems = await listLibraryMeditations().catch(() => []);
      if (cancel) return;
      const placement = resolveNarratedStoryPlacement(libraryItems);
      if (!placement) {
        onClose();
        return;
      }
      const lifeAreas = loadIdeateStore().dreams.filter(
        (d) => !isDemoIdeateDream(d),
      );
      const next = await ensureStorySlideshowMeta({
        version: placement.version,
        lifeAreas,
        libraryItem: placement.libraryItem,
      });
      if (cancel) return;
      setVersion(next);
      setLibraryItem(placement.libraryItem);
      setReady(true);
    })();
    return () => {
      cancel = true;
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  useLayoutEffect(() => {
    if (!open) return;
    const el = textBoxRef.current;
    if (!el) return;
    const report = () => setLineWidth(el.clientWidth);
    report();
    const ro = new ResizeObserver(report);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open, ready]);

  const lifeAreas = useMemo(
    () =>
      loadIdeateStore()
        .dreams.filter((d) => !isDemoIdeateDream(d))
        .map((d) => ({ id: d.id, title: d.title, visionText: d.visionText })),
    [version?.id, ready],
  );

  const sections: StorySlideshowSection[] = useMemo(() => {
    if (!version) return [];
    return buildSlideshowSections(version, lifeAreas, durationSec);
  }, [version, lifeAreas, durationSec]);

  const nowSec = playbackTimeSeconds;
  const sectionIndex = useMemo(() => {
    if (!sections.length) return 0;
    let idx = 0;
    for (let i = 0; i < sections.length; i++) {
      if (nowSec >= sections[i]!.startSec) idx = i;
    }
    return idx;
  }, [sections, nowSec]);
  const section = sections[sectionIndex] ?? null;

  const boardItems = loadIdeateVisionBoardStore().items;
  const pictures: VisionBoardItem[] = useMemo(() => {
    if (!section) return [];
    return visionPicturesForLifeArea(section.lifeAreaId, boardItems);
  }, [section?.lifeAreaId, section?.index, boardItems]);

  const picIndex = section
    ? activePictureIndex(
        Math.max(1, pictures.length),
        section.startSec,
        section.endSec,
        nowSec,
      )
    : 0;
  const picture = pictures[picIndex] ?? pictures[0] ?? null;
  const pictureUrl = picture ? visionPictureUrl(picture) : "";

  const chunks: ScriptChunk[] = useMemo(() => {
    if (!libraryItem) return [];
    return scriptChunksFromLibraryItem(libraryItem);
  }, [libraryItem]);

  const activeChunk = useMemo(() => {
    if (!scriptChunksHaveTimings(chunks)) return null;
    let hit = chunks[0] ?? null;
    for (const c of chunks) {
      if ((c.startMs ?? 0) / 1000 <= nowSec) hit = c;
    }
    return hit;
  }, [chunks, nowSec]);

  const chunkPages: StoryTextPage[] = useMemo(() => {
    if (!activeChunk || lineWidth < 40) {
      const fallback = (section?.text || "").trim();
      return fallback ? [{ text: fallback, weight: fallback.length }] : [];
    }
    return paginateChunkToTwoLines(activeChunk.text, measure, lineWidth);
  }, [activeChunk?.index, activeChunk?.text, lineWidth, measure, section?.text]);

  const chunkStartSec = (activeChunk?.startMs ?? 0) / 1000;
  const chunkEndSec = activeChunk
    ? (() => {
        const i = chunks.findIndex((c) => c.index === activeChunk.index);
        const next = i >= 0 ? chunks[i + 1] : null;
        if (next && typeof next.startMs === "number") return next.startMs / 1000;
        if (typeof activeChunk.endMs === "number") return activeChunk.endMs / 1000;
        return section?.endSec ?? durationSec;
      })()
    : section?.endSec ?? durationSec;

  const { page } = activePageForChunk(
    chunkPages,
    chunkStartSec,
    chunkEndSec,
    nowSec,
  );

  const [shownLine, setShownLine] = useState("");
  const [lineFade, setLineFade] = useState(true);
  useEffect(() => {
    const next = page.text.trim();
    if (next === shownLine) return;
    setLineFade(false);
    const t = window.setTimeout(() => {
      setShownLine(next);
      setLineFade(true);
    }, 180);
    return () => window.clearTimeout(t);
  }, [page.text, shownLine]);

  const [shownUrl, setShownUrl] = useState("");
  const [picFade, setPicFade] = useState(true);
  useEffect(() => {
    if (!pictureUrl || pictureUrl === shownUrl) {
      if (pictureUrl && !shownUrl) setShownUrl(pictureUrl);
      return;
    }
    setPicFade(false);
    const t = window.setTimeout(() => {
      setShownUrl(pictureUrl);
      setPicFade(true);
    }, 280);
    return () => window.clearTimeout(t);
  }, [pictureUrl, shownUrl]);

  const jumpSection = useCallback(
    (delta: number) => {
      if (!sections.length) return;
      const next = Math.min(
        sections.length - 1,
        Math.max(0, sectionIndex + delta),
      );
      const target = sections[next];
      if (!target) return;
      seekTo(target.startSec + 0.05);
    },
    [sections, sectionIndex, seekTo],
  );

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowRight") jumpSection(1);
      if (event.key === "ArrowLeft") jumpSection(-1);
      if (event.key === " ") {
        event.preventDefault();
        toggleCurrent();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose, jumpSection, toggleCurrent]);

  if (!open || typeof document === "undefined") return null;

  const eyebrow = section?.lifeAreaTitle
    ? `YOUR STORY · ${section.lifeAreaTitle}`
    : "YOUR STORY";
  const progress = Math.min(1, Math.max(0, nowSec / durationSec));

  return createPortal(
    <div
      className="fixed inset-x-0 bottom-0 top-[var(--app-header-h)] z-[220] flex bg-[rgba(10,14,24,0.5)] p-3 backdrop-blur-[2px] md:px-16 md:py-14"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Your story"
        className="relative flex h-full min-h-0 w-full flex-col overflow-hidden rounded-[20px] bg-[#0E1626] text-[#F6F1E7] shadow-[0_30px_80px_rgba(0,0,0,0.5)]"
        onClick={(event) => event.stopPropagation()}
        onTouchStart={(e) => {
          touchStartX.current = e.changedTouches[0]?.clientX ?? null;
        }}
        onTouchEnd={(e) => {
          const start = touchStartX.current;
          touchStartX.current = null;
          if (start == null) return;
          const end = e.changedTouches[0]?.clientX ?? start;
          const dx = end - start;
          if (Math.abs(dx) < 56) return;
          jumpSection(dx < 0 ? 1 : -1);
        }}
      >
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="absolute right-3 top-3 z-20 inline-flex size-9 cursor-pointer items-center justify-center rounded-full border border-white/20 bg-white/[0.08] md:right-3.5 md:top-3.5 md:size-10"
        >
          <X className="size-[17px]" strokeWidth={1.8} />
        </button>

        <div className="relative min-h-[200px] min-w-0 flex-1 overflow-hidden bg-[#0E1626]">
          {ready ? (
            <>
              {shownUrl ? <StagePicture src={shownUrl} fading={!picFade} /> : null}
              {pictureUrl && pictureUrl !== shownUrl ? (
                <StagePicture src={pictureUrl} fading={picFade} />
              ) : null}
              {!shownUrl && !pictureUrl ? (
                <div className="absolute inset-0 bg-gradient-to-br from-[#2a3c5a] via-[#1a2438] to-[#0E1626]" />
              ) : null}
            </>
          ) : (
            <div className="absolute inset-0 animate-pulse bg-[#121C30]" />
          )}
        </div>

        <div className="flex flex-col gap-3 bg-[#121C30] px-[18px] pb-[max(1rem,env(safe-area-inset-bottom))] pt-[18px]">
          <p className="text-[11px] font-bold uppercase tracking-[1.4px] text-accent">
            {eyebrow}
          </p>
          <div
            ref={textBoxRef}
            className="min-h-[2.6em] text-[15px] font-normal leading-[1.35] text-[#F6F1E7]"
          >
            <p
              className={`transition-opacity duration-300 ${
                lineFade ? "opacity-100" : "opacity-0"
              }`}
            >
              {shownLine || "\u00a0"}
            </p>
          </div>

          <div className="mt-1 flex items-center gap-3">
            <span className="w-10 shrink-0 text-xs tabular-nums text-[#F6F1E7]/60">
              {formatAudioClock(nowSec)}
            </span>
            <div className="relative h-1.5 min-w-0 flex-1 rounded-full bg-white/15">
              <div
                className="absolute inset-y-0 left-0 rounded-full bg-accent"
                style={{ width: `${progress * 100}%` }}
              />
              {sections.map((s) => {
                const left = Math.min(
                  100,
                  Math.max(0, (s.startSec / durationSec) * 100),
                );
                if (s.index === 0) return null;
                return (
                  <button
                    key={s.index}
                    type="button"
                    aria-label={`Section ${s.index + 1}`}
                    className="absolute top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 cursor-pointer rounded-full bg-[#F6F1E7]/80"
                    style={{ left: `${left}%` }}
                    onClick={() => seekTo(s.startSec + 0.05)}
                  />
                );
              })}
            </div>
            <span className="w-10 shrink-0 text-right text-xs tabular-nums text-[#F6F1E7]/60">
              {formatAudioClock(durationSec)}
            </span>
            <button
              type="button"
              aria-label={playing ? "Pause" : "Play"}
              onClick={() => toggleCurrent()}
              className="inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/25 bg-white/[0.08]"
            >
              {playing ? (
                <Pause className="size-4" />
              ) : (
                <Play className="size-4" fill="currentColor" />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export function isNowPlayingStory(
  item: LibraryMeditationItem | null | undefined,
): boolean {
  if (!item) return false;
  return isLibraryStoryItem(item);
}
