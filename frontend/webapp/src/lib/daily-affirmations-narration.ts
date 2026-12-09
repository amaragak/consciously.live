/**
 * Narrate today's affirmations (one TTS clip per line), stitch with silence,
 * and drive the library player strip with soundscape + loop / timed repeat.
 */

import {
  AFFIRMATION_LINE_COUNT,
  estimateAffirmationNarrationCredits,
  loadAffirmations,
  localDateKey,
  noteAffirmationEngagement,
  patchAffirmationNarration,
  visibleAffirmationLines,
  type AffirmationNarrationMeta,
} from "@/lib/daily-affirmations";
import { affirmationSpeechBlob } from "@/lib/daily-affirmations-speak";
import { pushAppToast } from "@/lib/app-toast";
import type { LibraryActiveTrack } from "@/components/library-audio-strip";
import { rememberRecentSound } from "@/lib/create-sound-picks";

const IDB_NAME = "mm_affirmations_narration_v1";
const IDB_STORE = "days";
const SILENCE_SEC = 4;
const S3_PREFIX = "affirmations:narration:";

export type AffirmationCue = {
  index: number;
  text: string;
  start: number;
  duration: number;
};

export type AffirmationNarrationAudio = {
  dateKey: string;
  blob: Blob;
  cues: AffirmationCue[];
  totalDuration: number;
};

type DayRecord = {
  dateKey: string;
  /** WAV bytes */
  audio: ArrayBuffer;
  cues: AffirmationCue[];
  totalDuration: number;
  contentType: string;
};

let memoryAudio: AffirmationNarrationAudio | null = null;
let narrateInflight: Promise<AffirmationNarrationAudio> | null = null;

type PlaybackHandles = {
  playTrack: (track: LibraryActiveTrack) => void;
  patchNowPlaying: (
    updater: (prev: LibraryActiveTrack) => LibraryActiveTrack | null,
  ) => void;
  seekTo: (timeSeconds: number) => void;
  dismiss: () => void;
  setPlaybackTimeListener: (
    fn: ((s3Key: string, timeSeconds: number) => void) | null,
  ) => void;
};

type PlaybackSession = {
  dateKey: string;
  s3Key: string;
  cues: AffirmationCue[];
  totalDuration: number;
  repeatFor: AffirmationNarrationMeta["repeatFor"];
  startedAtMs: number;
  stopAfterCurrent: boolean;
  lastIndex: number;
  objectUrl: string;
  soundscapeKey: string | null;
  /** Prevent double-restart when looping near the end. */
  loopingAt: number;
};

let session: PlaybackSession | null = null;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE, { keyPath: "dateKey" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB open failed"));
  });
}

async function idbPut(record: DayRecord): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, "readwrite");
    tx.objectStore(IDB_STORE).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB put failed"));
  });
  db.close();
}

async function idbGet(dateKey: string): Promise<DayRecord | null> {
  const db = await openDb();
  const row = await new Promise<DayRecord | null>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, "readonly");
    const req = tx.objectStore(IDB_STORE).get(dateKey);
    req.onsuccess = () => resolve((req.result as DayRecord | undefined) ?? null);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB get failed"));
  });
  db.close();
  return row;
}

async function idbDeleteOtherDays(keep: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, "readwrite");
    const store = tx.objectStore(IDB_STORE);
    const req = store.openCursor();
    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor) return;
      if (cursor.key !== keep) cursor.delete();
      cursor.continue();
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB prune failed"));
  });
  db.close();
}

function encodeWav(buffer: AudioBuffer): Blob {
  const channels = 1;
  const sampleRate = buffer.sampleRate;
  const samples = buffer.getChannelData(0);
  const dataLength = samples.length * 2;
  const header = 44;
  const out = new ArrayBuffer(header + dataLength);
  const view = new DataView(out);
  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataLength, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * channels * 2, true);
  view.setUint16(32, channels * 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataLength, true);
  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]!));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }
  return new Blob([out], { type: "audio/wav" });
}

async function decodeBlob(ctx: AudioContext, blob: Blob): Promise<AudioBuffer> {
  const ab = await blob.arrayBuffer();
  return ctx.decodeAudioData(ab.slice(0));
}

