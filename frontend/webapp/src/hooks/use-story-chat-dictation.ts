/**
 * Story chat dictation: live streaming partials with MediaRecorder+Whisper
 * fallback. Never duplicates committed text.
 *
 * Level source: shared dictation-level meter. Native uses VoiceNote (one
 * AVAudioEngine tap → speech + level events). Capgo was abandoned here
 * because it owned the mic without emitting levels, which froze the waveform
 * while text still streamed.
 */

import { Capacitor } from "@capacitor/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { isNativeApp } from "@/lib/native/native-bridge";
import { polishTranscript } from "@/lib/journal-on-device-speech";
import { transcribeJournalAudio } from "@/lib/medimade-api";
import {
  attachMediaStreamLevelTap,
  createDictationLevelMeter,
  type DictationLevelMode,
} from "@/lib/dictation-level";
import {
  applyDictationHypothesis,
  commitDictationTail,
  displayDictationTranscript,
  emptyDictationTranscript,
  type DictationTranscriptState,
} from "@/lib/dictation-transcript";
import {
  startVoiceNoteSession,
  type VoiceNoteSession,
} from "@/lib/voice-note";

type BrowserSpeechRecognition = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

type BrowserSpeechRecognitionEvent = {
  resultIndex: number;
  results: ArrayLike<{
    isFinal: boolean;
    0?: { transcript?: string };
  }>;
};

function language(): string {
  return (
    (typeof navigator !== "undefined" && navigator.language) || "en-US"
  );
}

function pickRecorderMime(): string {
  if (typeof MediaRecorder === "undefined") return "";
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
  ];
  return candidates.find((m) => MediaRecorder.isTypeSupported(m)) ?? "";
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => {
      const s = typeof r.result === "string" ? r.result : "";
      const i = s.indexOf(",");
      resolve(i === -1 ? s : s.slice(i + 1));
    };
    r.onerror = () => reject(r.error ?? new Error("Could not read recording"));
    r.readAsDataURL(blob);
  });
}

function joinParts(base: string, spoken: string): string {
  const a = base.trimEnd();
  const b = spoken.trim();
  if (!b) return a;
  if (!a) return b;
  if (/\s$/.test(base)) return `${base}${b}`;
  return `${a} ${b}`;
}

export type StoryChatDictationApi = {
  recording: boolean;
  busy: boolean;
  level: number;
  bars: number[];
  levelMode: DictationLevelMode;
  seconds: number;
  /** Live field text while recording (base + committed + interim). */
  liveText: string;
  /** Soft hint inside the composer (not a red error). */
  hint: string | null;
  start: (baseText: string) => Promise<void>;
  /** Discard this recording; restores base text. */
  cancel: () => Promise<string>;
  /** Stop and keep transcribed text in the field. */
  stop: () => Promise<string>;
  /** Stop and return text ready to send. */
  stopAndSend: () => Promise<string | null>;
};

