/**
 * Picture detail sub-page (consciously-vision-board-start-flow §6).
 */

import type { ReactNode } from "react";
import type { VisionBoardItem, VisionCrop } from "@/lib/ideate-vision-board";
import {
  VisionBoardLifeAreaChips,
  type VisionBoardLifeAreaOption,
} from "@/components/plan/vision-board-life-area-chips";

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

export function VisionBoardPicture({
  item,
  url,
  lifeAreas,
  onSelectArea,
  children,
}: {
  item: VisionBoardItem;
  url: string | null;
  lifeAreas: VisionBoardLifeAreaOption[];
  onSelectArea: (id: string | null) => void;
  children?: ReactNode;
}) {
  const selectedId = item.lifeAreaIds?.[0] ?? null;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-28 pt-4 sm:px-6">
      <div className="flex flex-col gap-3.5">
        <section className="overflow-hidden rounded-[20px] border border-border bg-card shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
          <div className="relative aspect-[4/5] w-full bg-accent-soft sm:aspect-[3/4]">
            {url ? (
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
          {item.caption ? (
            <p className="border-t border-border px-5 py-3 text-[15px] font-semibold text-foreground sm:px-6">
              {item.caption}
            </p>
          ) : null}
        </section>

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
