/**
 * Shared Photorealistic / Illustrated control (consciously-vision-board-switcher-everywhere).
 * Light = board + Picture; dark = full-screen viewer panel.
 */

import type { VisionImageStyle } from "@/lib/ideate-vision-board";

const OPTIONS = [
  { value: "realistic" as const, label: "Photorealistic" },
  { value: "illustrated" as const, label: "Illustrated" },
];

export function VisionBoardStyleSwitcher({
  value: _value,
  onChange: _onChange,
  tone: _tone = "light",
  className: _className = "",
}: {
  value: VisionImageStyle;
  onChange: (next: VisionImageStyle) => void;
  tone?: "light" | "dark";
  className?: string;
}) {
  // TEMP: illustration-first — hide Photorealistic / Illustrated switchers.
  return null;
  /*
  const track =
    tone === "dark" ? "bg-white/[0.12]" : "bg-accent-soft";
  const selected =
    tone === "dark"
      ? "bg-[#F6F1E7] text-[#0E1626] shadow-sm"
      : "bg-card text-foreground shadow-sm";
  const idle =
    tone === "dark" ? "text-[#F6F1E7]/70" : "text-foreground/70";

  return (
    <div
      className={`flex w-full max-w-full rounded-xl p-[3px] ${track} ${className}`.trim()}
      role="group"
      aria-label="Vision board images"
    >
      {OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => option.value !== value && onChange(option.value)}
          className={`h-9 flex-1 cursor-pointer rounded-[9px] px-3.5 text-[13px] font-semibold ${
            value === option.value ? selected : idle
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
  */
}

/** Created (prompted) images have both styles; uploads are single-version. */
export function visionItemIsCreated(item: { prompt?: string | null }): boolean {
  return Boolean(item.prompt?.trim());
}
