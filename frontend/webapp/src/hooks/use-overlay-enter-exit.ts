import { useEffect, useState } from "react";

/**
 * Shared drawer / sheet motion.
 * Side drawers (Create context-add, chat history, app sidebar): ~280ms in.
 * Bottom sheets: a bit faster in, quicker out.
 */

/** Side / Create picker enter. */
export const APP_OVERLAY_ENTER_MS = 280;
/** Shared quick dismiss (sides + bottoms). */
export const APP_OVERLAY_EXIT_MS = 180;
/** Bottom sheet enter — snappier than side drawers. */
export const APP_BOTTOM_SHEET_ENTER_MS = 220;
/** Bottom sheet exit — quicker still. */
export const APP_BOTTOM_SHEET_EXIT_MS = 150;

/** @deprecated Prefer APP_OVERLAY_ENTER_MS / EXIT_MS. */
export const APP_OVERLAY_MS = APP_OVERLAY_ENTER_MS;

/** Scrim fill: light dim (not heavy black). Pair with opacity enter/exit. */
export const APP_OVERLAY_SCRIM_CLASS =
  "bg-foreground/25 transition-opacity ease-out";

/** Desktop Create pickers soften further. */
export const APP_OVERLAY_SCRIM_DESKTOP_CLASS = "md:bg-foreground/15";

export const APP_OVERLAY_PANEL_MOTION_CLASS =
  "transition-transform ease-out will-change-transform";

export type OverlayMotionKind = "side" | "bottom";

export function overlayDurationClass(
  entered: boolean,
  kind: OverlayMotionKind = "side",
): string {
  if (kind === "bottom") {
    return entered ? "duration-[220ms]" : "duration-150";
  }
  return entered ? "duration-[280ms]" : "duration-[180ms]";
}

/**
 * Keep the overlay mounted through the close animation.
 * Enter uses double rAF so the closed transform paints before transitioning.
 */
export function useOverlayEnterExit(
  open: boolean,
  kind: OverlayMotionKind = "side",
): {
  mounted: boolean;
  entered: boolean;
} {
  const [mounted, setMounted] = useState(open);
  const [entered, setEntered] = useState(false);
  const exitMs =
    kind === "bottom" ? APP_BOTTOM_SHEET_EXIT_MS : APP_OVERLAY_EXIT_MS;

  useEffect(() => {
    if (open) {
      setMounted(true);
      const id = window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => setEntered(true));
      });
      return () => window.cancelAnimationFrame(id);
    }
    setEntered(false);
    const t = window.setTimeout(() => setMounted(false), exitMs);
    return () => window.clearTimeout(t);
  }, [open, exitMs]);

  return { mounted, entered };
}