export function useStoryChatDictation(): StoryChatDictationApi {
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const [level, setLevel] = useState(0);
  const [bars, setBars] = useState<number[]>(() =>
    Array.from({ length: 24 }, () => 0.12),
  );
  const [levelMode, setLevelMode] = useState<DictationLevelMode>("live");
  const [seconds, setSeconds] = useState(0);
  const [liveText, setLiveText] = useState("");
  const [hint, setHint] = useState<string | null>(null);

  const baseRef = useRef("");
  /** locked + current-segment tail — never wipe locked on segment restart. */
  const transcriptRef = useRef<DictationTranscriptState>(emptyDictationTranscript());
  const modeRef = useRef<"live" | "fallback" | null>(null);
  const activeRef = useRef(false);
  const recRef = useRef<BrowserSpeechRecognition | null>(null);
  const mediaRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const webLevelDetachRef = useRef<(() => void) | null>(null);
  const secondsTimerRef = useRef<number | null>(null);
  const voiceNoteRef = useRef<VoiceNoteSession | null>(null);
  const restartingRef = useRef(false);
  const meterRef = useRef(
    createDictationLevelMeter({
      barCount: 24,
      pulseAfterMs: 500,
    }),
  );

  useEffect(() => {
    return meterRef.current.subscribe((s) => {
      setLevel(s.level);
      setBars(s.bars);
      setLevelMode(s.mode);
    });
  }, []);

  const publishLive = useCallback(() => {
    const spoken = displayDictationTranscript(transcriptRef.current);
    setLiveText(joinParts(baseRef.current, spoken));
  }, []);

  const stopWebLevelTap = useCallback(() => {
    webLevelDetachRef.current?.();
    webLevelDetachRef.current = null;
  }, []);

  const releaseStream = useCallback(() => {
    stopWebLevelTap();
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    meterRef.current.disarm();
  }, [stopWebLevelTap]);

  const clearTimers = useCallback(() => {
    if (secondsTimerRef.current != null) {
      window.clearInterval(secondsTimerRef.current);
      secondsTimerRef.current = null;
    }
  }, []);

  const stopBrowserSpeech = useCallback(() => {
    const rec = recRef.current;
    recRef.current = null;
    if (!rec) return;
    try {
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      rec.stop();
    } catch {
      try {
        rec.abort();
      } catch {
        /* */
      }
    }
  }, []);

  const stopVoiceNote = useCallback(async (keep: boolean) => {
    const session = voiceNoteRef.current;
    voiceNoteRef.current = null;
    if (!session) return null as Awaited<
      ReturnType<VoiceNoteSession["stop"]>
    > | null;
    if (keep) {
      try {
        return await session.stop();
      } catch {
        return null;
      }
    }
    try {
      await session.cancel();
    } catch {
      /* */
    }
    return null;
  }, []);

  const stopMedia = useCallback(async () => {
    const rec = mediaRef.current;
    mediaRef.current = null;
    if (!rec || rec.state === "inactive") {
      releaseStream();
      return null as Blob | null;
    }
    const blob = await new Promise<Blob | null>((resolve) => {
      rec.onstop = () => {
        const parts = chunksRef.current;
        chunksRef.current = [];
        releaseStream();
        if (!parts.length) resolve(null);
        else
          resolve(
            new Blob(parts, {
              type: (parts[0] as Blob).type || "audio/webm",
            }),
          );
      };
      try {
        rec.stop();
      } catch {
        releaseStream();
        resolve(null);
      }
    });
    return blob;
  }, [releaseStream]);

  const teardownRecording = useCallback(async () => {
    activeRef.current = false;
    clearTimers();
    stopBrowserSpeech();
    await stopVoiceNote(false);
    await stopMedia();
    meterRef.current.disarm();
    modeRef.current = null;
    setRecording(false);
    setSeconds(0);
  }, [clearTimers, stopBrowserSpeech, stopVoiceNote, stopMedia]);

  useEffect(() => {
    return () => {
      void teardownRecording();
    };
  }, [teardownRecording]);

  const startBrowserLive = useCallback((onHypothesis: (text: string) => void) => {
    const w = window as unknown as {
      SpeechRecognition?: new () => BrowserSpeechRecognition;
      webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
    };
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SR) return false;
    const rec = new SR();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = language();
    let finalAcc = "";
    let danglingInterim = "";
    const publish = () => {
      onHypothesis(`${finalAcc} ${danglingInterim}`.trim());
    };
    const commitDangling = () => {
      // Chrome ends between sentences while the last utterance is still interim.
      if (!danglingInterim.trim()) return;
      finalAcc = `${finalAcc} ${danglingInterim}`.trim();
      danglingInterim = "";
      publish();
    };
    rec.onresult = (ev) => {
      let interim = "";
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const r = ev.results[i];
        const piece = (r?.[0]?.transcript ?? "").trim();
        if (!piece) continue;
        if (r?.isFinal) finalAcc = `${finalAcc} ${piece}`.trim();
        else interim = `${interim} ${piece}`.trim();
      }
      danglingInterim = interim;
      publish();
    };
    rec.onerror = () => {
      /* keep going; fallback if empty on stop */
    };
    rec.onend = () => {
      if (!activeRef.current || restartingRef.current) return;
      if (modeRef.current !== "live") return;
      commitDangling();
      // Freeze everything heard so far before the engine opens a new segment.
      transcriptRef.current = commitDictationTail(transcriptRef.current);
      onHypothesis(displayDictationTranscript(transcriptRef.current));
      restartingRef.current = true;
      try {
        rec.start();
      } catch {
        /* */
      }
      restartingRef.current = false;
    };
    recRef.current = rec;
    rec.start();
    return true;
  }, []);

  /**
   * Native: VoiceNote owns one mic tap → partials + level events.
   * Do not open a second getUserMedia stream while this runs.
   */
  const startNativeLive = useCallback(
    async (onHypothesis: (text: string) => void) => {
      if (!isNativeApp() || !Capacitor.isNativePlatform()) return false;
      try {
        meterRef.current.arm();
        const session = await startVoiceNoteSession({
          language: language(),
          onPartial: (text) => {
            onHypothesis((text || "").trim());
          },
          onLevel: (n) => {
            meterRef.current.push(n);
          },
        });
        voiceNoteRef.current = session;
        return true;
      } catch {
        meterRef.current.disarm();
        return false;
      }
    },
    [],
  );

  const startFallbackRecorder = useCallback(async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    streamRef.current = stream;
    chunksRef.current = [];
    const mime = pickRecorderMime();
    const rec = mime
      ? new MediaRecorder(stream, { mimeType: mime })
      : new MediaRecorder(stream);
    mediaRef.current = rec;
    rec.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunksRef.current.push(ev.data);
    };
    rec.start(200);
    meterRef.current.arm();
    stopWebLevelTap();
    webLevelDetachRef.current = attachMediaStreamLevelTap(stream, (n) =>
      meterRef.current.push(n),
    );
    modeRef.current = "fallback";
  }, [stopWebLevelTap]);

  const start = useCallback(
    async (baseText: string) => {
      if (recording || busy || activeRef.current) return;
      setHint(null);
      baseRef.current = baseText;
      transcriptRef.current = emptyDictationTranscript();
      setLiveText(baseText);
      setSeconds(0);
      secondsTimerRef.current = window.setInterval(
        () => setSeconds((s) => s + 1),
        1000,
      );

      const onHypothesis = (text: string) => {
        transcriptRef.current = applyDictationHypothesis(
          transcriptRef.current,
          text,
        );
        publishLive();
      };

      try {
        if (isNativeApp() && Capacitor.isNativePlatform()) {
          const ok = await startNativeLive(onHypothesis);
          if (ok) {
            modeRef.current = "live";
            activeRef.current = true;
            setRecording(true);
            return;
          }
        } else {
          const ok = startBrowserLive(onHypothesis);
          if (ok) {
            modeRef.current = "live";
            activeRef.current = true;
            setRecording(true);
            // One web mic stream for waveform; Web Speech runs alongside.
            meterRef.current.arm();
            try {
              const stream = await navigator.mediaDevices.getUserMedia({
                audio: true,
              });
              streamRef.current = stream;
              stopWebLevelTap();
              webLevelDetachRef.current = attachMediaStreamLevelTap(
                stream,
                (n) => meterRef.current.push(n),
              );
            } catch {
              /* pulse fallback from armed meter */
            }
            return;
          }
        }
        await startFallbackRecorder();
        activeRef.current = true;
        setRecording(true);
        setHint("Transcribing…");
      } catch (e) {
        activeRef.current = false;
        clearTimers();
        meterRef.current.disarm();
        setHint(
          e instanceof Error
            ? e.message
            : "Could not access the microphone. Check Settings.",
        );
        setRecording(false);
      }
    },
    [
      busy,
      recording,
      publishLive,
      startBrowserLive,
      startNativeLive,
      startFallbackRecorder,
      stopWebLevelTap,
      clearTimers,
    ],
  );

  const cancel = useCallback(async () => {
    const base = baseRef.current;
    await teardownRecording();
    transcriptRef.current = emptyDictationTranscript();
    setLiveText(base);
    setHint(null);
    setBusy(false);
    return base;
  }, [teardownRecording]);

  const finalizeLive = useCallback(() => {
    transcriptRef.current = commitDictationTail(transcriptRef.current);
    const spoken = displayDictationTranscript(transcriptRef.current);
    const finalText = joinParts(baseRef.current, spoken);
    transcriptRef.current = emptyDictationTranscript();
    return finalText;
  }, []);

  const stop = useCallback(async () => {
    if (!recording && !busy) return liveText;
    setBusy(true);
    const mode = modeRef.current;
    try {
      if (mode === "live") {
        const hadVoiceNote = Boolean(voiceNoteRef.current);
        // Always stop VoiceNote (not cancel) so the last segment is committed
        // into the native transcript before we tear down.
        const stopped = hadVoiceNote ? await stopVoiceNote(true) : null;
        const fromPartials = finalizeLive();
        stopBrowserSpeech();
        stopWebLevelTap();
        streamRef.current?.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        meterRef.current.disarm();
        clearTimers();
        activeRef.current = false;
        modeRef.current = null;
        setRecording(false);
        setSeconds(0);

        const fromNative = (stopped?.transcript || "").trim();
        const nativeJoined = fromNative
          ? joinParts(baseRef.current, polishTranscript(fromNative))
          : "";
        // Keep whichever transcript is longer — partials can win mid-stream,
        // native stop commits the final segment after silence.
        const text =
          nativeJoined.length > fromPartials.length
            ? nativeJoined
            : fromPartials || nativeJoined;
        setLiveText(text);
        if (!text.trim() || text.trim() === baseRef.current.trim()) {
          setHint("No speech detected");
          window.setTimeout(() => setHint(null), 2200);
        } else {
          setHint(null);
        }
        return text;
      }
      // Fallback whisper
      setHint("Transcribing…");
      setLiveText(baseRef.current);
      const blob = await stopMedia();
      clearTimers();
      stopBrowserSpeech();
      await stopVoiceNote(false);
      activeRef.current = false;
      modeRef.current = null;
      setRecording(false);
      setSeconds(0);
      if (!blob || blob.size < 256) {
        setHint("No speech detected");
        window.setTimeout(() => setHint(null), 2200);
        setLiveText(baseRef.current);
        return baseRef.current;
      }
      const audioBase64 = await blobToBase64(blob);
      const { text, deferred } = await transcribeJournalAudio({
        audioBase64,
        mimeType: blob.type || "audio/webm",
        durationSec: seconds,
        feature: "story-chat-dictation",
      });
      if (deferred) {
        setHint("Voice allowance used up for this month.");
        return baseRef.current;
      }
      const spoken = polishTranscript(text || "");
      if (!spoken) {
        setHint("No speech detected");
        window.setTimeout(() => setHint(null), 2200);
        setLiveText(baseRef.current);
        return baseRef.current;
      }
      const finalText = joinParts(baseRef.current, spoken);
      setLiveText(finalText);
      setHint(null);
      return finalText;
    } catch (e) {
      setHint(e instanceof Error ? e.message : "Transcription failed");
      return baseRef.current;
    } finally {
      setBusy(false);
    }
  }, [
    recording,
    busy,
    liveText,
    finalizeLive,
    stopVoiceNote,
    stopBrowserSpeech,
    stopWebLevelTap,
    clearTimers,
    stopMedia,
    seconds,
  ]);

  const stopAndSend = useCallback(async () => {
    const text = await stop();
    const trimmed = text.trim();
    if (!trimmed || trimmed === baseRef.current.trim()) return null;
    return text;
  }, [stop]);

  return {
    recording,
    busy,
    level,
    bars,
    levelMode,
    seconds,
    liveText,
    hint,
    start,
    cancel,
    stop,
    stopAndSend,
  };
}
