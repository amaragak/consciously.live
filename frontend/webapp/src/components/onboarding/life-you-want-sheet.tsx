/**
 * "Tell me about the life you want" as a full-height sheet over Home
 * (consciously-life-you-want-sheet).
 */

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { OnboardingFlow } from "@/components/onboarding/onboarding-flow";
import {
  APP_OVERLAY_PANEL_MOTION_CLASS,
  APP_OVERLAY_SCRIM_CLASS,
  overlayDurationClass,
  useOverlayEnterExit,
} from "@/hooks/use-overlay-enter-exit";
import {
  loadOnboardingStore,
  type OnboardingMode,
  type OnboardingStep,
} from "@/lib/onboarding-state";

export function LifeYouWantSheet({
  open,
  onClose,
  initialStep,
  initialMode,
}: {
  open: boolean;
  onClose: () => void;
  initialStep?: OnboardingStep;
  initialMode?: OnboardingMode;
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

  const boot = loadOnboardingStore();
  const step =
    initialStep ||
    (boot.resumeStep &&
    boot.resumeStep !== "heard" &&
    boot.resumeStep !== "skipped"
      ? boot.resumeStep
      : "tell_me");
  const mode =
    initialMode ||
    boot.resumeMode ||
    (boot.completedAt || boot.skippedAt ? "merge" : "full");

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
        aria-label="Tell me about the life you want"
        className={`relative flex h-[min(100dvh,100%)] w-full max-w-lg flex-col overflow-hidden rounded-t-[20px] border border-border bg-[var(--background)] shadow-[0_-8px_28px_rgb(15_27_45_/_0.12)] ${APP_OVERLAY_PANEL_MOTION_CLASS} ${motionMs} ${
          entered ? "translate-y-0" : "translate-y-full"
        }`}
      >
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <OnboardingFlow
            key={`${step}-${mode}-${open ? "1" : "0"}`}
            presentation="sheet"
            initialStep={step}
            initialMode={mode}
            onDismiss={onClose}
          />
        </div>
      </div>
    </div>,
    document.body,
  );
}
