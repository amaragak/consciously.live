/**
 * Colour row for Heal Details / Check it over (consciously-heal-item-colours-v2).
 * Flat deep swatches; tap saves immediately — no pencil.
 */

import {
  HEAL_ITEM_COLOR_ORDER,
  healItemColorDeep,
  healItemColorLabel,
} from "@/lib/heal-item-colors";
import {
  isLifeAreaColorId,
  type LifeAreaColorId,
} from "@/lib/ideate-life-area-colors";

export function HealItemColourRow({
  value,
  onChange,
  className = "",
}: {
  value: LifeAreaColorId | string | null | undefined;
  onChange: (id: LifeAreaColorId) => void;
  className?: string;
}) {
  const selected = isLifeAreaColorId(value) ? value : "mist";
  return (
    <div className={className}>
      <p className="text-[12px] font-medium text-muted">Colour</p>
      <p className="mt-0.5 text-[15px] font-semibold text-foreground">
        {healItemColorLabel(selected)}
      </p>
      <div className="mt-2.5 flex flex-wrap gap-2">
        {HEAL_ITEM_COLOR_ORDER.map((id) => {
          const on = selected === id;
          return (
            <button
              key={id}
              type="button"
              aria-label={healItemColorLabel(id)}
              aria-pressed={on}
              onClick={() => onChange(id)}
              className={`size-8 shrink-0 cursor-pointer rounded-full transition-shadow ${
                on
                  ? "ring-2 ring-[#C8A46A] ring-offset-2 ring-offset-[var(--background,#F8F1E4)]"
                  : "ring-1 ring-border/80"
              }`}
              style={{ backgroundColor: healItemColorDeep(id) }}
            />
          );
        })}
      </div>
    </div>
  );
}
