
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MutableRefObject,
} from "react";
import { isMelodicMusicKey } from "../audio/sound-taxonomy";
import {
  backgroundAudioPlaybackKey,
  backgroundAudioStreamingKey,
} from "../audio/background-audio-keys";
import {
  releaseGaplessBed,
  seekGaplessBed,
  setGaplessBedVolume,
  syncGaplessBed,
} from "../audio/gapless-bed-loop";
import {
  applySpeechElementVolume,
  bedElementVolume,
  BED_OUTRO_FADE_SECONDS,
  BED_OUTRO_HOLD_SECONDS,
  soundscapeListenVolume,
} from "../audio/bed-volume";
import {
  meditationLeadInSeconds,
  meditationOutroPadSeconds,
  meditationSessionDurationSeconds,
} from "../audio/meditation-session-duration";
import type { BackgroundAudioItem, LibraryMeditationFields } from "./types";
import { PlayerStripView } from "./player-strip-view";
import {
  DualStemPlayer,
  getLibraryVoicePlayer,
} from "../audio/dual-stem-player";
import {
  voiceStemPlaybackCandidates,
  voiceStemPlaybackUrl,
} from "../audio/voice-stem-keys";
import { clampVoiceFxDial } from "../audio/voice-fx-dial";

export type LibraryActiveTrack = {
  url: string;
  title: string;
  s3Key: string;
  liveMix?: boolean;
  natureKey?: string;
  musicKey?: string;
  drumsKey?: string;
  noiseKey?: string;
  natureGain?: number;
  musicGain?: number;
  drumsGain?: number;
  noiseGain?: number;
  /** Bust CDN cache for bed `.m4a` rebuilds (catalog updatedAt). */
  mediaCacheBust?: string | null;
  /**
   * Focus (and similar) bed without narration.
   * - `soundscape`: seekable main audio (same chrome as meditation)
   * - `mix`: looping multi-channel beds; progress shows ∞
   */
  ambientOnly?: boolean;
  ambientKind?: "soundscape" | "mix";
  dryUrl?: string;
  wetUrl?: string;
  voiceFxDial?: number;
  durationSeconds?: number;
  /** Bed-only seconds before voice; omit = DEFAULT_MEDITATION_LEAD_IN_SECONDS. */
  leadInSeconds?: number;
  /** When false, skip post-voice bed fade. Default true. */
  fadeOut?: boolean;
  coverImageUrl?: string;
  /** Speaker / voice credit — shown as artist under the title. */
  speakerName?: string;
};

export type BedVolumeChannel = "nature" | "music" | "drums" | "noise";

export type LibraryBedVolumeApi = {
  setBedVolume: (channel: BedVolumeChannel, gain: number) => void;
  setVoiceFxDial: (dial: number) => void;
};

/**
 * CDN URL for a media key. Pass `cacheBust` (catalog `updatedAt` / bake time)
 * whenever the object can be replaced in place — AAC beds use long-lived
 * CloudFront cache (`immutable`); without `?v=` clients keep hearing the old file.
 *
 * Bed keys are always remapped to the AAC sibling (`.m4a`). Catalog identity
 * stays `.mp3`-shaped, but the leftover MP3 objects are older/lower bitrate —
 * never fetch them for playback.
 */
export function mediaFileUrl(
  base: string,
  key: string,
  cacheBust?: string | null,
): string {
  const playKey = backgroundAudioPlaybackKey(key);
  const b = base.replace(/\/$/, "");
  const path = playKey.split("/").map(encodeURIComponent).join("/");
  const url = `${b}/${path}`;
  const v = cacheBust?.trim();
  if (!v) return url;
  return `${url}?v=${encodeURIComponent(v)}`;
}

export function trackFromBlogNarration(url: string, title: string): LibraryActiveTrack {
  const src = url.trim();
  return {
    url: src,
    title: title.trim() || "Narration",
    s3Key: `blog:audio:${src}`,
  };
}

export function trackFromLibraryItem(
  m: LibraryMeditationFields,
): LibraryActiveTrack {
  const cover = m.coverImageUrl?.trim();
  const speaker = m.speakerName?.trim();
  // Only use locked dry/wet when the API has real stem URLs. Inventing
  // `-dry.m4a` / `-wet.m4a` siblings makes DualStem fetch 404s on modern
  // baked-only gens (FX is already dial-baked into `audioUrl`).
  const dry = (m.dryAudioUrl ?? "").trim();
  const wet = (m.wetAudioUrl ?? "").trim();
  return {
    url: voiceStemPlaybackUrl(m.audioUrl),
    title: m.title,
    s3Key: m.s3Key,
    liveMix: m.liveMix === true,
    natureKey: m.backgroundNatureKey ?? "",
    musicKey: m.backgroundMusicKey ?? "",
    drumsKey: m.backgroundDrumsKey ?? "",
    noiseKey: m.backgroundNoiseKey ?? "",
    natureGain: m.backgroundNatureGain ?? 25,
    musicGain: m.backgroundMusicGain ?? 50,
    drumsGain: m.backgroundDrumsGain ?? 40,
    noiseGain: m.backgroundNoiseGain ?? 10,
    dryUrl: dry || undefined,
    wetUrl: wet || undefined,
    voiceFxDial: m.voiceFxDial ?? 100,
    durationSeconds:
      typeof m.durationSeconds === "number" && m.durationSeconds > 0
        ? m.durationSeconds
        : undefined,
    ...(typeof m.leadInSeconds === "number" &&
    Number.isFinite(m.leadInSeconds) &&
    m.leadInSeconds >= 0
      ? { leadInSeconds: m.leadInSeconds }
      : {}),
    ...(typeof m.fadeOut === "boolean" ? { fadeOut: m.fadeOut } : {}),
    ...(cover ? { coverImageUrl: cover } : {}),
    ...(speaker ? { speakerName: speaker } : {}),
  };
}

