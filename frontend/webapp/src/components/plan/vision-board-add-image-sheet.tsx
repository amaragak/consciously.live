/**
 * Add image bottom sheet (consciously-vision-board-add-image).
 */

import { guestBlocks } from "@/lib/shared-guest";
import { createPortal } from "react-dom";
import { IconSparkles } from "@tabler/icons-react";
import { Upload } from "lucide-react";
import { SelectChevron } from "@/components/select-chevron";

const VISION_TILE_NAVY_GRADIENT =
  "linear-gradient(135deg, var(--overview-hero-navy, #1E232E) 0%, #2A3140 100%)";

export function VisionBoardAddImageSheet({
  onClose,
  onCreate,
  onUpload,
}: {
  onClose: () => void;
  onCreate: () => void;
  onUpload: () => void;
}) {
  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[150] flex items-end justify-center bg-black/40"
      role="presentation"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="vision-add-image-title"
        className="w-full max-w-lg rounded-t-[20px] bg-card pb-[max(16px,env(safe-area-inset-bottom))] pt-2 shadow-[0_-8px_28px_rgb(15_27_45_/_0.12)] sm:mb-6 sm:rounded-[20px]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-border" aria-hidden />
        <h2
          id="vision-add-image-title"
          className="px-5 pb-3 pt-1 font-display text-2xl font-medium text-foreground sm:px-6"
        >
          Add image
        </h2>
        <button
          type="button"
          onClick={() => {
            onClose();
            // Was: if (guestBlocks("picture")) return;  (guests may open Create image;
            // the sheet opens at the final Create image tap — consciously-guest-create-flows)
            onCreate();
          }}
          className="flex w-full cursor-pointer items-center gap-3 border-t border-border px-5 py-3.5 text-left sm:px-6"
        >
          <span
            className="grid size-11 shrink-0 place-items-center rounded-[10px] text-gold"
            style={{ background: VISION_TILE_NAVY_GRADIENT }}
            aria-hidden
          >
            <IconSparkles className="size-6 fill-gold text-gold" stroke={1.5} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-semibold text-foreground">
              Create image
            </span>
            <span className="mt-0.5 block text-[13px] leading-snug text-muted">
              Make a new picture with you in it.
            </span>
          </span>
          <SelectChevron direction="right" />
        </button>
        <button
          type="button"
          onClick={() => {
            onClose();
            // Shared guest: uploads are writes.
            if (guestBlocks("generic")) return;
            onUpload();
          }}
          className="flex w-full cursor-pointer items-center gap-3 border-t border-border px-5 py-3.5 text-left sm:px-6"
        >
          <span
            className="grid size-11 shrink-0 place-items-center rounded-[10px] bg-accent-soft text-gold"
            aria-hidden
          >
            <Upload className="size-5" strokeWidth={1.7} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-semibold text-foreground">
              Upload
            </span>
            <span className="mt-0.5 block text-[13px] leading-snug text-muted">
              Add a picture you already have.
            </span>
          </span>
          <SelectChevron direction="right" />
        </button>
      </div>
    </div>,
    document.body,
  );
}
