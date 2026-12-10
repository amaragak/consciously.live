/**
 * Photos of you sub-page body (consciously-vision-board-start-flow).
 * Uploading slot spinner: consciously-vision-board-loading.
 * Square slots + How you look + Continue at end: consciously-vision-board-how-you-look.
 */

import { useEffect, useState } from "react";
import { Loader2, Plus, X } from "lucide-react";
import {
  MAX_HOW_YOU_LOOK_CHARS,
  MAX_VISION_SELF_REFERENCES,
} from "@/lib/ideate-vision-board";

const SLOT_LABELS = ["Needed", "Optional", "Optional"] as const;

export function VisionBoardPhotosOfYou({
  previewUrls,
  busy,
  uploadingSlot,
  howYouLook,
  onHowYouLook,
  onPick,
  onClear,
  onContinue,
  canContinue,
}: {
  previewUrls: (string | null)[];
  busy: boolean;
  uploadingSlot: number | null;
  howYouLook: string;
  onHowYouLook: (value: string) => void;
  onPick: (slotIndex: number) => void;
  onClear: (slotIndex: number) => void;
  onContinue: () => void;
  canContinue: boolean;
}) {
  const slots = Array.from(
    { length: MAX_VISION_SELF_REFERENCES },
    (_, i) => previewUrls[i] ?? null,
  );
  const [draft, setDraft] = useState(howYouLook);

  useEffect(() => {
    setDraft(howYouLook);
  }, [howYouLook]);

  useEffect(() => {
    const next = draft.slice(0, MAX_HOW_YOU_LOOK_CHARS);
    if (next === howYouLook) return;
    const t = window.setTimeout(() => onHowYouLook(next), 400);
    return () => window.clearTimeout(t);
  }, [draft, howYouLook, onHowYouLook]);

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 px-3.5 pb-28 pt-4 sm:px-6">
      <div className="rounded-[20px] border border-border bg-card p-[18px] shadow-[0_2px_10px_rgb(15_27_45_/_0.04)] sm:p-7">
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
                  <div className="flex aspect-square w-full flex-col items-center justify-center gap-2 rounded-xl bg-accent-soft">
                    <Loader2
                      className="size-5 animate-spin text-gold"
                      strokeWidth={1.8}
                    />
                    <span className="text-[12px] font-semibold text-muted">
                      Uploading
                    </span>
                  </div>
                ) : url ? (
                  <div className="relative aspect-square overflow-hidden rounded-xl bg-accent-soft">
                    <img
                      src={url}
                      alt=""
                      className="size-full object-cover object-center"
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
                    className="flex aspect-square w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-accent-soft/60 text-muted disabled:opacity-40"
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
        {/* Was: Continue inside the Photos of you card
            (consciously-vision-board-how-you-look → after How you look).
        <button
          type="button"
          disabled={!canContinue || busy}
          onClick={onContinue}
          className="accent-fill-gradient mt-5 flex h-12 w-full …"
        >
          Continue
        </button>
        */}
      </div>

      <div className="flex flex-col gap-2.5 rounded-[20px] border border-border bg-card p-[18px] shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
        <p className="text-[11px] font-semibold uppercase tracking-[1.4px] text-accent-link">
          How you look · Optional
        </p>
        <p className="text-[14px] leading-[1.5] text-foreground">
          Anything your photos don’t show that every picture should get right?
        </p>
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value.slice(0, MAX_HOW_YOU_LOOK_CHARS))}
          placeholder="e.g. Slim build. Tattoo sleeve on my left arm. I wear round glasses."
          rows={3}
          maxLength={MAX_HOW_YOU_LOOK_CHARS}
          className="min-h-[84px] w-full resize-y rounded-[14px] border border-border bg-card px-3.5 py-3 text-base leading-snug text-foreground placeholder:text-muted outline-none focus:border-accent-link/40"
        />
        <p className="text-[12px] leading-[1.45] text-muted">
          Added to every picture you’re in. Only used to make your vision board
          images.
        </p>
      </div>

      <button
        type="button"
        disabled={!canContinue || busy}
        onClick={onContinue}
        className="accent-fill-gradient mt-3.5 flex h-[46px] w-full cursor-pointer items-center justify-center rounded-full text-sm font-semibold text-on-accent disabled:opacity-40"
      >
        Continue
      </button>
    </div>
  );
}
