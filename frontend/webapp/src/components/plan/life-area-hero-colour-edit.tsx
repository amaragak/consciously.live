/**
 * Hero colour swatch + Edit pencil for life areas
 * (consciously-lifeareas-dark-palette — same as Heal).
 */

import { Pencil } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import {
  LIFE_AREA_COLOR_LIST,
  isLifeAreaColorId,
  lifeAreaColorToken,
  type LifeAreaColorId,
} from "@/lib/ideate-life-area-colors";

export function LifeAreaHeroColourEditButtons({
  colorId,
  onEdit,
  onColorChange,
}: {
  colorId: string | null | undefined;
  onEdit: () => void;
  onColorChange: (id: LifeAreaColorId) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const selected = isLifeAreaColorId(colorId) ? colorId : "mist";

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    function onPointer(e: MouseEvent | TouchEvent) {
      const el = rootRef.current;
      if (!el) return;
      const target = e.target as Node | null;
      if (target && !el.contains(target)) setOpen(false);
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("touchstart", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("touchstart", onPointer);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative flex shrink-0 items-center gap-1.5">
      <button
        type="button"
        aria-label="Colour"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((v) => !v)}
        className="size-8 cursor-pointer rounded-full border border-[rgb(243_237_226_/_0.45)] shadow-[0_0_0_1px_rgb(15_27_45_/_0.2)]"
        style={{ backgroundColor: lifeAreaColorToken(selected).deep }}
      />
      <button
        type="button"
        aria-label="Edit"
        onClick={onEdit}
        className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full border border-[rgb(243_237_226_/_0.28)] bg-[rgb(243_237_226_/_0.12)] text-[#F3EDE2]"
      >
        <Pencil className="size-3.5" strokeWidth={2} aria-hidden />
      </button>
      {open ? (
        <div
          id={listId}
          role="listbox"
          aria-label="Colour"
          className="absolute right-0 top-[calc(100%+8px)] z-30 w-[168px] rounded-2xl border border-border bg-card p-2.5 shadow-[0_12px_40px_rgb(15_27_45_/_0.22)]"
        >
          <div className="grid grid-cols-4 gap-2">
            {LIFE_AREA_COLOR_LIST.map((c) => {
              const on = selected === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  role="option"
                  aria-selected={on}
                  aria-label={c.label}
                  onClick={() => onColorChange(c.id)}
                  className={`size-8 cursor-pointer rounded-full ${
                    on
                      ? "ring-2 ring-[#C8A46A] ring-offset-2 ring-offset-[var(--card,#fff)]"
                      : "ring-1 ring-border/70"
                  }`}
                  style={{ backgroundColor: c.deep }}
                />
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}
