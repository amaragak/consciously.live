/**
 * Empty vision board start card (consciously-vision-board-start-flow).
 */

import { Camera, ImageIcon } from "lucide-react";
import { SelectChevron } from "@/components/select-chevron";

/** Same navy→lighter navy as Manifest "Create your vision board" tile. */
const VISION_TILE_NAVY_GRADIENT =
  "linear-gradient(135deg, var(--overview-hero-navy, #1E232E) 0%, #2A3140 100%)";

export function VisionBoardStartCard({
  onAddPhoto,
  onUpload,
}: {
  onAddPhoto: () => void;
  onUpload: () => void;
}) {
  return (
    <div className="rounded-[20px] border border-border bg-card shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
      <div className="px-5 pb-4 pt-5 sm:px-7">
        <h2 className="font-display text-[26px] font-medium leading-tight text-foreground sm:text-[28px]">
          Start your vision board
        </h2>
        <p className="mt-2 text-[15px] leading-snug text-muted">
          A picture for each life area. Pick how you want to make them.
        </p>
      </div>
      <button
        type="button"
        onClick={onAddPhoto}
        className="flex w-full cursor-pointer items-center gap-3 border-t border-border px-5 py-3.5 text-left sm:px-7"
      >
        <span
          className="grid size-11 shrink-0 place-items-center rounded-[10px] text-gold"
          style={{ background: VISION_TILE_NAVY_GRADIENT }}
          aria-hidden
        >
          <Camera className="size-5" strokeWidth={1.7} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold text-foreground">
            Add a photo of you
          </span>
          <span className="mt-0.5 block text-[13px] leading-snug text-muted">
            So we can create pictures with you in them.
          </span>
        </span>
        <SelectChevron direction="right" />
      </button>
      <button
        type="button"
        onClick={onUpload}
        className="flex w-full cursor-pointer items-center gap-3 border-t border-border px-5 py-3.5 text-left sm:px-7"
      >
        <span
          className="grid size-11 shrink-0 place-items-center rounded-[10px] bg-accent-soft text-gold"
          aria-hidden
        >
          <ImageIcon className="size-5" strokeWidth={1.7} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold text-foreground">
            Use your own images
          </span>
          <span className="mt-0.5 block text-[13px] leading-snug text-muted">
            Upload pictures you already have. No AI.
          </span>
        </span>
        <SelectChevron direction="right" />
      </button>
    </div>
  );
}
