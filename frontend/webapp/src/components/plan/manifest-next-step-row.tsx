/**
 * First incomplete Manifest setup step
 * (consciously-manifest-getting-started).
 */

import { Plus } from "lucide-react";
import { SelectChevron } from "@/components/select-chevron";
import {
  loadManifestFilledBits,
  manifestNextStep,
  type ManifestNextStep,
} from "@/lib/manifest-getting-started";
import { Link } from "@/lib/spa-nav";

export function ManifestNextStepRow({
  onAddLifeArea,
}: {
  /** Prefer the existing add-life-area modal over navigation. */
  onAddLifeArea?: () => void;
}) {
  const step = manifestNextStep(loadManifestFilledBits());
  if (!step) return null;

  if (step.id === "life_area" && onAddLifeArea) {
    return (
      <button
        type="button"
        onClick={onAddLifeArea}
        className="relative flex w-full cursor-pointer items-center gap-3 overflow-hidden rounded-2xl border border-border bg-card px-4 py-3.5 text-left shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]"
      >
        <NextStepBody step={step} />
      </button>
    );
  }

  return (
    <Link
      href={step.href}
      className="relative flex w-full items-center gap-3 overflow-hidden rounded-2xl border border-border bg-card px-4 py-3.5 text-left shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]"
    >
      <NextStepBody step={step} />
    </Link>
  );
}

function NextStepBody({ step }: { step: ManifestNextStep }) {
  return (
    <>
      <span
        className="relative z-[1] inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-link"
        aria-hidden
      >
        <Plus className="size-[18px]" strokeWidth={2.2} />
      </span>
      <span className="relative z-[1] min-w-0 flex-1">
        <span className="block text-[11px] font-semibold uppercase tracking-[1.6px] text-accent-link">
          Next step
        </span>
        <span className="mt-0.5 block text-[15px] font-semibold leading-tight text-foreground">
          {step.title}
        </span>
        <span className="mt-0.5 block truncate text-[13px] leading-snug text-muted">
          {step.feeds}
        </span>
      </span>
      <SelectChevron direction="right" className="relative z-[1] shrink-0" />
    </>
  );
}
