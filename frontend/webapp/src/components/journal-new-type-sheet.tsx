/**
 * + New sheet — Journal entry / Gratitudes / Morning pages / Thought
 * (consciously-journal-types / consciously-journal-types-v2).
 */

import { BookOpen, Heart, PencilLine, Sunrise } from "lucide-react";
import { createPortal } from "react-dom";
import { SelectChevron } from "@/components/select-chevron";
import type { JournalWritingType } from "@/lib/journal-storage";
import {
  APP_OVERLAY_PANEL_MOTION_CLASS,
  APP_OVERLAY_SCRIM_CLASS,
  overlayDurationClass,
  useOverlayEnterExit,
} from "@/hooks/use-overlay-enter-exit";
import { useEffect } from "react";

const OPTIONS: Array<{
  type: JournalWritingType;
  title: string;
  line: string;
  icon: typeof BookOpen;
}> = [
  {
    type: "journal",
    title: "Journal entry",
    line: "Write about anything, as long as you like.",
    icon: BookOpen,
  },
  {
    type: "gratitude",
    title: "Gratitudes",
    line: "Three things you're grateful for today.",
    icon: Heart,
  },
  {
    type: "morning_pages",
    title: "Morning pages",
    line: "Write without stopping until you reach 750 words.",
    icon: Sunrise,
  },
  {
    type: "thought",
    title: "Thought",
    line: "One line, saved as it comes. No need to explain.",
    icon: PencilLine,
  },
];

export function JournalNewTypeSheet({
  open,
  onClose,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (type: JournalWritingType) => void;
}) {
  const { mounted, entered } = useOverlayEnterExit(open, "bottom");
  const motionMs = overlayDurationClass(entered, "bottom");

  useEffect(() => {
    if (!mounted) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [mounted, onClose]);

  if (!mounted || typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-[210] flex items-end justify-center">
      <button
        type="button"
        aria-label="Close"
        className={`absolute inset-0 bg-black/40 ${APP_OVERLAY_SCRIM_CLASS} ${motionMs} ${
          entered ? "opacity-100" : "opacity-0"
        }`}
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="New"
        className={`relative w-full max-w-lg rounded-t-[20px] border border-border bg-card pb-[max(16px,env(safe-area-inset-bottom))] pt-2 shadow-[0_-8px_28px_rgb(15_27_45_/_0.12)] ${APP_OVERLAY_PANEL_MOTION_CLASS} ${motionMs} ${
          entered ? "translate-y-0" : "translate-y-full"
        }`}
      >
        <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-border" aria-hidden />
        <h2 className="px-5 pb-2 font-display text-[22px] text-foreground">New</h2>
        <ul className="flex flex-col px-2 pb-2">
          {OPTIONS.map((opt) => {
            const Icon = opt.icon;
            return (
              <li key={opt.type}>
                <button
                  type="button"
                  onClick={() => {
                    onPick(opt.type);
                    onClose();
                  }}
                  className="flex w-full cursor-pointer items-center gap-3 rounded-2xl px-3 py-3 text-left hover:bg-accent-soft/40"
                >
                  <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-[14px] bg-accent-soft text-foreground">
                    <Icon className="size-5" strokeWidth={1.8} aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[16px] font-semibold text-foreground">
                      {opt.title}
                    </span>
                    <span className="mt-0.5 block text-[13px] leading-snug text-muted">
                      {opt.line}
                    </span>
                  </span>
                  <SelectChevron direction="right" className="shrink-0" />
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>,
    document.body,
  );
}
