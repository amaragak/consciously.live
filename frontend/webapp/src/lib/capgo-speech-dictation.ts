/**
 * Live dictation via @capgo/capacitor-speech-recognition (Apple Speech on iOS).
 * Owns the mic while active — do not open MediaRecorder / VoiceNote alongside.
 *
 * consciously-dictation-use-plugin: replaces custom VoiceNote SFSpeech for
 * streaming partials across Heal / Chat / Journal.
 */

import { SpeechRecognition } from "@capgo/capacitor-speech-recognition";
import { Capacitor } from "@capacitor/core";
import { isNativeApp } from "@/lib/native/native-bridge";

export type CapgoSpeechPartial = {
  /** Confirmed text from earlier segments (may be empty). */
  committed: string;
  /** Current segment hypothesis (replaced each update). */
  interim: string;
  /** Convenience join of committed + interim. */
  text: string;
};

export type CapgoSpeechSession = {
  stop: () => Promise<void>;
  cancel: () => Promise<void>;
};

export type CapgoSpeechStartOpts = {
  language?: string;
  onPartial?: (partial: CapgoSpeechPartial) => void;
  onLevel?: (level: number) => void;
  onError?: (message: string) => void;
};

function languageFallback(lang?: string): string {
  return lang || (typeof navigator !== "undefined" && navigator.language) || "en-US";
}

function parsePartial(e: {
  matches?: string[];
  accumulated?: string;
  accumulatedText?: string;
}): CapgoSpeechPartial {
  const interim = (e.matches?.[0] || "").trim();
  const committed = (e.accumulatedText || e.accumulated || "").trim();
  if (committed && interim) {
    const tail = interim.startsWith(committed)
      ? interim.slice(committed.length).trim()
      : interim;
    return {
      committed,
      interim: tail,
      text: [committed, tail].filter(Boolean).join(" "),
    };
  }
  if (committed) {
    return { committed, interim: "", text: committed };
  }
  return { committed: "", interim, text: interim };
}

export function canUseCapgoSpeech(): boolean {
  return isNativeApp() && Capacitor.isNativePlatform();
}

/**
 * Start Capgo speech with partials + audioLevel. Caller must stop/cancel.
 * Uses continuousPTT so sessions past ~1 minute keep going.
 */
export async function startCapgoSpeechSession(
  opts: CapgoSpeechStartOpts = {},
): Promise<CapgoSpeechSession> {
  if (!canUseCapgoSpeech()) {
    throw new Error("Speech recognition needs the native app.");
  }

  const lang = languageFallback(opts.language);
  const { available } = await SpeechRecognition.available();
  if (!available) {
    throw new Error("Dictation isn’t available on this device.");
  }

  let perm = await SpeechRecognition.checkPermissions();
  if (perm.speechRecognition !== "granted") {
    perm = await SpeechRecognition.requestPermissions();
  }
  if (perm.speechRecognition !== "granted") {
    throw new Error(
      "Couldn't use the microphone. Allow microphone access for Consciously in Settings, then try again.",
    );
  }

  const handles: Array<{ remove: () => Promise<void> }> = [];
  let stopping = false;

  if (opts.onPartial) {
    handles.push(
      await SpeechRecognition.addListener("partialResults", (e) => {
        opts.onPartial?.(parsePartial(e));
      }),
    );
  }
  if (opts.onLevel) {
    handles.push(
      await SpeechRecognition.addListener("audioLevel", (e) => {
        const n = typeof e.level === "number" ? e.level : 0;
        opts.onLevel?.(Math.min(1, Math.max(0, n)));
      }),
    );
  }
  handles.push(
    await SpeechRecognition.addListener("error", (e) => {
      if (stopping) return;
      opts.onError?.(e.message || e.code || "Dictation error");
    }),
  );

  // continuousPTT + held PTT restarts across Apple's ~1 min segment limit.
  await SpeechRecognition.start({
    language: lang,
    partialResults: true,
    popup: false,
    addPunctuation: true,
    continuousPTT: true,
  });
  await SpeechRecognition.setPTTState({ held: true }).catch(() => undefined);

  const cleanup = async () => {
    for (const h of handles) {
      try {
        await h.remove();
      } catch {
        /* */
      }
    }
  };

  const end = async () => {
    stopping = true;
    try {
      await SpeechRecognition.setPTTState({ held: false }).catch(() => undefined);
      await SpeechRecognition.forceStop().catch(async () => {
        await SpeechRecognition.stop().catch(() => undefined);
      });
    } finally {
      await cleanup();
    }
  };

  return {
    stop: end,
    cancel: end,
  };
}