export function liveMixTrack(
  m: Pick<
    LibraryMeditationFields,
    | "audioUrl"
    | "title"
    | "s3Key"
    | "dryAudioUrl"
    | "wetAudioUrl"
    | "voiceFxDial"
    | "durationSeconds"
    | "coverImageUrl"
  >,
  mix: {
    natureKey: string;
    musicKey: string;
    drumsKey: string;
    noiseKey: string;
    natureGain: number;
    musicGain: number;
    drumsGain: number;
    noiseGain: number;
    voiceFxDial?: number;
  },
): LibraryActiveTrack {
  const cover = m.coverImageUrl?.trim();
  const dry = (m.dryAudioUrl ?? "").trim();
  const wet = (m.wetAudioUrl ?? "").trim();
  return {
    url: voiceStemPlaybackUrl(m.audioUrl),
    title: m.title,
    s3Key: m.s3Key,
    liveMix: true,
    natureKey: backgroundAudioStreamingKey(mix.natureKey),
    musicKey: backgroundAudioStreamingKey(mix.musicKey),
    drumsKey: backgroundAudioStreamingKey(mix.drumsKey),
    noiseKey: backgroundAudioStreamingKey(mix.noiseKey),
    natureGain: mix.natureGain,
    musicGain: mix.musicGain,
    drumsGain: mix.drumsGain,
    noiseGain: mix.noiseGain,
    dryUrl: dry || undefined,
    wetUrl: wet || undefined,
    voiceFxDial: mix.voiceFxDial ?? m.voiceFxDial ?? 100,
    durationSeconds:
      typeof m.durationSeconds === "number" && m.durationSeconds > 0
        ? m.durationSeconds
        : undefined,
    ...(cover ? { coverImageUrl: cover } : {}),
  };
}

/** Stable id prefix for Focus ambient strip tracks. */
export const FOCUS_AMBIENT_S3_PREFIX = "focus:ambient:";

/** A soundscape rides the music slot alone; that is how it is recognised later. */
export function isSoundscapeKey(
  compositions: BackgroundAudioItem[],
  key: string | null | undefined,
): boolean {
  const k = backgroundAudioStreamingKey(key ?? "");
  if (!k) return false;
  return compositions.some((c) => backgroundAudioStreamingKey(c.key) === k);
}

export function trackFromFocusMix(
  mix: {
    natureKey: string;
    musicKey: string;
    drumsKey: string;
    noiseKey: string;
    natureGain: number;
    musicGain: number;
    drumsGain: number;
    noiseGain: number;
  },
  opts: {
    title: string;
    mediaBase: string | null;
    compositions: BackgroundAudioItem[];
  },
): LibraryActiveTrack | null {
  const natureKey = backgroundAudioStreamingKey(mix.natureKey);
  const musicKey = backgroundAudioStreamingKey(mix.musicKey);
  const drumsKey = backgroundAudioStreamingKey(mix.drumsKey);
  const noiseKey = backgroundAudioStreamingKey(mix.noiseKey);
  const hasAny = Boolean(natureKey || musicKey || drumsKey || noiseKey);
  if (!hasAny) return null;

  // Soundscapes have a real duration — use the normal seekable strip player.
  const soundscape = isSoundscapeKey(opts.compositions, musicKey);
  if (soundscape && musicKey) {
    if (!opts.mediaBase) return null;
    const bust =
      opts.compositions.find((c) => c.key === musicKey)?.updatedAt ?? null;
    return {
      url: mediaFileUrl(
        opts.mediaBase,
        backgroundAudioPlaybackKey(musicKey),
        bust,
      ),
      title: opts.title,
      s3Key: `${FOCUS_AMBIENT_S3_PREFIX}soundscape:${musicKey}`,
      ambientOnly: true,
      ambientKind: "soundscape",
      liveMix: false,
      musicKey,
      musicGain: mix.musicGain,
      mediaCacheBust: bust,
      natureKey: "",
      drumsKey: "",
      noiseKey: "",
      natureGain: 0,
      drumsGain: 0,
      noiseGain: 0,
    };
  }

  // Build-your-own only: looping gapless beds (∞ strip chrome).
  return {
    url: "",
    title: opts.title,
    s3Key: `${FOCUS_AMBIENT_S3_PREFIX}mix`,
    ambientOnly: true,
    ambientKind: "mix",
    liveMix: true,
    natureKey,
    musicKey,
    drumsKey,
    noiseKey,
    natureGain: mix.natureGain,
    musicGain: mix.musicGain,
    drumsGain: mix.drumsGain,
    noiseGain: mix.noiseGain,
  };
}

