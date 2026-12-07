/**
 * Life-area chip: cream fill + deep colour dot
 * (consciously-lifeareas-dark-palette).
 * Was: light pastel fill + deep text (consciously-lifearea-colours-heal-guides-v2).
 */

import {
  lifeAreaColorToken,
  type LifeAreaColorId,
} from "@/lib/ideate-life-area-colors";
import { loadPlanDreamsStore } from "@/lib/plan-dreams";

export function lifeAreaColorIdForDreamId(
  dreamId: string | null | undefined,
): LifeAreaColorId | null {
  if (!dreamId) return null;
  const dream = loadPlanDreamsStore().dreams.find((d) => d.id === dreamId);
  const id = dream?.colorId ?? dream?.cardColor;
  return id && typeof id === "string" ? (id as LifeAreaColorId) : null;
}

export function LifeAreaChip({
  label,
  colorId,
  dreamId,
  className = "",
  as: Tag = "span",
}: {
  label: string;
  colorId?: string | null;
  dreamId?: string | null;
  className?: string;
  as?: "span" | "button";
}) {
  const id = colorId ?? lifeAreaColorIdForDreamId(dreamId);
  const token = lifeAreaColorToken(id);
  return (
    <Tag
      className={`inline-flex h-[26px] max-w-full items-center gap-1.5 rounded-full border border-border bg-card px-2.5 text-[12px] font-semibold text-foreground ${className}`}
      /* Was: style={{ background: token.light, color: token.deep }} */
    >
      <span
        className="size-1.5 shrink-0 rounded-full"
        style={{ background: token.deep }}
        aria-hidden
      />
      <span className="min-w-0 truncate">{label}</span>
    </Tag>
  );
}
