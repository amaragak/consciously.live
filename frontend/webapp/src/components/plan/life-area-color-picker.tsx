/**
 * Colour swatch grid for life areas.
 * Deep swatches (consciously-lifeareas-dark-palette) — same as Heal.
 * Was: light pastel gradient tiles (consciously-lifearea-colours-heal-guides-v2).
 */

import { Check } from "lucide-react";
import {
  LIFE_AREA_COLOR_LIST,
  /* Was: lifeAreaCardGradient, */
  type LifeAreaColorId,
} from "@/lib/ideate-life-area-colors";

export function LifeAreaColorPicker({
  value,
  onChange,
}: {
  value: LifeAreaColorId | string | null | undefined;
  onChange: (id: LifeAreaColorId) => void;
}) {
  return (
    <div>
      <div className="grid grid-cols-4 gap-2.5">
        {LIFE_AREA_COLOR_LIST.map((c) => {
          const selected = value === c.id;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => onChange(c.id)}
              className={`flex cursor-pointer flex-col items-center gap-1.5 rounded-xl p-1 text-left transition-shadow ${
                selected
                  ? "ring-2 ring-accent ring-offset-2 ring-offset-[var(--background,#F8F1E4)]"
                  : "hover:ring-1 hover:ring-border"
              }`}
              aria-pressed={selected}
              aria-label={c.label}
            >
              <span
                className="relative flex h-10 w-full items-center justify-center overflow-hidden rounded-lg"
                /* Was: style={{ background: lifeAreaCardGradient(c.id) }} */
                style={{ backgroundColor: c.deep }}
              >
                {selected ? (
                  <Check
                    className="size-4 text-[#F3EDE2]"
                    strokeWidth={2.4}
                    aria-hidden
                  />
                ) : null}
              </span>
              <span className="text-[11px] font-medium text-muted">{c.label}</span>
            </button>
          );
        })}
      </div>
      <p className="mt-2.5 text-[12px] leading-snug text-muted">
        Used for this area across the app: its circle, tags and hero.
      </p>
    </div>
  );
}
