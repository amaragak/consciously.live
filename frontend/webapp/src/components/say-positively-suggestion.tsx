import { Sparkles } from "lucide-react";
import type { SayPositivelyFinding } from "@/lib/say-positively";

export function SayPositivelySuggestion({
  finding,
  tone,
  onUse,
  onKeep,
}: {
  finding: SayPositivelyFinding;
  tone: "dark" | "cream";
  onUse: () => void;
  onKeep: () => void;
}) {
  const dark = tone === "dark";
  return (
    <aside
      className={
        dark
          ? "rounded-[14px] border border-white/18 bg-white/10 p-3.5 text-white"
          : "rounded-[14px] border border-accent-link/18 bg-accent-soft/55 p-3.5 text-foreground"
      }
      aria-label="Positive wording suggestion"
    >
      <p className="flex items-center gap-1.5 text-[12px] font-semibold text-[#D5AA57]">
        <Sparkles className="size-3.5" strokeWidth={2} aria-hidden />
        Say it positively?
      </p>
      <p className="mt-2 text-[15px] leading-[1.45]">{finding.suggestion}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={onUse}
          className="accent-fill-gradient inline-flex h-9 cursor-pointer items-center justify-center rounded-full px-4 text-[13px] font-semibold text-on-accent"
        >
          Use this
        </button>
        <button
          type="button"
          onClick={onKeep}
          className={
            dark
              ? "inline-flex h-9 cursor-pointer items-center justify-center rounded-full border border-white/35 px-4 text-[13px] font-semibold text-white"
              : "inline-flex h-9 cursor-pointer items-center justify-center rounded-full border border-border px-4 text-[13px] font-semibold text-foreground"
          }
        >
          Keep mine
        </button>
      </div>
    </aside>
  );
}
