/**
 * Cross-origin navigation: marketing → SPA.
 *
 * Auth lives on the SPA only — no session handoff codes. Marketing CTAs
 * hard-navigate to the app origin; the SPA owns login / guest / magic verify.
 */

import { appHref } from "@/lib/app-origins";

/** Absolute SPA URL (legacy name — no longer attaches a handoff). */
export async function spaHrefWithHandoff(path: string): Promise<string> {
  return appHref(path);
}

/** Hard-navigate to the SPA. */
export async function navigateToSpa(path: string): Promise<boolean> {
  window.location.assign(appHref(path));
  return true;
}

/** Hard-navigate to the SPA. */
export async function navigateToSpaOrThrow(path: string): Promise<void> {
  window.location.assign(appHref(path));
}

/**
 * After a marketing-side action that already has an absolute SPA URL, go there.
 * Relative paths stay on marketing (rare — prefer navigateToSpa).
 */
export async function navigateAuthDestination(dest: string): Promise<boolean> {
  if (/^https?:\/\//i.test(dest)) {
    window.location.replace(dest);
    return true;
  }
  window.location.assign(dest.startsWith("/") ? dest : `/${dest}`);
  return true;
}
