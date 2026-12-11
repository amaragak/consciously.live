
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import {
  listBackgroundAudio,
  postDashboardPlayEvent,
  type BackgroundAudioItem,
  type LibraryMeditationItem,
} from "@/lib/medimade-api";
import {
  localDateKey,
  recordLocalPlayProgress60,
  recordLocalPlayStarted,
} from "@/lib/daily-habits";
import { getLibraryVoicePlayer } from "@consciously/common";
import {
  LibraryAudioStrip,
  liveMixTrack,
  unlockLibraryVoicePlayback,
  startLibraryVoicePlayback,
  stopLibraryVoicePlayback,
  trackFromLibraryItem,
  usesNativePlayback,
  type LibraryActiveTrack,
  type LibraryBedVolumeApi,
  type BedVolumeChannel,
} from "@/components/library-audio-strip";
import { nativeSeek } from "@/lib/native/native-bridge";
import { unlockHtmlMediaPlayback } from "@/lib/audio-lead-buffer";
import {
  armReflectMeditationHandoff,
  isLibraryMeditationTrack,
  reflectHandoffFromTrack,
  reflectMeditationJournalHref,
} from "@/lib/journal-meditation-reflect";
import {
  loadJournalStoreRaw,
  subscribeJournalStore,
} from "@/lib/journal-storage";
import { maybeCountManifestoStoryListen } from "@/lib/manifesto-story-listen";
import { isLibraryStoryItem } from "@/lib/manifesto-story-placement";
import {
  canOpenStorySlideshow,
  firstVisionArtworkForLifeArea,
} from "@/lib/story-slideshow";
import { StorySlideshow } from "@/components/plan/story-slideshow";
import { MeditationNowPlaying } from "@/components/meditation-now-playing";
/* Was: strip arrow navigated to detail (consciously-meditation-now-playing → viewer).
import { libraryMeditationDetailHref } from "@/lib/library-meditation-detail";
*/
import {
  APP_MOBILE_TAB_BAR_CHANGED,
  APP_MOBILE_TAB_BAR_GAP_PX,
  APP_MOBILE_TAB_BAR_H_PX,
  getAppMobileTabBarState,
  shouldHideMobileTabBar,
} from "@/lib/app-mobile-tab-bar";
import { usePathname, useRouter } from "@/lib/spa-nav";
import { isSharedGuestSession } from "@/lib/shared-guest";

export type { LibraryActiveTrack, LibraryBedVolumeApi, BedVolumeChannel };
export { trackFromLibraryItem, liveMixTrack };

/** Used until the strip measures itself — keeps Focus chrome lifting in the same frame as play. */
export const PLAYER_STRIP_HEIGHT_ESTIMATE_PX = 96;

/** Create · Sound binds voice+beds into one strip transport. */
export type CreateSoundStripBridge = {
  /** True when any bound source (voice and/or beds) is audibly playing. */
  playing: boolean;
  onToggle: () => void;
};

type LibraryPlayerContextValue = {
  nowPlaying: LibraryActiveTrack | null;
  playingS3Key: string | null;
  /** Elapsed seconds for the current strip track (updates ~4×/sec while playing). */
  playbackTimeSeconds: number;
  playerStripHeightPx: number;
  /** True when strip is docked into create-flow chrome (above length nav). */
  playerStripDocked: boolean;
  bedVolumeApiRef: React.MutableRefObject<LibraryBedVolumeApi | null>;
  playItem: (item: LibraryMeditationItem) => void;
  playTrack: (track: LibraryActiveTrack) => void;
  toggleCurrent: () => void;
  /** Seek the current strip track (voice stem seconds). */
  seekTo: (timeSeconds: number) => void;
  dismiss: () => void;
  patchNowPlaying: (
    updater: (prev: LibraryActiveTrack) => LibraryActiveTrack | null,
  ) => void;
  setPlaybackTimeListener: (
    fn: ((s3Key: string, timeSeconds: number) => void) | null,
  ) => void;
  /** Dock the strip into an in-flow host (create length nav). Pass null to undock. */
  setPlayerStripDockHost: (host: HTMLElement | null) => void;
  /** Create · Sound: joint strip play state + transport. Pass null on unmount. */
  setCreateSoundStripBridge: (bridge: CreateSoundStripBridge | null) => void;
};