export function LibraryAudioStrip({
  track,
  musicItems,
  compositionItems,
  onDismiss,
  playbackToggleNonce,
  bedVolumeApiRef,
  onPlayingChange,
  onPlaybackTimeChange,
  onHeightChange,
  mediaBase = null,
  besideSidebar = false,
  /** Lift the strip above a bottom chrome bar (e.g. create-flow length nav). */
  bottomOffsetPx = 0,
  /**
   * `fixed` — viewport dock (default).
   * `inline` — in-flow host (e.g. above create length nav).
   */
  placement = "fixed",
  /** When false, load/sync only — do not start (click / playItem starts playback). */
  autoplay = false,
  tone: _tone = "default",
  /**
   * Create · Sound: strip play chrome reflects voice+beds together, and the
   * play button uses this toggle instead of bed-only transport.
   */
  externalPlaying = null,
  onExternalTransportToggle = null,
  /** Optional Reflect action (meditations only). */
  onReflect = null,
  reflectActive = false,
  /** Open meditation detail / story slideshow (artwork, title, up chevron). */
  onOpen = null,
}: {
  track: LibraryActiveTrack | null;
  musicItems: BackgroundAudioItem[];
  compositionItems: BackgroundAudioItem[];
  onDismiss: () => void;
  playbackToggleNonce: number;
  bedVolumeApiRef?: MutableRefObject<LibraryBedVolumeApi | null>;
  onPlayingChange?: (s3Key: string, playing: boolean) => void;
  onPlaybackTimeChange?: (s3Key: string, timeSeconds: number) => void;
  onHeightChange?: (heightPx: number) => void;
  /** CDN origin for bed files (no trailing slash). */
  mediaBase?: string | null;
  /** When true, dock inset leaves room for the app sidebar. */
  besideSidebar?: boolean;
  bottomOffsetPx?: number;
  placement?: "fixed" | "inline";
  autoplay?: boolean;
  /** Kept for API compat; strip chrome is always the PlayerStrip navy gradient. */
  tone?: "default" | "dark";
  /** When non-null, overrides the strip play/pause icon state. */
  externalPlaying?: boolean | null;
  /** When set, strip play button calls this instead of internal toggle. */
  onExternalTransportToggle?: (() => void) | null;
  onReflect?: (() => void) | null;
  /** Accent outline when viewing this meditation’s linked journal entry. */
  reflectActive?: boolean;
  onOpen?: (() => void) | null;
}) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const dualRef = useRef<DualStemPlayer>(getLibraryVoicePlayer());
  dualRef.current = getLibraryVoicePlayer();
  const [dualFailed, setDualFailed] = useState(false);
  const voiceFxDial = clampVoiceFxDial(track?.voiceFxDial ?? 100);
  // Dry + FX stems for the whole play. Knob only setDial()s. No mixed file.
  const useDual = Boolean(track?.dryUrl && track?.wetUrl) && !dualFailed;
  const voiceUrl = track?.url ?? "";
  const natureRef = useRef<HTMLAudioElement>(null);
  const musicRef = useRef<HTMLAudioElement>(null);
  const drumsRef = useRef<HTMLAudioElement>(null);
  const noiseRef = useRef<HTMLAudioElement>(null);
  const seekingRef = useRef(false);
  const [playing, setPlaying] = useState(() => Boolean(track?.ambientOnly));
  const [current, setCurrent] = useState(0);
  /** Voice-stem seconds — prefer measured media over catalog target. */
  const [duration, setDuration] = useState(0);
  const durationRef = useRef(duration);
  durationRef.current = duration;
  const measuredDurationRef = useRef(false);
  /** Seconds into the post-voice hold+fade when paused there. */
  const outroParkedOffsetRef = useRef<number | null>(null);
  const lastToggleNonceRef = useRef(playbackToggleNonce);
  const autoplayRef = useRef(autoplay);
  autoplayRef.current = autoplay;
  const lastReportedTimeRef = useRef<number>(-Infinity);
  const voiceIntroTimerRef = useRef<number | null>(null);
  const leadInStartedMsRef = useRef(0);
  /** 1 → 0 during post-voice bed outro fade (music + other live beds). */
  const bedOutroGainRef = useRef(1);
  const bedOutroRef = useRef<{
    active: boolean;
    /** performance.now() when outro offset 0 started. */
    originMs: number;
    raf: number | null;
  }>({ active: false, originMs: 0, raf: null });
  const liveBedGainsRef = useRef({
    nature: track?.natureGain ?? 0,
    music: track?.musicGain ?? 0,
    drums: track?.drumsGain ?? 0,
    noise: track?.noiseGain ?? 0,
  });
  const soundscapeActive =
    track?.liveMix === true && isSoundscapeKey(compositionItems, track.musicKey);
  const soundscapeActiveRef = useRef(soundscapeActive);
  soundscapeActiveRef.current = soundscapeActive;
  const ambientMix = track?.ambientOnly === true && track.ambientKind === "mix";
  const ambientSoundscape =
    track?.ambientOnly === true && track.ambientKind === "soundscape";
  const ambientSoundscapeRef = useRef(ambientSoundscape);
  ambientSoundscapeRef.current = ambientSoundscape;

  const onPlayingChangeRef = useRef(onPlayingChange);
  onPlayingChangeRef.current = onPlayingChange;
  // The strip mounts paused. Reporting that immediately makes the provider
  // clear `autoplay`, and the transport effect then pauses the click-started
  // voice — so the card play button only loads the strip.
  const skipInitialPauseReport = useRef(Boolean(autoplay));
  useLayoutEffect(() => {
    if (!track) return;
    if (skipInitialPauseReport.current && !playing) return;
    skipInitialPauseReport.current = false;
    onPlayingChangeRef.current?.(track.s3Key, playing);
  }, [track?.s3Key, playing, track]);
  const reportTime = useCallback(
    (t: number) => {
      if (!track) return;
      if (!onPlaybackTimeChange) return;
      // Throttle so we don't re-render the whole library on every `timeupdate`.
      if (Math.abs(t - lastReportedTimeRef.current) < 0.25) return;
      lastReportedTimeRef.current = t;
      onPlaybackTimeChange(track.s3Key, t);
    },
    [track, onPlaybackTimeChange],
  );

  function trackHasLiveBeds(): boolean {
    if (!track?.liveMix) return false;
    if ((track.natureKey ?? "").trim()) return true;
    if ((track.musicKey ?? "").trim()) return true;
    if ((track.noiseKey ?? "").trim()) return true;
    const drums = (track.drumsKey ?? "").trim();
    if (!drums) return false;
    return !isMelodicMusicKey(musicItems, track.musicKey ?? "");
  }

  function clearVoiceIntro() {
    if (voiceIntroTimerRef.current != null) {
      window.clearTimeout(voiceIntroTimerRef.current);
      voiceIntroTimerRef.current = null;
    }
  }

  function bedChannelVolume(channel: BedVolumeChannel, gain: number): number {
    const base =
      soundscapeActiveRef.current && channel === "music"
        ? soundscapeListenVolume(gain)
        : bedElementVolume(gain);
    return base * Math.min(1, Math.max(0, bedOutroGainRef.current));
  }

  /** Ambient soundscape plays on the main `<audio>`, not the music bed channel. */
  function applyAmbientSoundscapeVolume() {
    const el = audioRef.current;
    if (!el || !ambientSoundscapeRef.current) return;
    el.volume = soundscapeListenVolume(liveBedGainsRef.current.music);
  }

  function applyLiveBedVolumes() {
    const gains = liveBedGainsRef.current;
    const beds: Array<{ channel: BedVolumeChannel; el: HTMLAudioElement | null }> =
      [
        { channel: "nature", el: natureRef.current },
        { channel: "music", el: musicRef.current },
        { channel: "drums", el: drumsRef.current },
        { channel: "noise", el: noiseRef.current },
      ];
    for (const bed of beds) {
      setGaplessBedVolume(
        bed.el,
        bedChannelVolume(bed.channel, gains[bed.channel]),
      );
    }
  }

  /** Beds start at 0 and the voice waits out the lead-in, as in the server mix. */
  function bedLeadSeconds(): number {
    return trackHasLiveBeds() ? voiceIntroSeconds() : 0;
  }

  /** Soundscapes/compositions only — scrub music bed to the voice clock. */
  function syncSoundscapeToVoice(voiceSeconds: number) {
    if (!soundscapeActiveRef.current) return;
    seekGaplessBed(musicRef.current, voiceSeconds + bedLeadSeconds());
  }

  /** Back to the top of the lead-in, before the voice starts. */
  function rewindSoundscapeForLeadIn() {
    if (!soundscapeActiveRef.current) return;
    seekGaplessBed(musicRef.current, 0);
  }

  function clearBedOutro() {
    const o = bedOutroRef.current;
    if (o.raf != null) {
      window.cancelAnimationFrame(o.raf);
      o.raf = null;
    }
    o.active = false;
  }

  function voiceLenSeconds(): number {
    const d = durationRef.current;
    if (d > 0) return d;
    if (useDual) {
      const dd = dualRef.current?.duration ?? 0;
      if (Number.isFinite(dd) && dd > 0) return dd;
    }
    const ed = audioRef.current?.duration;
    if (typeof ed === "number" && Number.isFinite(ed) && ed > 0) return ed;
    return 0;
  }

  /** Post-voice bed tail: 10s hold + 10s fade. Zero when there is nothing to fade. */
  function outroPadSeconds(): number {
    if (!track || ambientMix || ambientSoundscape) return 0;
    return meditationOutroPadSeconds({
      fadeOut: track.fadeOut,
      hasLiveBeds: trackHasLiveBeds(),
    });
  }

  function fadeGainAtOutroOffset(intoOutro: number): number {
    if (intoOutro <= BED_OUTRO_HOLD_SECONDS) return 1;
    const t = Math.min(
      1,
      Math.max(
        0,
        (intoOutro - BED_OUTRO_HOLD_SECONDS) / BED_OUTRO_FADE_SECONDS,
      ),
    );
    // Equal-power-ish ease: stay fuller early, settle quietly at the end.
    return Math.cos((t * Math.PI) / 2);
  }

  /**
   * Soundscapes lock to the voice clock, including the tail.
   * Looping custom mixes are not seeked — only their fade follows the scrub.
   */
  function applyOutroAudible(
    intoOutro: number,
    voiceLen: number,
    seekSoundscape: boolean,
  ) {
    bedOutroGainRef.current = fadeGainAtOutroOffset(intoOutro);
    applyLiveBedVolumes();
    if (seekSoundscape) syncSoundscapeToVoice(voiceLen + intoOutro);
  }

  function parkVoiceAtEnd() {
    if (useDual) {
      dualRef.current?.pause();
      return;
    }
    audioRef.current?.pause();
  }

  /** Hold beds, then fade out after the voice stem ends. */
  function beginBedOutro(
    fromOffset = 0,
    opts?: { seekSoundscape?: boolean },
  ) {
    if (!track) return;
    if (!trackHasLiveBeds()) {
      bedOutroGainRef.current = 1;
      clearBedOutro();
      setPlaying(false);
      onPlayingChange?.(track.s3Key, false);
      if (!ambientSoundscape) onDismiss();
      return;
    }
    if (track.fadeOut === false) {
      bedOutroGainRef.current = 1;
      clearBedOutro();
      clearVoiceIntro();
      setPlaying(false);
      onPlayingChange?.(track.s3Key, false);
      if (!ambientSoundscape) onDismiss();
      return;
    }
    const pad = BED_OUTRO_HOLD_SECONDS + BED_OUTRO_FADE_SECONDS;
    const voiceLen = voiceLenSeconds();
    const offset = Math.min(pad, Math.max(0, fromOffset));
    const seekSoundscape = opts?.seekSoundscape !== false;
    clearBedOutro();
    clearVoiceIntro();
    outroParkedOffsetRef.current = null;
    bedOutroRef.current.active = true;
    bedOutroRef.current.originMs = performance.now() - offset * 1000;
    parkVoiceAtEnd();
    applyOutroAudible(offset, voiceLen, seekSoundscape);
    setPlaying(true);
    onPlayingChange?.(track.s3Key, true);
    const lead = timelineLeadIn();
    const timeline = lead + voiceLen + offset;
    setCurrent(timeline);
    reportTime(timeline);

    const s3Key = track.s3Key;
    const tick = (now: number) => {
      if (!bedOutroRef.current.active) return;
      const into = (now - bedOutroRef.current.originMs) / 1000;
      if (into >= pad - 0.02) {
        setCurrent(lead + voiceLen + pad);
        reportTime(lead + voiceLen + pad);
        bedOutroGainRef.current = 0;
        applyLiveBedVolumes();
        bedOutroRef.current.active = false;
        bedOutroRef.current.raf = null;
        bedOutroGainRef.current = 1;
        setPlaying(false);
        onPlayingChange?.(s3Key, false);
        if (!ambientSoundscapeRef.current) onDismiss();
        return;
      }
      bedOutroGainRef.current = fadeGainAtOutroOffset(into);
      applyLiveBedVolumes();
      const t = lead + voiceLen + into;
      setCurrent(t);
      reportTime(t);
      bedOutroRef.current.raf = window.requestAnimationFrame(tick);
    };
    bedOutroRef.current.raf = window.requestAnimationFrame(tick);
  }

  function seekTransport(v: number) {
    if (!track || ambientMix) return;
    const lead = timelineLeadIn();
    const voiceLen = voiceLenSeconds();
    const pad = outroPadSeconds();
    const end = lead + voiceLen + pad;
    const timeline = Math.min(end > 0 ? end : Math.max(0, v), Math.max(0, v));
    const keepPlaying =
      playing ||
      bedOutroRef.current.active ||
      voiceIntroTimerRef.current != null;

    // Scrubber includes lead-in pre-roll; media clock is voice-only.
    if (lead > 0 && timeline < lead - 0.05) {
      setCurrent(timeline);
      reportTime(timeline);
      if (!keepPlaying) return;
      clearVoiceIntro();
      leadInStartedMsRef.current = Date.now() - timeline * 1000;
      if (useDual) dualRef.current?.pause();
      else audioRef.current?.pause();
      voiceIntroTimerRef.current = window.setTimeout(() => {
        voiceIntroTimerRef.current = null;
        syncSoundscapeToVoice(0);
        if (useDual) {
          void dualRef.current?.play().catch(() => failVoicePlayback());
        } else {
          const el = audioRef.current;
          if (el) void playHtmlVoice(el).catch(() => failVoicePlayback());
        }
      }, Math.max(0, (lead - timeline) * 1000));
      return;
    }

    const voiceT = Math.max(0, timeline - lead);
    if (pad > 0 && voiceLen > 0 && voiceT >= voiceLen - 0.03) {
      const into = Math.min(pad, Math.max(0, voiceT - voiceLen));
      if (keepPlaying) {
        beginBedOutro(into);
        return;
      }
      clearBedOutro();
      outroParkedOffsetRef.current = into;
      parkVoiceAtEnd();
      applyOutroAudible(into, voiceLen, true);
      setCurrent(lead + voiceLen + into);
      reportTime(lead + voiceLen + into);
      return;
    }

    outroParkedOffsetRef.current = null;
    clearBedOutro();
    bedOutroGainRef.current = 1;
    applyLiveBedVolumes();

    if (useDual) {
      const dual = dualRef.current;
      if (!dual) return;
      if (!keepPlaying) dual.pause();
      dual.seek(voiceT);
      syncSoundscapeToVoice(voiceT);
      setCurrent(lead + voiceT);
      reportTime(lead + voiceT);
      if (!keepPlaying) return;
      clearVoiceIntro();
      if (shouldDelayVoice(voiceT)) {
        dual.pause();
        startOrResumePlayback();
      } else if (!dual.isPlaying) {
        void dual.play().catch(() => failVoicePlayback());
      }
      return;
    }

    const el = audioRef.current;
    if (!el) return;
    const voiceEnd =
      Number.isFinite(el.duration) && el.duration > 0 ? el.duration : voiceT;
    try {
      el.currentTime = Math.min(voiceT, voiceEnd);
    } catch {
      /* ignore seek before metadata */
    }
    syncSoundscapeToVoice(voiceT);
    setCurrent(lead + voiceT);
    reportTime(lead + voiceT);
    if (!keepPlaying) return;
    clearVoiceIntro();
    if (shouldDelayVoice(voiceT)) {
      el.pause();
      startOrResumePlayback();
    } else if (el.paused) {
      void playHtmlVoice(el).catch(() => failVoicePlayback());
    }
  }

  function voiceIntroSeconds(): number {
    if (!track || ambientMix || ambientSoundscape) return 0;
    return meditationLeadInSeconds({
      leadInSeconds: track.leadInSeconds,
      hasLiveBeds: trackHasLiveBeds(),
    });
  }

  /** Pre-roll on the scrubber when live beds delay the voice. */
  function timelineLeadIn(): number {
    return voiceIntroSeconds();
  }

  function shouldDelayVoice(atSeconds: number): boolean {
    return trackHasLiveBeds() && voiceIntroSeconds() > 0 && atSeconds < 0.08;
  }

  function absMediaUrl(src: string): string {
    try {
      return new URL(src, window.location.href).href;
    } catch {
      return src;
    }
  }

  /** Probe real voice duration from CDN (catalog may store the request target). */
  function probeVoiceDurationSeconds(url: string): Promise<number> {
    const candidates = voiceStemPlaybackCandidates(url).filter(
      (src) => src && !/\.mp3(?=\?|$)/i.test(src),
    );
    const list = candidates.length > 0 ? candidates : url ? [url] : [];
    if (list.length === 0) return Promise.resolve(0);
    return new Promise((resolve) => {
      let i = 0;
      const tryNext = () => {
        const src = list[i++];
        if (!src) {
          resolve(0);
          return;
        }
        const el = new Audio();
        el.preload = "metadata";
        const done = (sec: number) => {
          el.removeAttribute("src");
          el.load();
          resolve(sec);
        };
        el.onloadedmetadata = () => {
          const d = el.duration;
          if (Number.isFinite(d) && d > 0) done(d);
          else tryNext();
        };
        el.onerror = () => tryNext();
        el.src = src;
      };
      tryNext();
    });
  }

  function applyMeasuredVoiceDuration(sec: number) {
    if (!(sec > 0) || !Number.isFinite(sec)) return;
    measuredDurationRef.current = true;
    setDuration(sec);
  }

  function waitForCanPlay(el: HTMLAudioElement, timeoutMs = 12000): Promise<void> {
    if (el.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) {
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      const timer = window.setTimeout(() => {
        cleanup();
        reject(new Error("voice buffer timeout"));
      }, timeoutMs);
      const onReady = () => {
        cleanup();
        resolve();
      };
      const onErr = () => {
        cleanup();
        reject(new Error("voice source error"));
      };
      const cleanup = () => {
        window.clearTimeout(timer);
        el.removeEventListener("canplay", onReady);
        el.removeEventListener("error", onErr);
      };
      el.addEventListener("canplay", onReady);
      el.addEventListener("error", onErr);
    });
  }

  /** Play baked `<audio>` voice — AAC only (never leftover catalog `.mp3`). */
  async function playHtmlVoice(el: HTMLAudioElement): Promise<void> {
    applySpeechElementVolume(el);
    const candidates = voiceStemPlaybackCandidates(voiceUrl).filter(
      (src) => src && !/\.mp3(?=\?|$)/i.test(src),
    );
    const tried = new Set<string>();
    let lastErr: unknown;
    for (const src of candidates.length > 0 ? candidates : [voiceUrl]) {
      if (!src || tried.has(src) || /\.mp3(?=\?|$)/i.test(src)) continue;
      tried.add(src);
      const abs = absMediaUrl(src);
      if (el.currentSrc !== abs && el.src !== abs) {
        el.src = src;
        try {
          await waitForCanPlay(el);
        } catch (e) {
          lastErr = e;
          continue;
        }
      }
      try {
        await el.play();
        return;
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr instanceof Error ? lastErr : new Error("voice play failed");
  }

  function failVoicePlayback() {
    if (!track) return;
    setPlaying(false);
    onPlayingChange?.(track.s3Key, false);
  }

  function startOrResumePlayback() {
    if (!track) return;
    const parked = outroParkedOffsetRef.current;
    if (parked != null && outroPadSeconds() > 0) {
      outroParkedOffsetRef.current = null;
      beginBedOutro(parked);
      return;
    }
    outroParkedOffsetRef.current = null;
    bedOutroGainRef.current = 1;
    clearBedOutro();
    applyLiveBedVolumes();
    if (ambientMix) {
      setPlaying(true);
      onPlayingChange?.(track.s3Key, true);
      return;
    }
    if (useDual) {
      const dual = dualRef.current;
      if (!dual) return;
      clearVoiceIntro();
      setPlaying(true);
      onPlayingChange?.(track.s3Key, true);
      if (shouldDelayVoice(dual.currentTime)) {
        rewindSoundscapeForLeadIn();
        leadInStartedMsRef.current = Date.now();
        setCurrent(0);
        voiceIntroTimerRef.current = window.setTimeout(() => {
          voiceIntroTimerRef.current = null;
          syncSoundscapeToVoice(0);
          void dual.play().catch(() => failVoicePlayback());
        }, voiceIntroSeconds() * 1000);
        return;
      }
      syncSoundscapeToVoice(dual.currentTime);
      void dual.play().catch(() => failVoicePlayback());
      return;
    }
    const el = audioRef.current;
    if (!el) return;
    if (ambientSoundscape) {
      applyAmbientSoundscapeVolume();
      clearVoiceIntro();
      setPlaying(true);
      onPlayingChange?.(track.s3Key, true);
      // Start immediately — lead-buffer wait made Focus soundscapes feel stalled.
      void el.play().catch(() => failVoicePlayback());
      return;
    }
    applySpeechElementVolume(el);
    clearVoiceIntro();
    if (shouldDelayVoice(el.currentTime)) {
      rewindSoundscapeForLeadIn();
      setPlaying(true);
      onPlayingChange?.(track.s3Key, true);
      leadInStartedMsRef.current = Date.now();
      setCurrent(0);
      voiceIntroTimerRef.current = window.setTimeout(() => {
        voiceIntroTimerRef.current = null;
        // The composition has played through the lead-in; keep it there.
        syncSoundscapeToVoice(0);
        void playHtmlVoice(el).catch(() => failVoicePlayback());
      }, voiceIntroSeconds() * 1000);
      return;
    }
    syncSoundscapeToVoice(el.currentTime);
    void playHtmlVoice(el).catch(() => failVoicePlayback());
  }

  function pausePlayback() {
    if (bedOutroRef.current.active) {
      const into =
        (performance.now() - bedOutroRef.current.originMs) / 1000;
      outroParkedOffsetRef.current = Math.max(0, into);
    }
    clearVoiceIntro();
    clearBedOutro();
    applyLiveBedVolumes();
    // Always pause voice — beds follow `playing` via syncGaplessBed. Skipping
    // dual/audio when ambientMix left live-mix voice running after pause.
    audioRef.current?.pause();
    dualRef.current?.pause();
    if (track) onPlayingChange?.(track.s3Key, false);
    setPlaying(false);
  }

  /** Bed/voice elements only — used by playbackToggleNonce from the provider. */
  function togglePlaybackInternal() {
    if (ambientMix) {
      if (playing) pausePlayback();
      else startOrResumePlayback();
      return;
    }
    // Prefer audible/transport reality over React state so pause always stops
    // voice that raced ahead of beds (or desynced after async start).
    const voiceAudible =
      playing ||
      voiceIntroTimerRef.current != null ||
      Boolean(useDual && dualRef.current?.isPlaying) ||
      Boolean(
        !useDual &&
          audioRef.current &&
          !audioRef.current.paused &&
          !audioRef.current.ended,
      );
    if (voiceAudible) pausePlayback();
    else startOrResumePlayback();
  }

  /** Strip play button — Create · Sound may override to joint voice+beds transport. */
  function togglePlayback() {
    if (onExternalTransportToggle) {
      onExternalTransportToggle();
      return;
    }
    togglePlaybackInternal();
  }

  const stripPlaying =
    typeof externalPlaying === "boolean" ? externalPlaying : playing;

  useEffect(() => {
    liveBedGainsRef.current = {
      nature: track?.natureGain ?? 0,
      music: track?.musicGain ?? 0,
      drums: track?.drumsGain ?? 0,
      noise: track?.noiseGain ?? 0,
    };
    applyAmbientSoundscapeVolume();
  }, [track?.natureGain, track?.musicGain, track?.drumsGain, track?.noiseGain]);

  useEffect(() => {
    if (!bedVolumeApiRef) return;
    bedVolumeApiRef.current = {
      setBedVolume(channel, gain) {
        liveBedGainsRef.current[channel] = gain;
        if (ambientSoundscapeRef.current && channel === "music") {
          applyAmbientSoundscapeVolume();
          return;
        }
        const el =
          channel === "nature"
            ? natureRef.current
            : channel === "music"
              ? musicRef.current
              : channel === "drums"
                ? drumsRef.current
                : noiseRef.current;
        setGaplessBedVolume(el, bedChannelVolume(channel, gain));
      },
      setVoiceFxDial(dial) {
        dualRef.current?.setDial(dial);
      },
    };
    return () => {
      bedVolumeApiRef.current = null;
    };
  }, [bedVolumeApiRef]);

  useEffect(() => {
    const beds = [natureRef, musicRef, drumsRef, noiseRef];
    return () => {
      clearBedOutro();
      for (const ref of beds) releaseGaplessBed(ref.current);
    };
  }, []);

  useEffect(() => {
    setDualFailed(false);
  }, [track?.s3Key]);

  useEffect(() => {
    if (!track) {
      clearVoiceIntro();
      clearBedOutro();
      dualRef.current?.stop();
      return;
    }
    bedOutroGainRef.current = 1;
    outroParkedOffsetRef.current = null;
    clearBedOutro();
    seekingRef.current = false;
    lastReportedTimeRef.current = -Infinity;
    const shouldPlay = autoplayRef.current;
    measuredDurationRef.current = false;
    // Provisional catalog length until media metadata arrives.
    if (
      typeof track.durationSeconds === "number" &&
      track.durationSeconds > 0 &&
      !ambientMix
    ) {
      setDuration(track.durationSeconds);
    } else {
      setDuration(0);
    }

    if (ambientMix) {
      setCurrent(0);
      setDuration(0);
      if (shouldPlay) startOrResumePlayback();
      else {
        setPlaying(false);
        onPlayingChange?.(track.s3Key, false);
      }
      return () => {
        clearVoiceIntro();
      };
    }

    let cancelled = false;
    if (!ambientSoundscape && track.url) {
      void probeVoiceDurationSeconds(track.url).then((d) => {
        if (!cancelled && d > 0) applyMeasuredVoiceDuration(d);
      });
    }

    if (useDual && track.dryUrl) {
      const dual = dualRef.current;
      dual.onEnded = () => {
        if (cancelled) return;
        beginBedOutro(0, { seekSoundscape: false });
      };
      if (dual.isPlaying) {
        if (!shouldPlay) {
          dual.pause();
          setPlaying(false);
          onPlayingChange?.(track.s3Key, false);
        } else if (
          trackHasLiveBeds() &&
          shouldDelayVoice(0) &&
          dual.currentTime < 0.5
        ) {
          // Voice raced ahead of beds (gesture start before strip mount).
          // Reset so lead-in + beds start together.
          dual.pause();
          dual.seek(0);
          startOrResumePlayback();
        } else {
          setPlaying(true);
          onPlayingChange?.(track.s3Key, true);
        }
        void dual.whenDuration().then((d) => {
          if (!cancelled && d > 0) applyMeasuredVoiceDuration(d);
        });
        return () => {
          cancelled = true;
          dual.onEnded = null;
        };
      }
      void dual
        .load(track.dryUrl, track.wetUrl ?? null, voiceFxDial, track.url)
        .then(() => {
          if (cancelled) return;
          if (autoplayRef.current) {
            startOrResumePlayback();
          } else {
            setPlaying(false);
            onPlayingChange?.(track.s3Key, false);
          }
          void dual.whenDuration().then((d) => {
            if (!cancelled && d > 0) applyMeasuredVoiceDuration(d);
          });
        })
        .catch(() => {
          if (cancelled) return;
          setDualFailed(true);
          setPlaying(false);
          onPlayingChange?.(track.s3Key, false);
        });
      return () => {
        cancelled = true;
        dual.onEnded = null;
      };
    }
    dualRef.current?.stop();
    const el = audioRef.current;
    if (!el) {
      return () => {
        cancelled = true;
      };
    }
    if (ambientSoundscape) {
      applyAmbientSoundscapeVolume();
      if (shouldPlay) startOrResumePlayback();
      else {
        el.pause();
        setPlaying(false);
        onPlayingChange?.(track.s3Key, false);
      }
      return () => {
        cancelled = true;
        clearVoiceIntro();
      };
    }
    el.load();
    applySpeechElementVolume(el);
    if (shouldPlay) startOrResumePlayback();
    else {
      el.pause();
      setPlaying(false);
      onPlayingChange?.(track.s3Key, false);
    }
    return () => {
      cancelled = true;
      clearVoiceIntro();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- restart when the stem changes; autoplay via ref (HMR-safe)
  }, [track?.s3Key, track?.url, track?.ambientKind, track?.dryUrl, track?.wetUrl, useDual]);

  useEffect(() => {
    if (!useDual) return;
    dualRef.current?.setDial(track?.voiceFxDial ?? 100);
  }, [track?.voiceFxDial, useDual]);

  useEffect(() => {
    return () => {
      dualRef.current.onEnded = null;
    };
  }, []);

  useEffect(() => {
    const beds: Array<{
      channel: BedVolumeChannel;
      el: HTMLAudioElement | null;
      key: string;
    }> = [
      {
        channel: "nature",
        el: natureRef.current,
        key: track?.liveMix ? track.natureKey ?? "" : "",
      },
      {
        channel: "music",
        el: musicRef.current,
        key: track?.liveMix ? track.musicKey ?? "" : "",
      },
      {
        channel: "drums",
        el: drumsRef.current,
        key: track?.liveMix
          ? isMelodicMusicKey(musicItems, track.musicKey ?? "")
            ? ""
            : track.drumsKey ?? ""
          : "",
      },
      {
        channel: "noise",
        el: noiseRef.current,
        key: track?.liveMix ? track.noiseKey ?? "" : "",
      },
    ];
    for (const bed of beds) {
      const el = bed.el;
      if (!el) continue;
      const volume = bedChannelVolume(
        bed.channel,
        liveBedGainsRef.current[bed.channel],
      );
      if (!mediaBase || !bed.key.trim()) {
        syncGaplessBed(el, { url: null, volume, playing: false });
        continue;
      }
      syncGaplessBed(el, {
        url: mediaFileUrl(
          mediaBase,
          backgroundAudioPlaybackKey(bed.key),
          track?.mediaCacheBust,
        ),
        fallbackUrl: null,
        volume,
        playing,
        leadSec: ambientMix ? 0.4 : undefined,
        leadTimeoutMs: ambientMix ? 2000 : undefined,
        onPlaybackBlocked:
          ambientMix || track?.liveMix
            ? () => {
                setPlaying(false);
                if (track) onPlayingChange?.(track.s3Key, false);
              }
            : undefined,
      });
    }
  }, [
    track?.liveMix,
    track?.natureKey,
    track?.musicKey,
    track?.drumsKey,
    track?.noiseKey,
    track?.natureGain,
    track?.musicGain,
    track?.drumsGain,
    track?.noiseGain,
    track?.mediaCacheBust,
    track?.s3Key,
    playing,
    mediaBase,
    musicItems,
    soundscapeActive,
    ambientMix,
    onPlayingChange,
    track,
  ]);

  useEffect(() => {
    if (!track) return;
    if (playbackToggleNonce === lastToggleNonceRef.current) return;
    lastToggleNonceRef.current = playbackToggleNonce;
    // Always drive strip elements — never the Create · Sound external bridge
    // (that bridge itself calls toggleCurrent → this nonce).
    togglePlaybackInternal();
  }, [playbackToggleNonce, track]);

  useEffect(() => {
    if (useDual) return;
    const el = audioRef.current;
    if (!el || !track || ambientMix) return;

    const onTime = () => {
      if (
        seekingRef.current ||
        bedOutroRef.current.active ||
        outroParkedOffsetRef.current != null ||
        voiceIntroTimerRef.current != null
      ) {
        return;
      }
      const lead = timelineLeadIn();
      const t = lead + el.currentTime;
      setCurrent(t);
      reportTime(t);
    };
    const syncDuration = () => {
      const d = el.duration;
      if (Number.isFinite(d) && d > 0) applyMeasuredVoiceDuration(d);
    };
    const onPlay = () => {
      setPlaying(true);
      onPlayingChange?.(track.s3Key, true);
    };
    const onPause = () => {
      // Voice pause at the end of narration is the start of the bed tail.
      if (bedOutroRef.current.active || outroParkedOffsetRef.current != null) {
        return;
      }
      setPlaying(false);
      onPlayingChange?.(track.s3Key, false);
    };
    const onEnded = () => {
      // Live beds: hold then fade. Focus soundscapes / no beds: dismiss (or keep strip).
      beginBedOutro(0, { seekSoundscape: false });
    };

    el.addEventListener("timeupdate", onTime);
    el.addEventListener("durationchange", syncDuration);
    el.addEventListener("loadedmetadata", syncDuration);
    el.addEventListener("play", onPlay);
    el.addEventListener("pause", onPause);
    el.addEventListener("ended", onEnded);

    return () => {
      el.removeEventListener("timeupdate", onTime);
      el.removeEventListener("durationchange", syncDuration);
      el.removeEventListener("loadedmetadata", syncDuration);
      el.removeEventListener("play", onPlay);
      el.removeEventListener("pause", onPause);
      el.removeEventListener("ended", onEnded);
    };
  }, [
    track,
    ambientMix,
    ambientSoundscape,
    onPlayingChange,
    onDismiss,
    reportTime,
    useDual,
  ]);

  useEffect(() => {
    if (!useDual || !track || ambientMix) return;
    let raf = 0;
    const tick = () => {
      const dual = dualRef.current;
      if (
        dual &&
        !seekingRef.current &&
        !bedOutroRef.current.active &&
        outroParkedOffsetRef.current == null &&
        voiceIntroTimerRef.current == null
      ) {
        const t = timelineLeadIn() + dual.currentTime;
        setCurrent(t);
        reportTime(t);
      }
      raf = window.requestAnimationFrame(tick);
    };
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [useDual, track, ambientMix, reportTime]);

  // Lead-in pre-roll on the scrubber (voice clock stays at 0 until speech starts).
  useEffect(() => {
    if (!track || ambientMix) return;
    const id = window.setInterval(() => {
      if (voiceIntroTimerRef.current == null || seekingRef.current) return;
      const lead = timelineLeadIn();
      if (lead <= 0) return;
      const into = Math.min(
        lead,
        (Date.now() - leadInStartedMsRef.current) / 1000,
      );
      setCurrent(into);
      reportTime(into);
    }, 250);
    return () => window.clearInterval(id);
  }, [track, ambientMix, reportTime]);

  useLayoutEffect(() => {
    if (!track) onHeightChange?.(0);
  }, [track, onHeightChange]);

  if (!track) return null;

  const leadInPad = timelineLeadIn();
  // Prefer measured media duration; catalog is provisional only.
  const voiceDur = duration > 0 ? duration : 0;
  // Same formula as library cards: voice + bed lead-in + bed outro.
  const timelineDuration =
    meditationSessionDurationSeconds({
      voiceSeconds: voiceDur > 0 ? voiceDur : null,
      liveMix: track.liveMix === true && !ambientMix && !ambientSoundscape,
      leadInSeconds: track.leadInSeconds,
      fadeOut: track.fadeOut,
      backgroundNatureKey: track.natureKey,
      backgroundMusicKey: track.musicKey,
      backgroundDrumsKey: track.drumsKey,
      backgroundNoiseKey: track.noiseKey,
    }) ?? (leadInPad > 0 ? leadInPad : 0);
  /** Looping ambient mixes have no timeline; meditations and soundscapes scrub. */
  const canSeekTransport = !ambientMix;

  function skipSeconds(delta: number) {
    if (!canSeekTransport) return;
    seekTransport(current + delta);
  }

  return (
    <PlayerStripView
      track={track}
      playing={stripPlaying}
      current={current}
      timelineDuration={timelineDuration}
      canSeek={canSeekTransport}
      onTogglePlay={togglePlayback}
      onSkip={skipSeconds}
      onSeek={seekTransport}
      onScrubStart={() => {
        seekingRef.current = true;
      }}
      onScrubEnd={() => {
        seekingRef.current = false;
      }}
      onClose={() => {
        pausePlayback();
        onDismiss();
      }}
      onOpen={onOpen}
      onReflect={onReflect}
      reflectActive={reflectActive}
      onHeightChange={onHeightChange}
      besideSidebar={besideSidebar}
      bottomOffsetPx={bottomOffsetPx}
      placement={placement}
      hiddenMedia={
        <>
          {ambientMix || useDual ? null : (
            <audio
              key={`${track.s3Key}:${voiceUrl}`}
              ref={audioRef}
              src={voiceUrl}
              preload="metadata"
              className="hidden"
              onError={(e) => {
                const el = e.currentTarget;
                // AAC-only — never fall back to catalog `.mp3` (mislabelled AAC garbage).
                const next = voiceStemPlaybackCandidates(voiceUrl).find(
                  (c) =>
                    c &&
                    !/\.mp3(?=\?|$)/i.test(c) &&
                    c !== el.currentSrc &&
                    c !== el.src,
                );
                if (!next || el.dataset.aacTriedNext) return;
                el.dataset.aacTriedNext = "1";
                el.src = next;
                if (playing || voiceIntroTimerRef.current != null) {
                  void el.play().catch(() => failVoicePlayback());
                }
              }}
            />
          )}
          {/* Looping is scheduled by syncGaplessBed, so these must not set `loop`. */}
          <audio ref={natureRef} className="hidden" playsInline />
          <audio ref={musicRef} className="hidden" playsInline />
          <audio ref={drumsRef} className="hidden" playsInline />
          <audio ref={noiseRef} className="hidden" playsInline />
        </>
      }
    />
  );
}

