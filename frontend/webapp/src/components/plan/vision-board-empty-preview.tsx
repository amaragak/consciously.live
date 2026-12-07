/**
 * Empty vision board CTA (consciously-manifest-hero-order).
 * Icon tile: navy→lighter navy + gold sparkle (consciously-manifest-vision-tile-navy).
 * Was: mosaic tiles + big Create button (consciously-manifest-order-focus-vb).
 */

import { IconSparkles } from "@tabler/icons-react";
import { SelectChevron } from "@/components/select-chevron";
import { Link } from "@/lib/spa-nav";
/* Was: life-area colour blend for the icon tile
   (consciously-manifest-vision-tile-navy → hero navy gradient).
import {
  LIFE_AREA_COLOR_IDS,
  lifeAreaColorToken,
} from "@/lib/ideate-life-area-colors";
*/

export type VisionBoardPreviewArea = {
  id: string;
  title: string;
  colorId?: string | null;
};

/* Was: soft blend of the user's life-area colours for the empty-state icon
   (consciously-manifest-hero-order → consciously-manifest-vision-tile-navy).
function lifeAreaBlend(areas: VisionBoardPreviewArea[]): string {
  const ids = areas
    .map((a) => a.colorId)
    .filter(Boolean)
    .slice(0, 3) as string[];
  while (ids.length < 3) {
    ids.push(LIFE_AREA_COLOR_IDS[ids.length % LIFE_AREA_COLOR_IDS.length]!);
  }
  const tones = ids.map((id) => lifeAreaColorToken(id).light);
  return `linear-gradient(135deg, ${tones[0]} 0%, ${tones[1]} 52%, ${tones[2]} 100%)`;
}
*/

/** Hero navy → slightly lighter navy, diagonal TL→BR (linear only). */
const VISION_TILE_NAVY_GRADIENT =
  "linear-gradient(135deg, var(--overview-hero-navy, #1E232E) 0%, #2A3140 100%)";

export function VisionBoardEmptyPreview({
  areas,
}: {
  areas: VisionBoardPreviewArea[];
}) {
  void areas; /* Kept for callers; tile no longer blends life-area colours. */

  return (
    <Link
      href="/manifest/vision-board"
      className="flex w-full cursor-pointer items-center gap-3 rounded-2xl border border-border bg-card px-3.5 py-3 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)] sm:px-4"
    >
      {/* Was: lifeAreaBlend(areas) + lucide Sparkles size-5 text dark
          (consciously-manifest-vision-tile-navy → navy gradient + gold IconSparkles). */}
      <span
        className="grid size-11 shrink-0 place-items-center rounded-[10px] text-gold"
        style={{ background: VISION_TILE_NAVY_GRADIENT }}
        aria-hidden
      >
        <IconSparkles
          className="size-6 fill-gold text-gold"
          stroke={1.5}
        />
      </span>
      <span className="min-w-0 flex-1 text-left">
        <span className="block text-[15px] font-semibold leading-snug text-foreground">
          Create your vision board
        </span>
        <span className="mt-0.5 block text-[13px] leading-snug text-muted">
          A picture of each life area, with you in it.
        </span>
      </span>
      <SelectChevron direction="right" />
    </Link>
  );
}

/* Was: mosaic tiles + full-width Create button (consciously-manifest-order-focus-vb).
export function VisionBoardEmptyPreviewMosaic({ areas }: { areas: VisionBoardPreviewArea[] }) {
  …
  return (
    <div className="…">
      <div className="grid h-[150px] …">tiles</div>
      <p>See each life area as a picture…</p>
      <Link className="accent-fill-gradient …">Create your vision board</Link>
    </div>
  );
}
*/