const LibraryPlayerContext = createContext<LibraryPlayerContextValue | null>(
  null,
);

const PLAY_PROGRESS_SECONDS = 60;

/** `/dev/audio` test tracks: never count as listens. */
function isDevAudioTrack(track: LibraryActiveTrack): boolean {
  return track.s3Key.startsWith("dev:");
}

function meditationIdFromTrack(track: LibraryActiveTrack): string {
  return (track.s3Key || track.title || "unknown").slice(0, 200);
}

export function LibraryPlayerProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname() || "/";
  const [nowPlaying, setNowPlaying] = useState<LibraryActiveTrack | null>(null);
  const [nowPlayingItem, setNowPlayingItem] =
    useState<LibraryMeditationItem | null>(null);
  const [storySlideshowOpen, setStorySlideshowOpen] = useState(false);
  const [meditationNowPlayingOpen, setMeditationNowPlayingOpen] =
    useState(false);
  const [playingS3Key, setPlayingS3Key] = useState<string | null>(null);
  const [playbackTimeSeconds, setPlaybackTimeSeconds] = useState(0);
  const [playbackToggleNonce, setPlaybackToggleNonce] = useState(0);
  const [journalTick, setJournalTick] = useState(0);
  const [playerStripHeightPx, setPlayerStripHeightPx] = useState(0);
  /** Strip remounts (HMR) must not restart audio unless we still intend to play. */
  const [autoplay, setAutoplay] = useState(false);
  const [mixMusic, setMixMusic] = useState<BackgroundAudioItem[]>([]);
  const [mixCompositions, setMixCompositions] = useState<BackgroundAudioItem[]>(
    [],
  );
  const [stripDockHost, setStripDockHost] = useState<HTMLElement | null>(null);
  const [createSoundStripBridge, setCreateSoundStripBridgeState] =
    useState<CreateSoundStripBridge | null>(null);
  const bedVolumeApiRef = useRef<LibraryBedVolumeApi | null>(null);
  const timeListenerRef = useRef<
    ((s3Key: string, timeSeconds: number) => void) | null
  >(null);
  const playingS3KeyRef = useRef<string | null>(null);
  playingS3KeyRef.current = playingS3Key;
  const nowPlayingRef = useRef<LibraryActiveTrack | null>(null);
  nowPlayingRef.current = nowPlaying;
  const listenAccumRef = useRef(0);
  const progressLoggedRef = useRef(false);
  const startedLoggedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void listBackgroundAudio()
      .then((data) => {
        if (cancelled) return;
        setMixMusic(data.music ?? []);
        setMixCompositions(data.compositions ?? []);
      })
      .catch(() => {
        if (cancelled) return;
        setMixMusic([]);
        setMixCompositions([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => subscribeJournalStore(() => setJournalTick((n) => n + 1)), []);

  const reflectActive = useMemo(() => {
    void journalTick;
    if (!nowPlaying || !isLibraryMeditationTrack(nowPlaying)) return false;
    const m = /^\/journal\/entries\/([^/]+)\/?$/.exec(pathname);
    if (!m?.[1]) return false;
    let entryId: string;
    try {
      entryId = decodeURIComponent(m[1]);
    } catch {
      entryId = m[1];
    }
    const entry = loadJournalStoreRaw().entries.find((e) => e.id === entryId);
    return Boolean(entry?.meditationId && entry.meditationId === nowPlaying.s3Key);
  }, [nowPlaying, pathname, journalTick]);

  const onReflect = useCallback(() => {
    if (!nowPlaying || !isLibraryMeditationTrack(nowPlaying)) return;
    const handoff = reflectHandoffFromTrack(nowPlaying, "own");
    if (!handoff) return;
    // If already on a linked entry for this meditation, stay.
    if (reflectActive) return;
    armReflectMeditationHandoff(handoff);
    router.push(reflectMeditationJournalHref());
  }, [nowPlaying, reflectActive, router]);

  // Reset listen accumulator when the active track changes.
  useEffect(() => {
    listenAccumRef.current = 0;
    progressLoggedRef.current = false;
    startedLoggedKeyRef.current = null;
    setPlaybackTimeSeconds(0);
  }, [nowPlaying?.s3Key]);

  // Log play_started when the user actually starts listening.
  useEffect(() => {
    const track = nowPlayingRef.current;
    if (!playingS3Key || !track || track.s3Key !== playingS3Key) return;
    if (isDevAudioTrack(track)) return;
    if (startedLoggedKeyRef.current === playingS3Key) return;
    startedLoggedKeyRef.current = playingS3Key;
    const meditationId = meditationIdFromTrack(track);
    const at = new Date().toISOString();
    const dateKey = localDateKey();
    recordLocalPlayStarted({ meditationId, at, dateKey });
    void postDashboardPlayEvent({
      type: "play_started",
      meditationId,
      at,
      dateKey,
    });
  }, [playingS3Key]);

  // Accumulate wall-clock listen time while audio is actually playing.
  useEffect(() => {
    if (!playingS3Key || !nowPlayingRef.current) return;
    if (isDevAudioTrack(nowPlayingRef.current)) return;
    const tick = window.setInterval(() => {
      const track = nowPlayingRef.current;
      if (!track || playingS3KeyRef.current !== track.s3Key) return;
      listenAccumRef.current += 1;
      if (
        listenAccumRef.current >= PLAY_PROGRESS_SECONDS &&
        !progressLoggedRef.current
      ) {
        progressLoggedRef.current = true;
        const meditationId = meditationIdFromTrack(track);
        const at = new Date().toISOString();
        const dateKey = localDateKey();
        recordLocalPlayProgress60({ meditationId, at, dateKey });
        void postDashboardPlayEvent({
          type: "play_progress",
          meditationId,
          at,
          seconds: PLAY_PROGRESS_SECONDS,
          dateKey,
        });
      }
    }, 1000);
    return () => window.clearInterval(tick);
  }, [playingS3Key]);

  const dismiss = useCallback(() => {
    stopLibraryVoicePlayback();
    setNowPlaying(null);
    setNowPlayingItem(null);
    setStorySlideshowOpen(false);
    setMeditationNowPlayingOpen(false);
    setPlayingS3Key(null);
    setAutoplay(false);
    setPlayerStripHeightPx(0);
  }, []);

  const playTrack = useCallback((track: LibraryActiveTrack) => {
    setNowPlayingItem(null);
    setStorySlideshowOpen(false);
    setMeditationNowPlayingOpen(false);
    // Lift Focus chrome / padding immediately — measured height follows in layout.
    setPlayerStripHeightPx((h) =>
      h > 0 ? h : PLAYER_STRIP_HEIGHT_ESTIMATE_PX,
    );
    setAutoplay(true);
    // Unlock inside the click. The strip starts <audio> beds in an effect, which
    // browsers block unless this gesture already opened media playback.
    if (!usesNativePlayback(track)) {
      unlockHtmlMediaPlayback();
      unlockLibraryVoicePlayback();
    }
    // Ambient beds/soundscapes are owned by the strip elements — don't also
    // start the library voice singleton (create step plays voice separately).
    if (usesNativePlayback(track)) {
      stopLibraryVoicePlayback();
    } else if (track.ambientOnly) {
      stopLibraryVoicePlayback();
    } else if (
      track.liveMix &&
      !track.s3Key.startsWith("create:sound:")
    ) {
      // Library liveMix: strip starts voice+beds together.
      stopLibraryVoicePlayback();
    } else {
      startLibraryVoicePlayback(track);
    }
    setNowPlaying(track);
  }, []);

  const playItem = useCallback((item: LibraryMeditationItem) => {
    setPlayerStripHeightPx((h) =>
      h > 0 ? h : PLAYER_STRIP_HEIGHT_ESTIMATE_PX,
    );
    const track = trackFromLibraryItem(item);
    // Life-area meditations: first vision-board picture as strip artwork.
    const vbCover = firstVisionArtworkForLifeArea(item.lifeAreaId);
    if (vbCover) track.coverImageUrl = vbCover;
    setNowPlayingItem(item);
    setAutoplay(true);
    if (usesNativePlayback(track)) {
      stopLibraryVoicePlayback();
      setNowPlaying(track);
    } else {
      // liveMix: strip owns simultaneous voice + beds (lead-in). Unlock only.
      unlockHtmlMediaPlayback();
      unlockLibraryVoicePlayback();
      if (track.liveMix) {
        stopLibraryVoicePlayback();
      } else {
        startLibraryVoicePlayback(track);
      }
      setNowPlaying(track);
    }
    /* Was: play left the strip collapsed; guest expanded themselves via the arrow.
       Guest sessions open the full player immediately (consciously-guest-expanded-player).
       Real accounts and guest-source@ keep strip-only. Audio already started above. */
    if (isSharedGuestSession()) {
      if (isLibraryStoryItem(item)) {
        if (canOpenStorySlideshow(track.s3Key)) {
          setMeditationNowPlayingOpen(false);
          setStorySlideshowOpen(true);
        }
      } else {
        setStorySlideshowOpen(false);
        setMeditationNowPlayingOpen(true);
      }
    }
  }, []);

  const toggleCurrent = useCallback(() => {
    setPlaybackToggleNonce((n) => n + 1);
  }, []);

  const seekTo = useCallback((timeSeconds: number) => {
    const t = Math.max(0, timeSeconds);
    if (nativeSeek(t)) {
      setPlaybackTimeSeconds(t);
      return;
    }
    try {
      getLibraryVoicePlayer().seek(t);
    } catch {
      /* */
    }
    setPlaybackTimeSeconds(t);
  }, []);

  const patchNowPlaying = useCallback(
    (updater: (prev: LibraryActiveTrack) => LibraryActiveTrack | null) => {
      setNowPlaying((prev) => (prev ? updater(prev) : prev));
    },
    [],
  );

  const setPlaybackTimeListener = useCallback(
    (fn: ((s3Key: string, timeSeconds: number) => void) | null) => {
      timeListenerRef.current = fn;
    },
    [],
  );

  const setPlayerStripDockHost = useCallback((host: HTMLElement | null) => {
    setStripDockHost(host);
  }, []);

  const setCreateSoundStripBridge = useCallback(
    (bridge: CreateSoundStripBridge | null) => {
      setCreateSoundStripBridgeState(bridge);
    },
    [],
  );

  const value = useMemo<LibraryPlayerContextValue>(
    () => ({
      nowPlaying,
      playingS3Key,
      playbackTimeSeconds,
      playerStripHeightPx,
      playerStripDocked: Boolean(stripDockHost),
      bedVolumeApiRef,
      playItem,
      playTrack,
      toggleCurrent,
      seekTo,
      dismiss,
      patchNowPlaying,
      setPlaybackTimeListener,
      setPlayerStripDockHost,
      setCreateSoundStripBridge,
    }),
    [
      nowPlaying,
      playingS3Key,
      playbackTimeSeconds,
      playerStripHeightPx,
      stripDockHost,
      playItem,
      playTrack,
      toggleCurrent,
      seekTo,
      dismiss,
      patchNowPlaying,
      setPlaybackTimeListener,
      setPlayerStripDockHost,
      setCreateSoundStripBridge,
    ],
  );

  const createBridgeActive =
    Boolean(createSoundStripBridge) &&
    Boolean(nowPlaying?.s3Key.startsWith("create:sound:"));

  const showReflect = isLibraryMeditationTrack(nowPlaying);

  const stripOpenHandler = useMemo(() => {
    if (!nowPlaying || !nowPlayingItem) return null;
    if (isLibraryStoryItem(nowPlayingItem)) {
      if (!canOpenStorySlideshow(nowPlaying.s3Key)) return null;
      return () => {
        setMeditationNowPlayingOpen(false);
        setStorySlideshowOpen(true);
      };
    }
    if (!isLibraryMeditationTrack(nowPlaying)) return null;
    /* Was: router.push(libraryMeditationDetailHref(...))
       (consciously-meditation-now-playing → closable viewer). */
    return () => {
      setStorySlideshowOpen(false);
      setMeditationNowPlayingOpen(true);
    };
  }, [nowPlaying, nowPlayingItem]);

  const [tabBarLiftPx, setTabBarLiftPx] = useState(0);
  useEffect(() => {
    const sync = () => {
      const s = getAppMobileTabBarState();
      // Sit just above the floating pill (pill height + its bottom offset + gap).
      setTabBarLiftPx(
        s.visible
          ? s.bottomOffsetPx + APP_MOBILE_TAB_BAR_H_PX + APP_MOBILE_TAB_BAR_GAP_PX
          : 0,
      );
    };
    sync();
    window.addEventListener(APP_MOBILE_TAB_BAR_CHANGED, sync);
    return () => window.removeEventListener(APP_MOBILE_TAB_BAR_CHANGED, sync);
  }, []);

  const onCreateRoute = shouldHideMobileTabBar(pathname);

  // Create flow: hide the floating mini-player; pause whatever was playing.
  useEffect(() => {
    if (!onCreateRoute) return;
    if (playingS3KeyRef.current) {
      setPlaybackToggleNonce((n) => n + 1);
      setAutoplay(false);
      setPlayingS3Key(null);
    }
  }, [onCreateRoute]);

  // Grow page padding while the floating mini-player is up (not create-docked).
  useEffect(() => {
    const root = document.documentElement;
    const showMini =
      Boolean(nowPlaying) &&
      !stripDockHost &&
      !onCreateRoute &&
      !createBridgeActive;
    const h = showMini
      ? Math.max(playerStripHeightPx, 56) + APP_MOBILE_TAB_BAR_GAP_PX
      : 0;
    root.style.setProperty("--app-mobile-mini-player-h", `${h}px`);
    return () => {
      root.style.setProperty("--app-mobile-mini-player-h", "0px");
    };
  }, [
    nowPlaying,
    stripDockHost,
    playerStripHeightPx,
    createBridgeActive,
    onCreateRoute,
  ]);

  const showFixedStrip =
    Boolean(nowPlaying) && !onCreateRoute && !createBridgeActive;
  const showStrip = Boolean(stripDockHost) || showFixedStrip;

  const strip = showStrip ? (
    <LibraryAudioStrip
      key={nowPlaying?.s3Key ?? "none"}
      track={nowPlaying}
      musicItems={mixMusic}
      compositionItems={mixCompositions}
      onDismiss={dismiss}
      playbackToggleNonce={playbackToggleNonce}
      bedVolumeApiRef={bedVolumeApiRef}
      onHeightChange={setPlayerStripHeightPx}
      autoplay={autoplay}
      placement={stripDockHost ? "inline" : "fixed"}
      bottomOffsetPx={stripDockHost ? 0 : tabBarLiftPx}
      externalPlaying={
        createBridgeActive ? createSoundStripBridge?.playing ?? null : null
      }
      onExternalTransportToggle={
        createBridgeActive ? createSoundStripBridge?.onToggle ?? null : null
      }
      onReflect={showReflect ? onReflect : null}
      reflectActive={reflectActive}
      onOpen={stripOpenHandler}
      onPlayingChange={(s3Key, playing) => {
        setPlayingS3Key(playing ? s3Key : null);
        setAutoplay(playing);
      }}
      onPlaybackTimeChange={(s3Key, timeSeconds) => {
        if (nowPlayingRef.current?.s3Key !== s3Key) return;
        setPlaybackTimeSeconds(timeSeconds);
        timeListenerRef.current?.(s3Key, timeSeconds);
        maybeCountManifestoStoryListen({
          s3Key,
          timeSeconds,
          durationSeconds: nowPlayingRef.current?.durationSeconds,
        });
      }}
    />
  ) : null;

  return (
    <LibraryPlayerContext.Provider value={value}>
      {children}
      {strip
        ? stripDockHost
          ? createPortal(strip, stripDockHost)
          : // Same as the tab pill: body portal so shell overflow/stacking
            // can't bury the floating mini-player under page cards.
            typeof document !== "undefined"
            ? createPortal(strip, document.body)
            : strip
        : null}
      <StorySlideshow
        open={storySlideshowOpen}
        onClose={() => setStorySlideshowOpen(false)}
      />
      <MeditationNowPlaying
        open={meditationNowPlayingOpen}
        item={
          nowPlayingItem &&
          nowPlaying &&
          isLibraryMeditationTrack(nowPlaying) &&
          !isLibraryStoryItem(nowPlayingItem)
            ? nowPlayingItem
            : null
        }
        onClose={() => setMeditationNowPlayingOpen(false)}
      />
    </LibraryPlayerContext.Provider>
  );
}

export function useLibraryPlayer(): LibraryPlayerContextValue {
  const ctx = useContext(LibraryPlayerContext);
  if (!ctx) {
    throw new Error("useLibraryPlayer must be used within LibraryPlayerProvider");
  }
  return ctx;
}
