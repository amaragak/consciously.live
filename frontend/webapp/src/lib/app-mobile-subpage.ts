/**
 * Optional mobile top-bar override for in-page subviews (exercises, Insights)
 * that don't change the URL (consciously-heal-item-page-v5).
 *
 * Also used on `/manifest/vision-board` for Photos of you / Create / Picture
 * (consciously-vision-board-start-flow). Cleared when leaving those paths.
 */

export type AppMobileSubpage = {
  parent: string;
  title: string;
  onBack: () => void;
};

let current: AppMobileSubpage | null = null;
const listeners = new Set<() => void>();

/** In-page Heal modes live under `/heal/<item>`; hub paths have no override. */
export function isAppMobileSubpagePath(pathname: string): boolean {
  // Guest subscribe Create account screen (consciously-guest-subscribe).
  if (
    pathname === "/create-account" ||
    pathname.startsWith("/create-account/")
  ) {
    return true;
  }
  if (
    pathname === "/manifest/vision-board" ||
    pathname.startsWith("/manifest/vision-board/")
  ) {
    return true;
  }
  // Story › a topic opened / adding to the story (consciously-story-by-topic).
  if (pathname === "/manifest/story" || pathname === "/manifest/story/") {
    return true;
  }
  if (!pathname.startsWith("/heal/")) return false;
  const rest = pathname.slice("/heal/".length).split("/")[0] ?? "";
  if (!rest) return false;
  const hub = new Set([
    "new",
    "support",
    "resolved",
    "rested",
    "letter",
    "letters",
  ]);
  return !hub.has(rest.toLowerCase());
}

export function getAppMobileSubpage(): AppMobileSubpage | null {
  return current;
}

export function setAppMobileSubpage(next: AppMobileSubpage | null): void {
  current = next;
  for (const fn of listeners) fn();
}

export function subscribeAppMobileSubpage(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
