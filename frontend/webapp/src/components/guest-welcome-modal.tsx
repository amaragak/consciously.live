"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { X } from "lucide-react";
import { CoverImage } from "@/components/cover-image";
import { formatLibraryMeditationDuration } from "@/components/library-meditation-card";
import { useLibraryPlayer } from "@/components/library-player-provider";
import { SelectChevron } from "@/components/select-chevron";
import {
  APP_OVERLAY_SCRIM_CLASS,
  useOverlayEnterExit,
} from "@/hooks/use-overlay-enter-exit";
import { loadHomePinsStore, subscribeHomePins } from "@/lib/home-pins";
import { subscribeIdeateCloud } from "@/lib/ideate-cloud";
import {
  boardVisionItems,
  loadIdeateVisionBoardStore,
} from "@/lib/ideate-vision-board";
import {
  fetchLibraryMeditationsCached,
  peekLibraryMeditationsCache,
} from "@/lib/library-list-cache";
import { resolveNarratedStoryPlacement } from "@/lib/manifesto-story-placement";
import type { LibraryMeditationItem } from "@/lib/medimade-api";
import {
  hasSeenGuestWelcome,
  isSharedGuestSession,
  markGuestWelcomeSeen,
} from "@/lib/shared-guest";
import { visionPicturesForLifeArea, visionPictureUrl } from "@/lib/story-slideshow";

/** Marketing hero (person over a valley at sunrise), copied into webapp/public. */
const WELCOME_HERO_SRC = "/guest/welcome-hero.jpg";

const GOLD = "#D9B87C";
const LIGHT = "#F3EDE2";

function PlayGlyph() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M8 5v14l11-7z" />
    </svg>
  );
}

function Thumb({ src }: { src: string | null }) {
  return (
    <span
      className="relative size-[46px] shrink-0 overflow-hidden rounded-[12px] bg-[linear-gradient(135deg,#E9C890,#7F93AE)]"
      aria-hidden
    >
      {src ? <CoverImage src={src} className="absolute inset-0 h-full w-full" /> : null}
    </span>
  );
}

function PlayButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className="accent-fill-gradient relative z-[1] inline-flex size-[34px] shrink-0 cursor-pointer items-center justify-center rounded-full text-on-accent transition-opacity hover:opacity-90"
    >
      <PlayGlyph />
    </button>
  );
}

/**
 * First open of the guest account on this device (consciously-guest-account-v4 §3b).
 * Closing it any way sets a local flag — it never shows again on this device.
 */
