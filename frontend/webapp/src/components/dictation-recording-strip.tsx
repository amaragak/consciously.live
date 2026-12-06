/**
 * Shared Heal / chat dictation strip (consciously-heal-form-dictation):
 * red dot · gold level bars · m:ss · dark Stop.
 */

import type { DictationLevelMode } from "@/lib/dictation-level";

function formatClock(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function DictationRecordingStrip({
  bars,
  recording,
  busy,
  seconds,
  levelMode = "live",
  onStop,
  className = "",
}: {
  bars: number[];
  recording: boolean;
  busy?: boolean;
  seconds: number;
  levelMode?: DictationLevelMode;
  onStop: () => void;
  className?: string;
}) {
  const samples =
    bars.length > 0 ? bars : Array.from({ length: 28 }, () => 0.12);
  const finishing = Boolean(busy);

  return (
    <div
      className={`flex min-w-0 items-center gap-2 px-0.5 pt-2 ${className}`}
      data-dictation-waveform={levelMode}
      data-recording={recording ? "1" : "0"}
    >
      {finishing ? (
        <>
          <span
            className="size-3.5 shrink-0 animate-spin rounded-full border-2 border-border border-t-[#C8A46A]"
            aria-hidden
          />
          <span className="min-w-0 flex-1 text-[13px] text-muted">
            Finishing…
          </span>
        </>
      ) : (
        <>
          <span
            className="size-2 shrink-0 rounded-full bg-danger"
            aria-hidden
          />
          <div
            className="flex h-7 min-w-0 flex-1 items-center justify-center gap-[2px] overflow-hidden"
            aria-hidden
          >
            {samples.map((v, i) => {
              const h = 3 + Math.round(Math.max(0.08, Math.min(1, v)) * 18);
              const newest = i >= samples.length - 4;
              return (
                <span
                  key={i}
                  className="w-0.5 shrink-0 rounded-full bg-[#C8A46A] sm:w-[3px]"
                  style={{
                    height: h,
                    opacity: newest ? 0.45 : 1,
                  }}
                />
              );
            })}
          </div>
          <span className="w-9 shrink-0 text-right text-[12px] tabular-nums text-muted">
            {formatClock(seconds)}
          </span>
          <button
            type="button"
            aria-label="Stop"
            onClick={onStop}
            className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-full bg-[#1E232E] text-[#F3EDE2]"
          >
            <span
              className="block size-2.5 rounded-[3px] bg-[#F3EDE2]"
              aria-hidden
            />
          </button>
        </>
      )}
    </div>
  );
}
