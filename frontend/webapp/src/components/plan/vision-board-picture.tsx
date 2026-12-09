/**
 * Picture detail sub-page (consciously-vision-board-start-flow §6).
 * Upload → illustration: consciously-vision-board-illustrate-uploads.
 */

import type { ReactNode } from "react";
import { Loader2, Sparkles } from "lucide-react";
import type {
  VisionBoardItem,
  VisionCrop,
  VisionImageStyle,
} from "@/lib/ideate-vision-board";
import { visionImageStyleOf } from "@/lib/ideate-vision-board";
import type { VisionPictureAllowance } from "@/lib/medimade-api";
import {
  VisionBoardLifeAreaChips,
  type VisionBoardLifeAreaOption,
} from "@/components/plan/vision-board-life-area-chips";
import { visionItemIsCreated } from "@/components/plan/vision-board-style-switcher";

function cropStyle(crop: VisionCrop | null | undefined): React.CSSProperties {
  if (!crop || crop.w <= 0 || crop.h <= 0) {
    return { width: "100%", height: "100%", objectFit: "cover" };
  }
  return {
    maxWidth: "none",
    width: `${100 / crop.w}%`,
    height: `${100 / crop.h}%`,
    marginLeft: `${(-crop.x / crop.w) * 100}%`,
    marginTop: `${(-crop.y / crop.h) * 100}%`,
  };
}

function isUploadItem(item: VisionBoardItem): boolean {
  return !visionItemIsCreated(item);
}

export function VisionBoardPicture({
  item,
  url,
  lifeAreas,
  imageStyle,
  onStyle,
  onSelectArea,
  illustrating,
  allowance,
  onIllustrate,
  onUseOriginal,
  children,
}: {
  item: VisionBoardItem;
  url: string | null;
  lifeAreas: VisionBoardLifeAreaOption[];
  imageStyle: VisionImageStyle;
  onStyle: (next: VisionImageStyle) => void;
  onSelectArea: (id: string | null) => void;
  illustrating?: boolean;
  allowance?: VisionPictureAllowance | null;
  onIllustrate?: () => void;
  onUseOriginal?: () => void;
  children?: ReactNode;
}) {
  void imageStyle;
  void onStyle;
  const selectedId = item.lifeAreaIds?.[0] ?? null;
  const upload = isUploadItem(item);
  const activeStyle = visionImageStyleOf(item.imageStyle);
  const hasIllustrated = Boolean(
    item.styles?.illustrated?.imageUrl || item.styles?.illustrated?.mediaId,
  );
  const hasOriginal = Boolean(
    item.styles?.realistic?.imageUrl ||
      item.styles?.realistic?.mediaId ||
      item.imageUrl ||
      item.mediaId,
  );
  const showingIllustrated = activeStyle === "illustrated" && hasIllustrated;
  const showIllustrateCta =
    upload && !illustrating && (!hasIllustrated || !showingIllustrated);
  const showUseOriginal =
    upload && !illustrating && showingIllustrated && hasOriginal;
  const canAfford = allowance == null || allowance.canCreate || hasIllustrated;
  const usesLine =
    hasIllustrated && !showingIllustrated
      ? null
      : allowance == null
        ? "Uses 1 picture"
        : allowance.canCreate
          ? `Uses 1 picture · ${allowance.remaining} left`
          : allowance.label;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-28 pt-4 sm:px-6">
      <div className="flex flex-col gap-3.5">
        <section className="overflow-hidden rounded-[20px] border border-border bg-card shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
          <div className="relative aspect-[4/5] w-full bg-accent-soft sm:aspect-[3/4]">
            {illustrating ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-accent-soft">
                <Loader2
                  className="size-8 animate-spin text-muted"
                  strokeWidth={1.6}
                />
                <p className="text-[15px] font-medium text-muted">Creating…</p>
              </div>
            ) : url ? (
              <div className="absolute inset-0 overflow-hidden">
                <img
                  src={url}
                  alt=""
                  className="absolute left-0 top-0"
                  style={cropStyle(item.crop)}
                />
              </div>
            ) : (
              <span className="absolute inset-0 bg-accent-soft" />
            )}
          </div>
          {/* TEMP: illustration-first — style switcher parked.
          {showStyle ? (
            <div className="border-t border-border px-5 py-3 sm:px-6">
              <VisionBoardStyleSwitcher … />
            </div>
          ) : null}
          */}
          {item.caption ? (
            <p className="border-t border-border px-5 py-3 text-[15px] font-semibold text-foreground sm:px-6">
              {item.caption}
            </p>
          ) : null}
          {showUseOriginal && onUseOriginal ? (
            <div className="border-t border-border px-5 py-2.5 sm:px-6">
              <button
                type="button"
                onClick={onUseOriginal}
                className="text-[14px] font-semibold text-[color:var(--accent,#c4a574)]"
              >
                Use original instead
              </button>
            </div>
          ) : null}
        </section>

        {showIllustrateCta && onIllustrate ? (
          <div>
            <button
              type="button"
              disabled={!canAfford}
              onClick={onIllustrate}
              className="accent-fill-gradient flex h-12 w-full cursor-pointer items-center justify-center gap-1.5 rounded-full text-sm font-semibold text-on-accent disabled:opacity-40"
            >
              <Sparkles className="size-4" strokeWidth={1.8} />
              Turn into an illustration
            </button>
            {usesLine ? (
              <p className="mt-2 text-[13px] text-muted">{usesLine}</p>
            ) : null}
          </div>
        ) : null}

        {lifeAreas.length > 0 ? (
          <section className="rounded-[20px] border border-border bg-card px-5 py-4 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)] sm:px-6">
            <p className="text-[11px] font-bold uppercase tracking-[1.6px] text-muted">
              Life area · optional
            </p>
            <div className="mt-3">
              <VisionBoardLifeAreaChips
                areas={lifeAreas}
                selectedId={selectedId}
                onSelect={onSelectArea}
              />
            </div>
            <p className="mt-3 text-[13px] leading-snug text-muted">
              Tap a life area to move this picture there. Tap it again to take it
              out.
            </p>
          </section>
        ) : null}

        {children}
      </div>
    </div>
  );
}
