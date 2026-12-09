/**
 * Create image sub-page (consciously-vision-board-start-flow).
 */

import { Loader2, Sparkles } from "lucide-react";
import {
  VisionBoardLifeAreaChips,
  type VisionBoardLifeAreaOption,
} from "@/components/plan/vision-board-life-area-chips";
import { requireOnline } from "@/lib/app-online";
import type { VisionPictureAllowance } from "@/lib/medimade-api";

export function VisionBoardCreateImage({
  lifeAreas,
  selectedAreaId,
  onSelectArea,
  prompt,
  onPrompt,
  onCreate,
  busy,
  error,
  allowance,
}: {
  lifeAreas: VisionBoardLifeAreaOption[];
  selectedAreaId: string | null;
  onSelectArea: (id: string | null) => void;
  prompt: string;
  onPrompt: (value: string) => void;
  onCreate: () => void;
  busy: boolean;
  error?: string | null;
  allowance?: VisionPictureAllowance | null;
}) {
  const allowanceBlocks = allowance != null && !allowance.canCreate;
  const canCreate =
    prompt.trim().length >= 3 && !busy && !allowanceBlocks;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-36 pt-4 sm:px-6">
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

        <section className="rounded-[20px] border border-border bg-card px-5 py-4 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)] sm:px-6">
          <p className="text-[11px] font-bold uppercase tracking-[1.6px] text-muted">
            What do you want to see?
          </p>
          <textarea
            value={prompt}
            onChange={(e) => onPrompt(e.target.value)}
            rows={5}
            placeholder="e.g. Me on stage giving a talk to a full room"
            className="mt-3 min-h-[120px] w-full resize-none rounded-xl border border-border bg-card px-3.5 py-3 text-base leading-normal outline-none"
          />
        </section>

        {error ? (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        ) : null}
      </div>

      <div className="fixed bottom-[calc(58px+env(safe-area-inset-bottom,0px)+12px)] left-1/2 z-30 w-[calc(100%-28px)] max-w-md -translate-x-1/2 md:bottom-6">
        {allowance?.label ? (
          <p className="mb-2 text-left text-xs text-muted">
            {allowance.label}
            {/* Plans screen not shipped yet — keep Upgrade ready.
            {allowance.plan === "free" && !allowance.canCreate ? (
              <>
                {" "}
                <Link
                  to="/pricing"
                  className="font-medium text-[color:var(--accent,#c4a574)] underline-offset-2 hover:underline"
                >
                  Upgrade
                </Link>
              </>
            ) : null}
            */}
          </p>
        ) : null}
        <button
          type="button"
          disabled={!canCreate}
          onClick={() => {
            if (!requireOnline("create an image")) return;
            onCreate();
          }}
          className="accent-fill-gradient flex h-12 w-full cursor-pointer items-center justify-center gap-1.5 rounded-full text-sm font-semibold text-on-accent disabled:opacity-40"
        >
          {busy ? (
            <Loader2 className="size-4 animate-spin" strokeWidth={1.8} />
          ) : (
            <Sparkles className="size-4" strokeWidth={1.8} />
          )}
          {busy ? "Creating…" : "Create image"}
        </button>
      </div>
    </div>
  );
}
