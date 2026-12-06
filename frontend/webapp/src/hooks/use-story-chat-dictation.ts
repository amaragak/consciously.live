/**
 * Story chat dictation: live streaming partials into the shared strip UI.
 *
 * Native (consciously-dictation-use-plugin): @capgo/capacitor-speech-recognition
 * owns the mic (partialResults + audioLevel). No second recorder, no Whisper.
 *
 * Web: browser SpeechRecognition + optional getUserMedia levels only.
 *
 * Was: VoiceNote single-capture SFSpeech + MediaRecorder/Whisper fallback
 * (commented below — do not delete).
 */

import { Capacitor } from "@capacitor/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { isNativeApp } from "@/lib/native/native-bridge";
import { polishTranscript } from "@/lib/journal-on-device-speech";
/* Was: Whisper-on-stop fallback (consciously-dictation-use-plugin — commented out).
import { transcribeJournalAudio } from "@/lib/medimade-api";
*/
import {
  attachMediaStreamLevelTap,
  createDictationLevelMeter,
  type DictationLevelMode,
} from "@/lib/dictation-level";
import {
  commitDictationTail,
  displayDictationTranscript,
  emptyDictationTranscript,
  type DictationTranscriptState,
} from "@/lib/dictation-transcript";
import {
  canUseCapgoSpeech,
  startCapgoSpeechSession,
  type CapgoSpeechSession,
} from "@/lib/capgo-speech-dictation";
/* Was: custom VoiceNote recognition (consciously-dictation-use-plugin — superseded).
import {
  startVoiceNoteSession,
  type VoiceNoteSession,
} from "@/lib/voice-note";
*/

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

function joinParts(base: string, spoken: string): string {
  const a = base.trimEnd();
  const b = spoken.trim();
  if (!b) return a;
  if (!a) return b;
  if (/\s$/.test(base)) return `${base}${b}`;
  return `${a} ${b}`;
}

const MIC_DENIED =
  "Couldn't use the microphone. Allow microphone access for Consciously in Settings, then try again.";
const SILENCE_HINT = "Didn't catch anything. Try again.";
/** True pause with no voice / partials before auto-stop — not max length. */
const SILENCE_MS = 30_000;
const VOICE_LEVEL_FLOOR = 0.06;