async function stitchClips(
  clips: { text: string; blob: Blob }[],
): Promise<{ blob: Blob; cues: AffirmationCue[]; totalDuration: number }> {
  const ctx = new AudioContext();
  try {
    const buffers: AudioBuffer[] = [];
    for (const clip of clips) {
      buffers.push(await decodeBlob(ctx, clip.blob));
    }
    const sampleRate = buffers[0]?.sampleRate || 44100;
    const silenceFrames = Math.round(SILENCE_SEC * sampleRate);
    const cues: AffirmationCue[] = [];
    let totalFrames = 0;
    for (let i = 0; i < buffers.length; i++) {
      const buf = buffers[i]!;
      const start = totalFrames / sampleRate;
      cues.push({
        index: i,
        text: clips[i]!.text,
        start,
        duration: buf.duration,
      });
      totalFrames += buf.length;
      if (i < buffers.length - 1) totalFrames += silenceFrames;
    }
    const offline = new OfflineAudioContext(1, Math.max(1, totalFrames), sampleRate);
    let cursor = 0;
    for (let i = 0; i < buffers.length; i++) {
      const buf = buffers[i]!;
      const src = offline.createBufferSource();
      // Mixdown to mono for a smaller WAV.
      const mono = offline.createBuffer(1, buf.length, sampleRate);
      const dest = mono.getChannelData(0);
      const ch0 = buf.getChannelData(0);
      if (buf.numberOfChannels === 1) {
        dest.set(ch0);
      } else {
        const ch1 = buf.getChannelData(1);
        for (let f = 0; f < buf.length; f++) {
          dest[f] = (ch0[f]! + ch1[f]!) * 0.5;
        }
      }
      src.buffer = mono;
      src.connect(offline.destination);
      src.start(cursor / sampleRate);
      cursor += buf.length;
      if (i < buffers.length - 1) cursor += silenceFrames;
    }
    const rendered = await offline.startRendering();
    const blob = encodeWav(rendered);
    return { blob, cues, totalDuration: rendered.duration };
  } finally {
    void ctx.close();
  }
}

function cueIndexAt(cues: AffirmationCue[], t: number): number {
  if (!cues.length) return 0;
  let idx = 0;
  for (let i = 0; i < cues.length; i++) {
    if (t + 0.05 >= cues[i]!.start) idx = i;
    else break;
  }
  return idx;
}

function stripLabel(index: number, total: number, text: string): string {
  const clipped = text.length > 42 ? `${text.slice(0, 40)}…` : text;
  return `${index + 1} of ${total} · ${clipped}`;
}

export function affirmationNarrationS3Key(dateKey: string): string {
  return `${S3_PREFIX}${dateKey}`;
}

export function isAffirmationNarrationTrack(s3Key: string | null | undefined): boolean {
  return Boolean(s3Key?.startsWith(S3_PREFIX));
}

export async function loadTodayNarrationAudio(): Promise<AffirmationNarrationAudio | null> {
  const today = localDateKey();
  if (memoryAudio?.dateKey === today) return memoryAudio;
  try {
    const row = await idbGet(today);
    if (!row) return null;
    const audio: AffirmationNarrationAudio = {
      dateKey: row.dateKey,
      blob: new Blob([row.audio], { type: row.contentType || "audio/wav" }),
      cues: row.cues,
      totalDuration: row.totalDuration,
    };
    memoryAudio = audio;
    return audio;
  } catch {
    return null;
  }
}

export async function narrateTodayAffirmations(opts?: {
  onProgress?: (done: number, total: number) => void;
}): Promise<AffirmationNarrationAudio> {
  if (narrateInflight) return narrateInflight;
  const today = localDateKey();
  const lines = visibleAffirmationLines()
    .filter((line) => !line.removed)
    .map((line) => line.text.trim())
    .filter(Boolean);
  if (!lines.length) throw new Error("No affirmations to narrate");
  const credits = estimateAffirmationNarrationCredits(lines);
  patchAffirmationNarration({ status: "narrating", credits, readyAt: null });
  noteAffirmationEngagement();

  narrateInflight = (async () => {
    try {
      const clips: { text: string; blob: Blob }[] = [];
      for (let i = 0; i < lines.length; i++) {
        const text = lines[i]!;
        const blob = await affirmationSpeechBlob(text);
        clips.push({ text, blob });
        opts?.onProgress?.(i + 1, lines.length);
      }
      const stitched = await stitchClips(clips);
      const ab = await stitched.blob.arrayBuffer();
      await idbPut({
        dateKey: today,
        audio: ab,
        cues: stitched.cues,
        totalDuration: stitched.totalDuration,
        contentType: "audio/wav",
      });
      void idbDeleteOtherDays(today);
      const audio: AffirmationNarrationAudio = {
        dateKey: today,
        blob: stitched.blob,
        cues: stitched.cues,
        totalDuration: stitched.totalDuration,
      };
      memoryAudio = audio;
      patchAffirmationNarration({
        status: "ready",
        credits,
        readyAt: new Date().toISOString(),
      });
      pushAppToast("Today's affirmations are ready to play", {
        action: {
          label: "Play",
          onClick: () => {
            window.dispatchEvent(new Event("mm-affirmations-play-ready"));
          },
        },
      });
      return audio;
    } catch (e) {
      patchAffirmationNarration({ status: "idle", readyAt: null });
      throw e;
    } finally {
      narrateInflight = null;
    }
  })();

  return narrateInflight;
}

export function stopAffirmationNarrationPlayback(handles: PlaybackHandles) {
  if (session) {
    URL.revokeObjectURL(session.objectUrl);
    session = null;
  }
  handles.setPlaybackTimeListener(null);
}

