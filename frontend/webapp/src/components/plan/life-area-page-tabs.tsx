/**
 * Under-hero life area tabs (consciously-lifearea-tabs-hero).
 * Plain text + gold underline; sideways scroll; active scrolls into view.
 */

import { useEffect, useLayoutEffect, useRef } from "react";

export type LifeAreaPageTabOption<T extends string> = {
  id: T;
  label: string;
  /** Optional count shown as "Label · n". */
  count?: string | number | null;
};

export function LifeAreaPageTabs<T extends string>({
  options,
  value,
  onChange,
  "aria-label": ariaLabel = "Life area",
}: {
  options: ReadonlyArray<LifeAreaPageTabOption<T>>;
  value: T;
  onChange: (id: T) => void;
  "aria-label"?: string;
}) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const activeRef = useRef<HTMLButtonElement | null>(null);

  useLayoutEffect(() => {
    const btn = activeRef.current;
    const scroller = scrollerRef.current;
    if (!btn || !scroller) return;
    const left = btn.offsetLeft - 16;
    const right = left + btn.offsetWidth + 32;
    if (left < scroller.scrollLeft) {
      scroller.scrollTo({ left: Math.max(0, left), behavior: "smooth" });
    } else if (right > scroller.scrollLeft + scroller.clientWidth) {
      scroller.scrollTo({
        left: right - scroller.clientWidth,
        behavior: "smooth",
      });
    }
  }, [value, options]);

  useEffect(() => {
    /* Keep layout stable if fonts load late. */
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const ro = new ResizeObserver(() => {
      /* no-op — layout effect on value handles scroll-into-view */
    });
    ro.observe(scroller);
    return () => ro.disconnect();
  }, []);

  return (
    <div
      className="border-b border-border bg-background"
      data-life-area-page-tabs
    >
      <div
        ref={scrollerRef}
        role="tablist"
        aria-label={ariaLabel}
        className="flex gap-5 overflow-x-auto px-4 [scrollbar-width:none] sm:px-6 md:px-7 [&::-webkit-scrollbar]:hidden"
      >
        {options.map((opt) => {
          const on = opt.id === value;
          const label =
            opt.count != null && opt.count !== ""
              ? `${opt.label} · ${opt.count}`
              : opt.label;
          return (
            <button
              key={opt.id}
              ref={on ? activeRef : undefined}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => onChange(opt.id)}
              className={`shrink-0 whitespace-nowrap border-b-2 pb-2.5 pt-3 text-[14px] transition-colors ${
                on
                  ? "border-[#C8A46A] font-semibold text-foreground"
                  : "border-transparent font-medium text-muted"
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