export type StoryChatDictationApi = {
  recording: boolean;
  busy: boolean;
  level: number;
  bars: number[];
  levelMode: DictationLevelMode;
  seconds: number;
  /** Live field text while recording (base + committed + interim). */
  liveText: string;
  /** Text already in the field when recording started. */
  baseText: string;
  /** Confirmed words after the base (normal colour). */
  lockedSpoken: string;
  /** Interim hypothesis still settling (muted colour). */
  interimSpoken: string;
  /** Soft hint / error under the field (not a toast). */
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
  const [baseText, setBaseText] = useState("");
  const [lockedSpoken, setLockedSpoken] = useState("");
  const [interimSpoken, setInterimSpoken] = useState("");
  const [hint, setHint] = useState<string | null>(null);

  const baseRef = useRef("");
  const transcriptRef = useRef<DictationTranscriptState>(emptyDictationTranscript());
  const modeRef = useRef<"live" | null>(null);
  const activeRef = useRef(false);
  const lastSpeechAtRef = useRef(0);
  const silenceTimerRef = useRef<number | null>(null);
  const stopRef = useRef<(() => Promise<string>) | null>(null);
  const recRef = useRef<BrowserSpeechRecognition | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const webLevelDetachRef = useRef<(() => void) | null>(null);
  const secondsTimerRef = useRef<number | null>(null);
  const capgoRef = useRef<CapgoSpeechSession | null>(null);
  /* Was: VoiceNote session ref.
  const voiceNoteRef = useRef<VoiceNoteSession | null>(null);
  const mediaRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  */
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
    const t = transcriptRef.current;
    const spoken = displayDictationTranscript(t);
    setLockedSpoken(t.locked.trim());
    setInterimSpoken(t.tail.trim());
    setLiveText(joinParts(baseRef.current, spoken));
    if (spoken.trim()) {
      lastSpeechAtRef.current = Date.now();
    }
  }, []);

  const stopWebLevelTap = useCallback(() => {
    webLevelDetachRef.current?.();
    webLevelDetachRef.current = null;
  }, []);

  const clearTimers = useCallback(() => {
    if (secondsTimerRef.current != null) {
      window.clearInterval(secondsTimerRef.current);
      secondsTimerRef.current = null;
    }
    if (silenceTimerRef.current != null) {
      window.clearInterval(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
  }, []);

  const micErrorMessage = useCallback((e: unknown) => {
    const name =
      e && typeof e === "object" && "name" in e
        ? String((e as { name?: string }).name)
        : "";
    const msg = e instanceof Error ? e.message : "";
    if (
      name === "NotAllowedError" ||
      name === "PermissionDeniedError" ||
      /permission|denied|not allowed|access|microphone|speech/i.test(msg)
    ) {
      return msg && /Settings|microphone|speech|Dictation/i.test(msg)
        ? msg
        : MIC_DENIED;
    }
    return msg || MIC_DENIED;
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

  const stopCapgo = useCallback(async () => {
    const session = capgoRef.current;
    capgoRef.current = null;
    if (!session) return;
    try {
      await session.stop();
    } catch {
      /* */
    }
  }, []);

  const teardownRecording = useCallback(async () => {
    activeRef.current = false;
    clearTimers();
    stopBrowserSpeech();
    await stopCapgo();
    stopWebLevelTap();
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    meterRef.current.disarm();
    modeRef.current = null;
    setRecording(false);
    setSeconds(0);
  }, [clearTimers, stopBrowserSpeech, stopCapgo, stopWebLevelTap]);

  useEffect(() => {
    return () => {
      void teardownRecording();
    };
  }, [teardownRecording]);

  const startBrowserLive = useCallback(
    (onLockedInterim: (locked: string, interim: string) => void) => {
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
        onLockedInterim(finalAcc.trim(), danglingInterim.trim());
      };
      const commitDangling = () => {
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
        /* keep going */
      };
      rec.onend = () => {
        if (!activeRef.current || restartingRef.current) return;
        if (modeRef.current !== "live") return;
        commitDangling();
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
    },
    [],
  );

  /**
   * Native: Capgo owns the mic → partials + audioLevel (no second input).
   */
  const startNativeLive = useCallback(
    async (
      onLockedInterim: (locked: string, interim: string) => void,
    ) => {
      if (!canUseCapgoSpeech()) return false;
      try {
        meterRef.current.arm();
        const session = await startCapgoSpeechSession({
          language: language(),
          onPartial: (partial) => {
            onLockedInterim(partial.committed, partial.interim);
            // Animate bars from partials when audioLevel is sparse.
            if (partial.text.trim()) {
              lastSpeechAtRef.current = Date.now();
              meterRef.current.push(0.45 + Math.random() * 0.35);
            }
          },
          onLevel: (n) => {
            meterRef.current.push(n);
            if (n >= VOICE_LEVEL_FLOOR) {
              lastSpeechAtRef.current = Date.now();
            }
          },
          onError: (message) => {
            if (/permission|denied|microphone|speech/i.test(message)) {
              setHint(micErrorMessage(new Error(message)));
            }
          },
        });
        capgoRef.current = session;
        return true;
      } catch (e) {
        meterRef.current.disarm();
        setHint(micErrorMessage(e));
        return false;
      }
    },
    [micErrorMessage],
  );

  /* Was: VoiceNote native live (consciously-dictation-use-plugin — superseded by Capgo).
  const startNativeLiveVoiceNote = useCallback(
    async (onLockedInterim: (locked: string, interim: string) => void) => {
      if (!isNativeApp() || !Capacitor.isNativePlatform()) return false;
      try {
        meterRef.current.arm();
        const session = await startVoiceNoteSession({
          language: language(),
          onPartial: (partial) => {
            const committed = (partial.committed || "").trim();
            const interim = (partial.interim || "").trim();
            if (committed || interim) {
              onLockedInterim(committed, interim);
              return;
            }
            onLockedInterim("", (partial.text || "").trim());
          },
          onLevel: (n) => {
            meterRef.current.push(n);
            if (n >= VOICE_LEVEL_FLOOR) {
              lastSpeechAtRef.current = Date.now();
            }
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
  */

  /* Was: MediaRecorder → Whisper after stop (consciously-dictation-use-plugin — commented out).
  const startFallbackRecorder = useCallback(async () => { ... }, []);
  */

  const pushLevelAndNoteVoice = useCallback((n: number) => {
    meterRef.current.push(n);
    if (n >= VOICE_LEVEL_FLOOR) {
      lastSpeechAtRef.current = Date.now();
    }
  }, []);

  const start = useCallback(
    async (nextBase: string) => {
      if (recording || busy || activeRef.current) return;
      setHint(null);
      baseRef.current = nextBase;
      transcriptRef.current = emptyDictationTranscript();
      setBaseText(nextBase);
      setLockedSpoken("");
      setInterimSpoken("");
      setLiveText(nextBase);
      setSeconds(0);
      lastSpeechAtRef.current = Date.now();
      secondsTimerRef.current = window.setInterval(
        () => setSeconds((s) => s + 1),
        1000,
      );
      silenceTimerRef.current = window.setInterval(() => {
        if (!activeRef.current) return;
        if (Date.now() - lastSpeechAtRef.current < SILENCE_MS) return;
        clearTimers();
        void (async () => {
          const text = (await stopRef.current?.()) ?? baseRef.current;
          if (!text.trim() || text.trim() === baseRef.current.trim()) {
            setHint(SILENCE_HINT);
          }
        })();
      }, 500);

      const onLockedInterim = (locked: string, interim: string) => {
        transcriptRef.current = {
          locked: (locked || "").trim(),
          tail: (interim || "").trim(),
        };
        publishLive();
      };

      try {
        if (isNativeApp() && Capacitor.isNativePlatform()) {
          const ok = await startNativeLive(onLockedInterim);
          if (ok) {
            modeRef.current = "live";
            activeRef.current = true;
            setRecording(true);
            return;
          }
          activeRef.current = false;
          clearTimers();
          setRecording(false);
          return;
        }

        const ok = startBrowserLive(onLockedInterim);
        if (ok) {
          modeRef.current = "live";
          activeRef.current = true;
          setRecording(true);
          meterRef.current.arm();
          try {
            const stream = await navigator.mediaDevices.getUserMedia({
              audio: true,
            });
            streamRef.current = stream;
            stopWebLevelTap();
            webLevelDetachRef.current = attachMediaStreamLevelTap(
              stream,
              pushLevelAndNoteVoice,
            );
          } catch {
            /* pulse from partials / armed meter */
          }
          return;
        }

        activeRef.current = false;
        clearTimers();
        setHint("Dictation isn’t available in this browser.");
        setRecording(false);
        /* Was: await startFallbackRecorder(); … Whisper path. */
      } catch (e) {
        activeRef.current = false;
        clearTimers();
        meterRef.current.disarm();
        setHint(micErrorMessage(e));
        setRecording(false);
      }
    },
    [
      busy,
      recording,
      publishLive,
      startBrowserLive,
      startNativeLive,
      pushLevelAndNoteVoice,
      stopWebLevelTap,
      clearTimers,
      micErrorMessage,
    ],
  );

  const cancel = useCallback(async () => {
    const base = baseRef.current;
    await teardownRecording();
    transcriptRef.current = emptyDictationTranscript();
    setLiveText(base);
    setLockedSpoken("");
    setInterimSpoken("");
    setHint(null);
    setBusy(false);
    return base;
  }, [teardownRecording]);

  const finalizeLive = useCallback(() => {
    transcriptRef.current = commitDictationTail(transcriptRef.current);
    const spoken = displayDictationTranscript(transcriptRef.current);
    const finalText = joinParts(baseRef.current, polishTranscript(spoken));
    transcriptRef.current = emptyDictationTranscript();
    return finalText;
  }, []);

  const stop = useCallback(async () => {
    if (!recording && !busy) return liveText;
    setBusy(true);
    setHint("Finishing…");
    try {
      await stopCapgo();
      const text = finalizeLive();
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

      setLiveText(text);
      setLockedSpoken("");
      setInterimSpoken("");
      if (!text.trim() || text.trim() === baseRef.current.trim()) {
        setHint(SILENCE_HINT);
      } else {
        setHint(null);
      }
      return text;

      /* Was: VoiceNote final + Whisper-on-empty (consciously-dictation-use-plugin).
      const hadVoiceNote = Boolean(voiceNoteRef.current);
      const stopped = hadVoiceNote ? await stopVoiceNote(true) : null;
      ...
      await transcribeJournalAudio(...);
      */
    } catch (e) {
      setHint(micErrorMessage(e));
      return baseRef.current;
    } finally {
      setBusy(false);
    }
  }, [
    recording,
    busy,
    liveText,
    finalizeLive,
    stopCapgo,
    stopBrowserSpeech,
    stopWebLevelTap,
    clearTimers,
    micErrorMessage,
  ]);

  stopRef.current = stop;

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
    baseText,
    lockedSpoken,
    interimSpoken,
    hint,
    start,
    cancel,
    stop,
    stopAndSend,
  };
}
