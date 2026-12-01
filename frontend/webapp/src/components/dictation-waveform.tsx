/**
 * Live dictation waveform — bars scroll left→right from shared level meter.
 */

import type { DictationLevelMode } from "@/lib/dictation-level";

export function DictationWaveform({
  bars,
  recording,
  mode = "live",
  className = "",
}: {
  bars: number[];
  recording: boolean;
  mode?: DictationLevelMode;
  className?: string;
}) {
  const samples =
    bars.length > 0 ? bars : Array.from({ length: 28 }, () => 0.12);
  return (
    <div
      className={`flex h-9 min-w-0 flex-1 items-center justify-center gap-[3px] overflow-hidden px-1 ${className}`}
      aria-hidden
      data-dictation-waveform={mode}
      data-recording={recording ? "1" : "0"}
    >
      {samples.map((v, i) => {
        const h = 4 + Math.round(Math.max(0.08, Math.min(1, v)) * 20);
        return (
          <span
            key={i}
            className="w-0.5 shrink-0 rounded-full bg-accent transition-[height] duration-75 sm:w-1"
            style={{ height: h }}
          />
        );
      })}
    </div>
  );
}
