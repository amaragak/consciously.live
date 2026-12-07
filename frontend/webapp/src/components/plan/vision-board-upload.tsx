/**
 * Upload with optional life area (consciously-vision-board-start-flow §5).
 */

import { Upload } from "lucide-react";
import {
  VisionBoardLifeAreaChips,
  type VisionBoardLifeAreaOption,
} from "@/components/plan/vision-board-life-area-chips";

export function VisionBoardUpload({
  lifeAreas,
  selectedAreaId,
  onSelectArea,
  onChooseFile,
  busy,
  error,
}: {
  lifeAreas: VisionBoardLifeAreaOption[];
  selectedAreaId: string | null;
  onSelectArea: (id: string | null) => void;
  onChooseFile: () => void;
  busy: boolean;
  error?: string | null;
}) {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-28 pt-4 sm:px-6">
      <div className="flex flex-col gap-3.5">
        {lifeAreas.length > 0 ? (
          <section className="rounded-[20px] border border-border bg-card px-5 py-4 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)] sm:px-6">
            <p className="text-[11px] font-bold uppercase tracking-[1.6px] text-muted">
              Life area · optional
            </p>
            <div className="mt-3">
              <VisionBoardLifeAreaChips
                areas={lifeAreas}
                selectedId={selectedAreaId}
                onSelect={onSelectArea}
              />
            </div>
          </section>
        ) : null}

        <section className="rounded-[20px] border border-border bg-card px-5 py-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)] sm:px-6">
          <p className="text-[15px] leading-relaxed text-foreground">
            Upload a picture you already have. No AI.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={onChooseFile}
            className="accent-fill-gradient mt-5 inline-flex h-12 w-full cursor-pointer items-center justify-center gap-1.5 rounded-full text-sm font-semibold text-on-accent disabled:opacity-40"
          >
            <Upload className="size-4" strokeWidth={1.8} />
            {busy ? "Uploading…" : "Choose image"}
          </button>
        </section>

        {error ? (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}
