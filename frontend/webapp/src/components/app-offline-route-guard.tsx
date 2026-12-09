/**
 * Soft-block online-only routes while offline (consciously-offline-mode).
 * Links keep their look; landing redirects with the offline toast.
 */

import { useEffect, useRef } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { isAppOffline, requireOnline, subscribeAppOnline } from "@/lib/app-online";

function offlineConnectPhrase(pathname: string): string | null {
  const path = pathname.split("?")[0] ?? pathname;
  if (path === "/meditate/create" || path.startsWith("/meditate/create/")) {
    return "create a meditation";
  }
  if (path === "/create" || path.startsWith("/create/")) {
    return "create a meditation";
  }
  if (path === "/journal/insights" || path.startsWith("/journal/insights/")) {
    return "see insights";
  }
  if (path === "/chat" || path.startsWith("/chat/")) {
    return "chat";
  }
  return null;
}

function offlineFallback(pathname: string): string {
  const path = pathname.split("?")[0] ?? pathname;
  if (path.startsWith("/journal")) return "/journal";
  if (path.startsWith("/chat")) return "/";
  return "/meditate";
}

export function AppOfflineRouteGuard() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const lastToastPath = useRef<string | null>(null);

  useEffect(() => {
    const check = () => {
      if (!isAppOffline()) {
        lastToastPath.current = null;
        return;
      }
      const phrase = offlineConnectPhrase(pathname);
      if (!phrase) return;
      if (lastToastPath.current !== pathname) {
        lastToastPath.current = pathname;
        requireOnline(phrase);
      }
      navigate(offlineFallback(pathname), { replace: true });
    };
    check();
    return subscribeAppOnline(check);
  }, [pathname, navigate]);

  return null;
}
