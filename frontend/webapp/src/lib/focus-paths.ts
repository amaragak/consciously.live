/**
 * Canonical Focus URLs live under Manifest.
 * Old `/focus…` paths redirect here so bookmarks keep working.
 */

export const FOCUS_TIMER_HREF = "/manifest/focus";
export const FOCUS_HISTORY_HREF = "/manifest/focus/history";
export const FOCUS_INSIGHTS_HREF = "/manifest/focus/insights";

/** Map a legacy `/focus…` path onto `/manifest/focus…` (path only). */
export function migrateLegacyFocusPath(pathname: string): string | null {
  if (pathname === "/focus" || pathname === "/focus/") return FOCUS_TIMER_HREF;
  if (pathname === "/focus/history" || pathname.startsWith("/focus/history/")) {
    return FOCUS_HISTORY_HREF;
  }
  if (pathname === "/focus/insights" || pathname.startsWith("/focus/insights/")) {
    return FOCUS_INSIGHTS_HREF;
  }
  if (pathname.startsWith("/focus/my")) {
    const rest = pathname.replace(/^\/focus\/my\/?/, "");
    if (!rest || rest === "/") return FOCUS_TIMER_HREF;
    if (rest.startsWith("history")) return FOCUS_HISTORY_HREF;
    if (rest.startsWith("insights")) return FOCUS_INSIGHTS_HREF;
    return FOCUS_TIMER_HREF;
  }
  if (pathname.startsWith("/focus/")) {
    const rest = pathname.slice("/focus/".length);
    if (rest.startsWith("history")) return FOCUS_HISTORY_HREF;
    if (rest.startsWith("insights")) return FOCUS_INSIGHTS_HREF;
    return FOCUS_TIMER_HREF;
  }
  return null;
}

export function isFocusPath(pathname: string): boolean {
  return (
    pathname === FOCUS_TIMER_HREF ||
    pathname.startsWith(`${FOCUS_TIMER_HREF}/`) ||
    pathname === "/focus" ||
    pathname.startsWith("/focus/")
  );
}
