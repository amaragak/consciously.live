/**
 * Upload with optional life area + illustrate checkbox
 * (consciously-vision-board-illustrate-uploads).
 */

import { useEffect, useMemo, useState } from "react";
import type { VisionPictureAllowance } from "@/lib/medimade-api";
import {
  VisionBoardLifeAreaChips,
  type VisionBoardLifeAreaOption,
} from "@/components/plan/vision-board-life-area-chips";

export function VisionBoardUpload({
  files,
  lifeAreas,
  selectedAreaId,
  onSelectArea,
  onChooseFile,
  onAddToBoard,
  busy,
  error,
  allowance,
}: {
  files: File[];
  lifeAreas: VisionBoardLifeAreaOption[];
  selectedAreaId: string | null;
  onSelectArea: (id: string | null) => void;
  onChooseFile: () => void;
  onAddToBoard: (opts: { illustrate: boolean }) => void;
  busy: boolean;
  error?: string | null;
  allowance?: VisionPictureAllowance | null;
}) {
  const [illustrate, setIllustrate] = useState(false);
  const [previews, setPreviews] = useState<string[]>([]);

  useEffect(() => {
    const urls = files.map((file) => URL.createObjectURL(file));
    setPreviews(urls);
    return () => {
      for (const url of urls) URL.revokeObjectURL(url);
    };
  }, [files]);

  const count = files.length;
  const remaining = allowance?.remaining ?? null;
  const enough =
    remaining == null || !illustrate || remaining >= count;
  const usesLine =
    remaining == null
      ? `Matches the rest of your board. Uses ${count} ${count === 1 ? "picture" : "pictures"}.`
      : enough
        ? `Matches the rest of your board. Uses ${count} ${count === 1 ? "picture" : "pictures"} · ${remaining} left`
        : allowance?.label ||
          "No pictures left this month.";

  const canAdd = count > 0 && !busy && enough;

  const emptyHint = useMemo(
    () =>
      count === 0
        ? "Choose photos to add to your board."
        : null,
    [count],
  );

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-28 pt-4 sm:px-6">
      <div className="flex flex-col gap-3.5">
        {previews.length > 0 ? (
          <section className="rounded-[20px] border border-border bg-card px-4 py-4 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)] sm:px-5">
            <div className="grid grid-cols-3 gap-2.5">
              {previews.map((src, i) => (
                <div
                  key={`${files[i]?.name ?? i}-${i}`}
                  className="aspect-square overflow-hidden rounded-[14px] bg-accent-soft"
                >
                  <img
                    src={src}
                    alt=""
                    className="size-full object-cover"
                  />
                </div>
              ))}
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={onChooseFile}
              className="mt-3 text-[13px] font-semibold text-accent-link disabled:opacity-40"
            >
              Choose different photos
            </button>
          </section>
        ) : (
          <section className="rounded-[20px] border border-border bg-card px-5 py-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)] sm:px-6">
            <p className="text-[15px] leading-relaxed text-foreground">
              {emptyHint}
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={onChooseFile}
              className="accent-fill-gradient mt-5 inline-flex h-12 w-full cursor-pointer items-center justify-center gap-1.5 rounded-full text-sm font-semibold text-on-accent disabled:opacity-40"
            >
              Choose photos
            </button>
          </section>
        )}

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

        {count > 0 ? (
          <section className="rounded-[20px] border border-border bg-card px-5 py-4 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)] sm:px-6">
            <label
              className={`flex items-start gap-3 ${
                remaining != null && remaining < count
                  ? "opacity-50"
                  : "cursor-pointer"
              }`}
            >
              <input
                type="checkbox"
                className="mt-1 size-4 accent-[color:var(--accent,#c4a574)]"
                checked={illustrate}
                disabled={busy || (remaining != null && remaining < count)}
                onChange={(e) => setIllustrate(e.target.checked)}
              />
              <span className="min-w-0">
                <span className="block text-[15px] font-semibold text-foreground">
                  Turn into illustrations
                </span>
                <span className="mt-0.5 block text-[13px] leading-snug text-muted">
                  {usesLine}
                </span>
              </span>
            </label>
          </section>
        ) : null}

        {error ? (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        ) : null}
      </div>

      {count > 0 ? (
        <div className="fixed bottom-[calc(58px+env(safe-area-inset-bottom,0px)+12px)] left-1/2 z-30 w-[calc(100%-28px)] max-w-md -translate-x-1/2 md:bottom-6">
          <button
            type="button"
            disabled={!canAdd}
            onClick={() => onAddToBoard({ illustrate })}
            className="accent-fill-gradient flex h-12 w-full cursor-pointer items-center justify-center rounded-full text-sm font-semibold text-on-accent disabled:opacity-40"
          >
            {busy ? "Adding…" : "Add to board"}
          </button>
        </div>
      ) : null}
    </div>
  );
}