export function GuestWelcomeModal() {
  const navigate = useNavigate();
  const { playItem } = useLibraryPlayer();
  const [wanted, setWanted] = useState(
    () => isSharedGuestSession() && !hasSeenGuestWelcome(),
  );
  const [open, setOpen] = useState(false);
  const [rev, setRev] = useState(0);
  const cached = peekLibraryMeditationsCache();
  const [library, setLibrary] = useState<LibraryMeditationItem[]>(() => cached ?? []);
  const [libraryReady, setLibraryReady] = useState(() => cached != null);

  useEffect(() => {
    if (!wanted) return;
    let cancelled = false;
    void fetchLibraryMeditationsCached()
      .then((items) => {
        if (cancelled) return;
        setLibrary(items);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLibraryReady(true);
      });
    // Never wait forever on a slow list — open with whatever rows exist.
    const t = window.setTimeout(() => {
      if (!cancelled) setLibraryReady(true);
    }, 2500);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [wanted]);

  useEffect(() => {
    if (!wanted) return;
    const bump = () => setRev((n) => n + 1);
    const offIdeate = subscribeIdeateCloud(bump);
    const offPins = subscribeHomePins(bump);
    return () => {
      offIdeate();
      offPins();
    };
  }, [wanted]);

  useEffect(() => {
    if (wanted && libraryReady) setOpen(true);
  }, [wanted, libraryReady]);

  const { mounted, entered } = useOverlayEnterExit(open, "bottom");

  const data = useMemo(() => {
    void rev;
    const items = library.filter(
      (m) => m.catalogued && m.archived !== true && m.isDraft !== true,
    );
    const story = resolveNarratedStoryPlacement(items);
    const board = loadIdeateVisionBoardStore().items;
    // Story slideshow opens on the untagged (opening) picture set.
    const storyPic = visionPicturesForLifeArea(null, board)[0] ?? null;
    const boardItems = boardVisionItems(board);
    const boardFirst = boardItems[0] ?? null;
    const pin = loadHomePinsStore().pins.find((p) => p.kind === "meditation");
    const pinKey = pin && pin.kind === "meditation" ? pin.meditationKey : null;
    const pinnedItem = pinKey
      ? (items.find((m) => m.s3Key === pinKey) ?? null)
      : null;
    return {
      story,
      storyThumb: storyPic ? visionPictureUrl(storyPic) || null : null,
      pinnedTitle:
        pinnedItem?.title?.trim() ||
        (pin && pin.kind === "meditation" ? pin.title : null),
      pinnedCover:
        pinnedItem?.coverImageUrl ||
        (pin && pin.kind === "meditation" ? (pin.coverImageUrl ?? null) : null),
      pinnedKey: pinKey,
      pinnedItem,
      pinnedLength: pinnedItem
        ? formatLibraryMeditationDuration(pinnedItem)
        : pin && pin.kind === "meditation" && pin.durationSeconds != null
          ? formatLibraryMeditationDuration({ durationSeconds: pin.durationSeconds })
          : null,
      boardCount: boardItems.length,
      boardThumb: boardFirst ? visionPictureUrl(boardFirst) || null : null,
    };
  }, [library, rev]);

  const close = useCallback(() => {
    markGuestWelcomeSeen();
    setOpen(false);
    setWanted(false);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, close]);

  if (!mounted || typeof document === "undefined") return null;

  const rowCls =
    "relative flex items-center gap-3 py-3 [&:not(:first-child)]:border-t [&:not(:first-child)]:border-[rgba(243,237,226,0.14)]";
  const titleCls = "text-[15px] font-semibold leading-tight";
  const subCls = "mt-0.5 text-[12.5px] leading-tight text-[rgba(243,237,226,0.65)]";

  const modal = (
    <div className="fixed inset-0 z-[210] flex items-center justify-center px-4">
      <div
        className={`absolute inset-0 ${APP_OVERLAY_SCRIM_CLASS} duration-200 ${
          entered ? "opacity-100" : "opacity-0"
        }`}
        aria-hidden
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Welcome, have a look around"
        className={`relative max-h-[calc(100dvh-2rem)] w-full max-w-[440px] overflow-y-auto rounded-[26px] shadow-[0_24px_60px_rgb(15_27_45_/_0.35)] transition-[opacity,transform] duration-200 ease-out ${
          entered ? "translate-y-0 opacity-100" : "translate-y-3 opacity-0"
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative h-[168px] w-full overflow-hidden">
          <img
            src={WELCOME_HERO_SRC}
            alt=""
            draggable={false}
            className="absolute inset-0 h-full w-full object-cover"
            style={{ objectPosition: "50% 62%" }}
          />
          <span
            className="absolute left-4 top-4 inline-flex h-[26px] items-center rounded-full bg-[rgba(30,35,46,0.85)] px-3 text-[11px] font-semibold uppercase tracking-[1.3px]"
            style={{ color: GOLD }}
          >
            Guest account
          </span>
          <button
            type="button"
            aria-label="Close"
            onClick={close}
            className="absolute right-3.5 top-3.5 inline-flex size-[34px] cursor-pointer items-center justify-center rounded-full bg-[rgba(30,35,46,0.85)]"
            style={{ color: GOLD }}
          >
            <X className="size-4" strokeWidth={2.2} aria-hidden />
          </button>
        </div>

        <div
          className="relative overflow-hidden bg-[var(--overview-hero-navy,#1E232E)] px-5 py-[18px]"
          style={{ color: LIGHT }}
        >
          <div className="navy-paisley-plate" aria-hidden />
          <div className="relative z-[1]">
            <h2 className="font-display text-[26px] font-normal leading-[1.15]">
              Welcome, have a look around
            </h2>
            <p className="mt-2 text-[14.5px] leading-[1.45] text-[rgba(243,237,226,0.78)]">
              This is a sample account, all set up: a story about the life you
              want, meditations made for it, and a vision board to keep it in
              sight.
            </p>
            <p
              className="mt-[18px] text-[11px] font-semibold uppercase tracking-[1.6px]"
              style={{ color: GOLD }}
            >
              Start here
            </p>
            <div className="mt-1">
              {data.story ? (
                <div className={rowCls}>
                  <button
                    type="button"
                    aria-label="Your story"
                    className="absolute inset-0 z-0 cursor-pointer"
                    onClick={() => {
                      const item = data.story!.libraryItem;
                      close();
                      playItem(item);
                    }}
                  />
                  <Thumb src={data.storyThumb} />
                  <span className="pointer-events-none relative z-[1] min-w-0 flex-1">
                    <span className={`block ${titleCls}`}>Your story</span>
                    <span className={`block ${subCls}`}>
                      A {data.story.minutes} minute listen
                    </span>
                  </span>
                  <PlayButton
                    label="Play your story"
                    onClick={() => {
                      const item = data.story!.libraryItem;
                      close();
                      playItem(item);
                    }}
                  />
                </div>
              ) : null}
              {data.pinnedTitle ? (
                <div className={rowCls}>
                  <button
                    type="button"
                    aria-label={data.pinnedTitle}
                    className="absolute inset-0 z-0 cursor-pointer"
                    onClick={() => {
                      close();
                      if (data.pinnedItem) playItem(data.pinnedItem);
                      else if (data.pinnedKey)
                        navigate(`/meditate/library/${encodeURIComponent(data.pinnedKey)}`);
                    }}
                  />
                  <Thumb src={data.pinnedCover} />
                  <span className="pointer-events-none relative z-[1] min-w-0 flex-1">
                    <span className={`block truncate ${titleCls}`}>
                      {data.pinnedTitle}
                    </span>
                    <span className={`block ${subCls}`}>
                      Meditation{data.pinnedLength ? ` · ${data.pinnedLength}` : ""}
                    </span>
                  </span>
                  <PlayButton
                    label={`Play ${data.pinnedTitle}`}
                    onClick={() => {
                      close();
                      if (data.pinnedItem) playItem(data.pinnedItem);
                      else if (data.pinnedKey)
                        navigate(`/meditate/library/${encodeURIComponent(data.pinnedKey)}`);
                    }}
                  />
                </div>
              ) : null}
              {data.boardCount > 0 ? (
                <div className={rowCls}>
                  <button
                    type="button"
                    aria-label="Vision board"
                    className="absolute inset-0 z-0 cursor-pointer"
                    onClick={() => {
                      close();
                      navigate("/manifest/vision-board");
                    }}
                  />
                  <Thumb src={data.boardThumb} />
                  <span className="pointer-events-none relative z-[1] min-w-0 flex-1">
                    <span className={`block ${titleCls}`}>Vision board</span>
                    <span className={`block ${subCls}`}>
                      {data.boardCount} {data.boardCount === 1 ? "picture" : "pictures"}
                    </span>
                  </span>
                  <SelectChevron
                    direction="right"
                    className="pointer-events-none relative z-[1] shrink-0 text-[rgba(243,237,226,0.85)]"
                  />
                </div>
              ) : null}
            </div>
            <button
              type="button"
              onClick={close}
              className="accent-fill-gradient mt-4 inline-flex h-12 w-full cursor-pointer items-center justify-center rounded-full text-[15px] font-semibold text-on-accent transition-opacity hover:opacity-90"
            >
              Start exploring
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return createPortal(modal, document.body);
}
