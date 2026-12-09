import { Navigate } from "react-router-dom";
import { JournalInsightsAutoRefresh } from "@/components/journal-insights-autorefresh";
import { JournalGratitudesAll } from "@/components/journal-gratitudes-all";
import { JournalView } from "@/components/journal-view";
import { isGratitudesAllPath } from "@/lib/journal-gratitudes";
import { usePathname, useSearchParams } from "@/lib/spa-nav";

/**
 * Journal / Insights share one mounted JournalView so section switches
 * only change the URL + local section state (no remount / re-fetch).
 * Nested routes under `/journal/entries/*` all render this same shell; pathname
 * parsing inside JournalView drives section + entry selection.
 *
 * Gratitudes hub redirects to Entries with the Gratitudes chip
 * (consciously-journal-types-v2). All (`…/all`) stays a dedicated page.
 */
export function JournalPage() {
  const path = usePathname() || "";
  const searchParams = useSearchParams();
  const isGratitudesHub =
    path === "/journal/gratitudes" ||
    path === "/journal/gratitude" ||
    path === "/journal/gratitudes/" ||
    path === "/journal/gratitude/";
  const isGratitudesAll = isGratitudesAllPath(path);

  if (isGratitudesHub) {
    const next = new URLSearchParams(searchParams);
    if (!next.get("type")) next.set("type", "gratitude");
    const q = next.toString();
    return <Navigate to={`/journal/entries${q ? `?${q}` : ""}`} replace />;
  }

  let body = <JournalView />;
  if (isGratitudesAll) body = <JournalGratitudesAll />;

  return (
    <>
      <JournalInsightsAutoRefresh />
      <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden">
        {body}
      </div>
    </>
  );
}