export async function playTodayAffirmationNarration(
  handles: PlaybackHandles,
  opts: {
    soundscapeKey: string | null;
    soundscapeName?: string | null;
    repeatFor: AffirmationNarrationMeta["repeatFor"];
  },
): Promise<void> {
  const today = localDateKey();
  const audio = await loadTodayNarrationAudio();
  if (!audio || audio.dateKey !== today) {
    throw new Error("Narrate today's affirmations first");
  }
  noteAffirmationEngagement();
  if (opts.soundscapeKey) rememberRecentSound(opts.soundscapeKey);

  stopAffirmationNarrationPlayback(handles);

  const objectUrl = URL.createObjectURL(audio.blob);
  const s3Key = affirmationNarrationS3Key(today);
  const first = audio.cues[0];
  const total = audio.cues.length || AFFIRMATION_LINE_COUNT;
  session = {
    dateKey: today,
    s3Key,
    cues: audio.cues,
    totalDuration: audio.totalDuration,
    repeatFor: opts.repeatFor,
    startedAtMs: Date.now(),
    stopAfterCurrent: false,
    lastIndex: 0,
    objectUrl,
    soundscapeKey: opts.soundscapeKey,
    loopingAt: 0,
  };

  const buildTrack = (index: number): LibraryActiveTrack => {
    const cue = audio.cues[index] ?? audio.cues[0];
    return {
      url: objectUrl,
      title: "Today's affirmations",
      s3Key,
      speakerName: cue
        ? stripLabel(index, total, cue.text)
        : `${total} affirmations`,
      musicKey: opts.soundscapeKey || undefined,
      musicGain: opts.soundscapeKey ? 50 : undefined,
      natureKey: "",
      drumsKey: "",
      noiseKey: "",
      leadInSeconds: 0,
      fadeOut: true,
      durationSeconds: audio.totalDuration,
    };
  };
  handles.playTrack(buildTrack(0));

  handles.setPlaybackTimeListener((key, t) => {
    const s = session;
    if (!s || key !== s.s3Key) return;

    const limitSec =
      s.repeatFor === "until"
        ? null
        : Number.parseInt(s.repeatFor, 10) * 60;
    if (limitSec != null && !s.stopAfterCurrent) {
      const elapsed = (Date.now() - s.startedAtMs) / 1000;
      if (elapsed >= limitSec) s.stopAfterCurrent = true;
    }

    const idx = cueIndexAt(s.cues, t);
    const cue = s.cues[idx];
    if (cue && idx !== s.lastIndex) {
      s.lastIndex = idx;
      handles.patchNowPlaying((prev) => {
        if (!prev || prev.s3Key !== s.s3Key) return prev;
        return {
          ...prev,
          speakerName: stripLabel(idx, s.cues.length, cue.text),
        };
      });
    }

    if (s.stopAfterCurrent && cue) {
      const end = cue.start + cue.duration;
      if (t >= end - 0.08) {
        stopAffirmationNarrationPlayback(handles);
        handles.dismiss();
        return;
      }
    }

    /* Restart the track before the strip fires bed-outro / dismiss. */
    if (!s.stopAfterCurrent && t >= s.totalDuration - 0.35) {
      const now = Date.now();
      if (now - s.loopingAt < 800) return;
      s.loopingAt = now;
      s.lastIndex = -1;
      handles.playTrack({
        url: s.objectUrl,
        title: "Today's affirmations",
        s3Key: s.s3Key,
        speakerName: s.cues[0]
          ? stripLabel(0, s.cues.length, s.cues[0].text)
          : "Today's affirmations",
        musicKey: s.soundscapeKey || undefined,
        musicGain: s.soundscapeKey ? 50 : undefined,
        natureKey: "",
        drumsKey: "",
        noiseKey: "",
        leadInSeconds: 0,
        fadeOut: true,
        durationSeconds: s.totalDuration,
      });
    }
  });
}

export function syncAffirmationPlaybackSoundscape(
  handles: PlaybackHandles,
  soundscapeKey: string | null,
) {
  if (!session) return;
  session.soundscapeKey = soundscapeKey;
  if (soundscapeKey) rememberRecentSound(soundscapeKey);
  handles.patchNowPlaying((prev) => {
    if (!prev || prev.s3Key !== session?.s3Key) return prev;
    return {
      ...prev,
      musicKey: soundscapeKey || undefined,
      musicGain: soundscapeKey ? 50 : undefined,
    };
  });
}

export function setAffirmationPlaybackRepeat(
  repeatFor: AffirmationNarrationMeta["repeatFor"],
) {
  if (!session) return;
  session.repeatFor = repeatFor;
  session.stopAfterCurrent = false;
  session.startedAtMs = Date.now();
}

/** 0-based index of the affirmation currently playing, or null. */
export function affirmationPlaybackIndex(): number | null {
  if (!session || session.lastIndex < 0) return null;
  return session.lastIndex;
}

/** True when today's store says ready and audio is loadable (or in memory). */
export async function todayNarrationIsPlayable(): Promise<boolean> {
  const store = loadAffirmations();
  const today = localDateKey();
  if (store.narration?.dateKey !== today || store.narration.status !== "ready") {
    return false;
  }
  const audio = await loadTodayNarrationAudio();
  return Boolean(audio && audio.cues.length);
}
