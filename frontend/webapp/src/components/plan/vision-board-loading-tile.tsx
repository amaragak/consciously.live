/**
 * Square loading / failed tile for vision board create/upload
 * (consciously-vision-board-loading / consciously-vision-board-gpt-image).
 */

import { Loader2, RotateCcw } from "lucide-react";

export type VisionBoardPendingPhase = "creating" | "uploading" | "failed";

export type VisionBoardPendingRetry = {
  prompt: string;
  skipLikeness: boolean;
  fromMoment: boolean;
};

export function VisionBoardLoadingTile({
  phase,
  className = "",
  onRetry,
}: {
  phase: VisionBoardPendingPhase;
  className?: string;
  onRetry?: () => void;
}) {
  if (phase === "failed") {
    return (
      <button
        type="button"
        onClick={() => onRetry?.()}
        className={`flex aspect-square w-full cursor-pointer flex-col items-center justify-center gap-1.5 rounded-[10px] bg-accent-soft text-center ${className}`}
        aria-label="Couldn't create — tap to try again"
      >
        <RotateCcw className="size-5 text-muted" strokeWidth={1.8} />
        <span className="text-[14px] font-semibold text-foreground">
          Couldn&apos;t create
        </span>
        <span className="text-[12.5px] text-muted">Tap to try again</span>
      </button>
    );
  }

  return (
    <div
      className={`flex aspect-square w-full flex-col items-center justify-center gap-2 rounded-[10px] bg-accent-soft ${className}`}
      aria-busy="true"
      aria-label={phase === "uploading" ? "Uploading" : "Creating"}
    >
      <Loader2 className="size-5 animate-spin text-gold" strokeWidth={1.8} />
      <span className="text-[12px] font-semibold text-muted">
        {phase === "uploading" ? "Uploading" : "Creating…"}
      </span>
    </div>
  );
}

export type VisionBoardPendingTile = {
  id: string;
  lifeAreaId: string | null;
  phase: VisionBoardPendingPhase;
  /** Epoch ms when creating started — fail after 3 minutes. */
  startedAt?: number;
  retry?: VisionBoardPendingRetry;
};
