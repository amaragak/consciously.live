/**
 * Photos of you sub-page body (consciously-vision-board-start-flow).
 * Uploading slot spinner: consciously-vision-board-loading.
 */

import { Loader2, Plus, X } from "lucide-react";
import { MAX_VISION_SELF_REFERENCES } from "@/lib/ideate-vision-board";

const SLOT_LABELS = ["Needed", "Optional", "Optional"] as const;

export function VisionBoardPhotosOfYou({
  previewUrls,
  busy,
  uploadingSlot,
  onPick,
  onClear,
  onContinue,
  canContinue,
}: {
  previewUrls: (string | null)[];
  busy: boolean;
  uploadingSlot: number | null;
  onPick: (slotIndex: number) => void;
  onClear: (slotIndex: number) => void;
  onContinue: () => void;
  canContinue: boolean;
}) {
  const slots = Array.from(
    { length: MAX_VISION_SELF_REFERENCES },
    (_, i) => previewUrls[i] ?? null,
  );

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-28 pt-4 sm:px-6">
      <div className="rounded-[20px] border border-border bg-card p-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)] sm:p-7">
        <p className="text-[15px] leading-relaxed text-foreground">
          We use these to put you in your pictures. A clear photo of your face
          works best.
        </p>
        <div className="mt-5 grid grid-cols-3 gap-2.5 sm:gap-3">
          {slots.map((url, index) => {
            const uploading = uploadingSlot === index;
            return (
              <div key={index} className="min-w-0">
                {uploading ? (
                  <div className="flex aspect-[3/4] w-full flex-col items-center justify-center gap-2 rounded-xl bg-accent-soft">
                    <Loader2
                      className="size-5 animate-spin text-gold"
                      strokeWidth={1.8}
                    />
                    <span className="text-[12px] font-semibold text-muted">
                      Uploading
                    </span>
                  </div>
                ) : url ? (
                  <div className="relative aspect-[3/4] overflow-hidden rounded-xl bg-accent-soft">
                    <img
                      src={url}
                      alt=""
                      className="size-full object-cover"
                    />
                    <button
                      type="button"
                      aria-label={`Remove photo ${index + 1}`}
                      disabled={busy}
                      onClick={() => onClear(index)}
                      className="absolute right-1.5 top-1.5 inline-flex size-7 cursor-pointer items-center justify-center rounded-full bg-black/55 text-white disabled:opacity-40"
                    >
                      <X className="size-3.5" strokeWidth={2} />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onPick(index)}
                    className="flex aspect-[3/4] w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-accent-soft/60 text-muted disabled:opacity-40"
                  >
                    <Plus className="size-6" strokeWidth={1.6} />
                  </button>
                )}
                <p className="mt-2 text-center text-[12px] font-semibold text-muted">
                  {SLOT_LABELS[index]}
                </p>
              </div>
            );
          })}
        </div>
        <p className="mt-4 text-[13px] leading-snug text-muted">
          Two or three photos from different angles, in daylight, give the best
          likeness. Only used to make your vision board images. Remove them any
          time.
        </p>
      </div>
      <button
        type="button"
        disabled={!canContinue || busy}
        onClick={onContinue}
        className="accent-fill-gradient mt-5 flex h-12 w-full cursor-pointer items-center justify-center rounded-full text-sm font-semibold text-on-accent disabled:opacity-40"
      >
        Continue
      </button>
    </div>
  );
}
