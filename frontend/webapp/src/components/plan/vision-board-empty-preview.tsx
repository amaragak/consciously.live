/**
 * Empty vision board preview mosaic (consciously-manifest-order-focus-vb +
 * consciously-lifearea-colours-heal-guides-v2).
 * Same 1+2 layout; tiles use each area's colour gradient + deep icon/label.
 */

import { Image as ImageIcon, Sparkles } from "lucide-react";
import { Link } from "@/lib/spa-nav";
import {
  LIFE_AREA_COLOR_IDS,
  lifeAreaCardGradient,
  lifeAreaColorToken,
} from "@/lib/ideate-life-area-colors";

/* Was: fixed sand/blue/sage placeholders (before life-area colours).
const TILE_GRADIENTS = [ ... ];
*/

export type VisionBoardPreviewArea = {
  id: string;
  title: string;
  colorId?: string | null;
};

export function VisionBoardEmptyPreview({
  areas,
}: {
  areas: VisionBoardPreviewArea[];
}) {
  const tiles = [0, 1, 2].map((i) => {
    const area = areas[i] ?? null;
    const colorId =
      area?.colorId ||
      LIFE_AREA_COLOR_IDS[i % LIFE_AREA_COLOR_IDS.length]!;
    return { area, colorId };
  });

  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-card p-3 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)] sm:p-4">
      <div
        className="grid h-[150px] grid-cols-[1.35fr_1fr] grid-rows-2 gap-1.5 overflow-hidden rounded-[10px]"
        aria-hidden
      >
        {tiles.map(({ area, colorId }, i) => {
          const token = lifeAreaColorToken(colorId);
          const span = i === 0 ? "row-span-2" : "";
          return (
            <div
              key={area?.id ?? `plain-${i}`}
              className={`relative overflow-hidden rounded-[10px] ${span}`}
              style={{ background: lifeAreaCardGradient(colorId) }}
            >
              <ImageIcon
                className="absolute left-1/2 top-1/2 size-8 -translate-x-1/2 -translate-y-1/2"
                style={{ color: token.deep, opacity: 0.55 }}
                strokeWidth={1.5}
              />
              {area?.title ? (
                <span
                  className="absolute bottom-2 left-2 max-w-[90%] truncate text-[10px] font-semibold uppercase tracking-[1.2px]"
                  style={{ color: token.deep }}
                >
                  {area.title}
                </span>
              ) : null}
            </div>
          );
        })}
      </div>
      <p className="mt-3 text-[14px] leading-snug text-muted">
        See each life area as a picture, with you in it.
      </p>
      <Link
        href="/manifest/vision-board"
        className="accent-fill-gradient mt-3 inline-flex h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-full px-4 text-sm font-semibold text-on-accent sm:w-auto"
      >
        <Sparkles className="size-3.5" strokeWidth={1.8} aria-hidden />
        Create your vision board
      </Link>
    </div>
  );
}
