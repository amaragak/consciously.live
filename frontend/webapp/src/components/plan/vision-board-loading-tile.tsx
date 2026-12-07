/**
 * Square loading tile for vision board create/upload
 * (consciously-vision-board-loading).
 */

import { Loader2 } from "lucide-react";

export type VisionBoardPendingPhase = "creating" | "uploading";

export function VisionBoardLoadingTile({
  phase,
  className = "",
}: {
  phase: VisionBoardPendingPhase;
  className?: string;
}) {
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
};
