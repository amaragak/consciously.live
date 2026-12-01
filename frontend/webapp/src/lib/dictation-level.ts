/**
 * Shared dictation mic-level source for Story, Journal, and other mic UIs.
 *
 * One audio path must feed both recognition and levels. Never open a second
 * getUserMedia stream while native recognition owns the mic — that freezes
 * the waveform (Capgo / SFSpeech without a shared tap).
 */

export type DictationLevelMode = "live" | "pulse";

export type DictationLevelSnapshot = {
  /** Smoothed 0–1 scalar (legacy consumers). */
  level: number;
  /** Left→right scrolling bar heights 0–1. */
  bars: number[];
  mode: DictationLevelMode;
};

export type DictationLevelMeter = {
  arm: () => void;
  disarm: () => void;
  /** Push a raw 0–1 sample from the same mic source as recognition. */
  push: (raw: number) => void;
  getSnapshot: () => DictationLevelSnapshot;
  subscribe: (fn: (s: DictationLevelSnapshot) => void) => () => void;
};

const SMOOTH = 0.72;
const BAR_FLOOR = 0.12;

export function createDictationLevelMeter(options?: {
  barCount?: number;
  /** Switch to listening pulse if no samples arrive (default 500ms). */
  pulseAfterMs?: number;
  now?: () => number;
  warn?: (message: string) => void;
}): DictationLevelMeter {
  const barCount = Math.max(4, options?.barCount ?? 28);
  const pulseAfterMs = options?.pulseAfterMs ?? 500;
  const now = options?.now ?? (() => Date.now());
  const warn =
    options?.warn ??
    ((message: string) => {
      try {
        console.warn(message);
      } catch {
        /* */
      }
    });

  let armed = false;
  let smooth = 0;
  let bars = Array.from({ length: barCount }, () => BAR_FLOOR);
  let mode: DictationLevelMode = "live";
  let lastPushAt = 0;
  let pulseWarned = false;
  let pulseTimer: ReturnType<typeof setTimeout> | null = null;
  let pulseRaf: number | null = null;
  let pulsePhase = 0;
  const listeners = new Set<(s: DictationLevelSnapshot) => void>();

  function snapshot(): DictationLevelSnapshot {
    return { level: smooth, bars: bars.slice(), mode };
  }

  function emit() {
    const s = snapshot();
    for (const listener of listeners) listener(s);
  }

  function clearPulseTimer() {
    if (pulseTimer != null) {
      clearTimeout(pulseTimer);
      pulseTimer = null;
    }
  }

  function stopPulseAnim() {
    if (pulseRaf != null && typeof cancelAnimationFrame !== "undefined") {
      cancelAnimationFrame(pulseRaf);
      pulseRaf = null;
    }
  }

  function appendBar(value: number) {
    const v = Math.max(BAR_FLOOR, Math.min(1, value));
    bars = [...bars.slice(1), v];
  }

  function startPulseAnim() {
    stopPulseAnim();
    const tick = () => {
      if (!armed || mode !== "pulse") return;
      pulsePhase += 0.18;
      const wave = 0.5 + Math.sin(pulsePhase) * 0.5;
      const v = 0.2 + wave * 0.28;
      appendBar(v);
      smooth = smooth * 0.85 + v * 0.15;
      emit();
      if (typeof requestAnimationFrame !== "undefined") {
        pulseRaf = requestAnimationFrame(tick);
      }
    };
    if (typeof requestAnimationFrame !== "undefined") {
      pulseRaf = requestAnimationFrame(tick);
    } else {
      // Node / tests: one pulse sample so mode + bars still change.
      tick();
    }
  }

  function schedulePulseWatch() {
    clearPulseTimer();
    if (!armed) return;
    pulseTimer = setTimeout(() => {
      if (!armed) return;
      if (lastPushAt > 0 && now() - lastPushAt < pulseAfterMs) return;
      if (lastPushAt === 0 || now() - lastPushAt >= pulseAfterMs) {
        if (!pulseWarned) {
          pulseWarned = true;
          warn(
            "[dictation-level] No mic level events within 500ms of recording start — using listening pulse. Waveform depends on level events from the same audio source as recognition.",
          );
        }
        mode = "pulse";
        startPulseAnim();
      }
    }, pulseAfterMs);
  }

  return {
    arm() {
      armed = true;
      pulseWarned = false;
      lastPushAt = 0;
      smooth = 0;
      mode = "live";
      bars = Array.from({ length: barCount }, () => BAR_FLOOR);
      stopPulseAnim();
      emit();
      schedulePulseWatch();
    },
    disarm() {
      armed = false;
      clearPulseTimer();
      stopPulseAnim();
      smooth = 0;
      mode = "live";
      bars = Array.from({ length: barCount }, () => BAR_FLOOR);
      emit();
    },
    push(raw: number) {
      if (!armed) return;
      const n = Math.max(0, Math.min(1, Number.isFinite(raw) ? raw : 0));
      lastPushAt = now();
      if (mode === "pulse") {
        mode = "live";
        stopPulseAnim();
      }
      smooth = smooth * SMOOTH + n * (1 - SMOOTH);
      appendBar(BAR_FLOOR + smooth * (1 - BAR_FLOOR));
      emit();
      schedulePulseWatch();
    },
    getSnapshot: snapshot,
    subscribe(fn) {
      listeners.add(fn);
      fn(snapshot());
      return () => {
        listeners.delete(fn);
      };
    },
  };
}

/** Web Audio analyser → push(). Caller owns stream lifecycle. */
export function attachMediaStreamLevelTap(
  stream: MediaStream,
  push: (level: number) => void,
): () => void {
  let raf: number | null = null;
  let ctx: AudioContext | null = null;
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctx) return () => undefined;
    ctx = new Ctx();
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.85;
    source.connect(analyser);
    const data = new Uint8Array(analyser.frequencyBinCount);
    const tick = () => {
      analyser.getByteTimeDomainData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i++) {
        const v = (data[i]! - 128) / 128;
        sum += v * v;
      }
      const rms = Math.sqrt(sum / data.length);
      push(Math.min(1, rms * 3.2));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  } catch {
    return () => undefined;
  }
  return () => {
    if (raf != null) cancelAnimationFrame(raf);
    try {
      void ctx?.close();
    } catch {
      /* */
    }
  };
}
