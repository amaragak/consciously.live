/**
 * Icon grid for life areas (consciously-lifeareas-dark-palette).
 */

import {
  LIFE_AREA_ICON_LIST,
  type LifeAreaIconId,
  isLifeAreaIconId,
} from "@/lib/life-area-icons";

export function LifeAreaIconPicker({
  value,
  onChange,
}: {
  value: LifeAreaIconId | string | null | undefined;
  onChange: (id: LifeAreaIconId) => void;
}) {
  const selected = isLifeAreaIconId(value) ? value : "sparkles";
  return (
    <div className="grid grid-cols-5 gap-2">
      {LIFE_AREA_ICON_LIST.map(({ id, label, Icon }) => {
        const on = selected === id;
        return (
          <button
            key={id}
            type="button"
            aria-label={label}
            aria-pressed={on}
            onClick={() => onChange(id)}
            className={`flex cursor-pointer flex-col items-center gap-1 rounded-xl p-2 transition-shadow ${
              on
                ? "ring-2 ring-accent ring-offset-2 ring-offset-[var(--background,#F8F1E4)]"
                : "hover:ring-1 hover:ring-border"
            }`}
          >
            <span className="inline-flex size-9 items-center justify-center rounded-full bg-[rgb(15_27_45_/_0.06)] text-foreground">
              <Icon className="size-4" strokeWidth={2} aria-hidden />
            </span>
            <span className="text-[10px] font-medium text-muted">{label}</span>
          </button>
        );
      })}
    </div>
  );
}
