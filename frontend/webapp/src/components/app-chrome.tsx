"use client";

import { type ReactNode, useCallback, useEffect, useState } from "react";
import { usePathname } from "@/lib/spa-nav";
import { AppSidebar } from "@/components/app-sidebar";
import { AppTopBar } from "@/components/app-top-bar";
import { AppMobileTabBar } from "@/components/app-mobile-tab-bar";
import { AppOfflineBar } from "@/components/app-offline-bar";
import { AppOfflineRouteGuard } from "@/components/app-offline-route-guard";
import { AppPrimaryTabsProvider } from "@/components/app-primary-tabs";
import { AppToastHost } from "@/components/app-toast";
import { GuestUpgradeSheetHost } from "@/components/guest-upgrade-sheet";
import { AssistantChatFab } from "@/components/assistant-chat-fab";
import { MainShell } from "@/components/main-shell";
import {
  appSidebarWidthPx,
  loadAppSidebarCollapsed,
  saveAppSidebarCollapsed,
} from "@/lib/app-nav";
import { hydrateGuestDeviceSeedIfNeeded } from "@/lib/guest-device-seed-hydrate";
import { installAppOnlineListeners } from "@/lib/app-online";
// Was: DemoGuestBanner — guest strip under the header.
import { installJournalSyncBootHooks } from "@/lib/journal-sync";

type Props = {
  children: ReactNode;
};

/**
 * Logged-in SPA chrome: top bar, sidebar, main shell, assistant FAB.
 * Auth gating lives in AppShell — this always renders the app frame.
 */
export function AppChrome({ children }: Props) {
  const pathname = usePathname() || "/";
  const [mobileOpen, setMobileOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() =>
    loadAppSidebarCollapsed(),
  );

  useEffect(() => {
    const sync = () => {
      setSidebarCollapsed(loadAppSidebarCollapsed());
    };
    sync();
    window.addEventListener("medimade-session-changed", sync);
    return () => window.removeEventListener("medimade-session-changed", sync);
  }, []);

  useEffect(() => {
    installAppOnlineListeners();
    installJournalSyncBootHooks();
  }, []);

  useEffect(() => {
    void hydrateGuestDeviceSeedIfNeeded();
    const onSession = () => {
      void hydrateGuestDeviceSeedIfNeeded();
    };
    window.addEventListener("medimade-session-changed", onSession);
    return () => window.removeEventListener("medimade-session-changed", onSession);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    document.documentElement.style.setProperty(
      "--app-sidebar-w",
      `${appSidebarWidthPx(sidebarCollapsed)}px`,
    );
    return () => {
      document.documentElement.style.removeProperty("--app-sidebar-w");
    };
  }, [sidebarCollapsed]);

  const toggleSidebarCollapsed = useCallback(() => {
    setSidebarCollapsed((c) => {
      const next = !c;
      saveAppSidebarCollapsed(next);
      return next;
    });
  }, []);

  const path = pathname.split("?")[0] ?? pathname;
  const onboardingImmersive =
    path === "/onboarding" || path.startsWith("/onboarding/");

  if (onboardingImmersive) {
    return (
      <AppPrimaryTabsProvider>
        <div className="flex h-dvh min-h-0 flex-1 flex-col overflow-hidden bg-[var(--background)]">
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            {children}
          </div>
        </div>
      </AppPrimaryTabsProvider>
    );
  }

  return (
    <AppPrimaryTabsProvider>
      <div className="flex h-dvh min-h-0 flex-1 flex-col overflow-hidden">
        <AppTopBar
          mobileSidebarOpen={mobileOpen}
          onToggleSidebar={() => setMobileOpen((v) => !v)}
          sidebarCollapsed={sidebarCollapsed}
        />
        <div className="flex min-h-0 min-w-0 flex-1">
          {/*
            Desktop spacer matches the fixed sidebar width so main content
            slides with the rail collapse/expand (same 200ms as `.app-sidebar-drawer`).
          */}
          <div
            className="hidden w-[var(--app-sidebar-w,200px)] shrink-0 transition-[width] duration-200 ease-out motion-reduce:transition-none lg:block"
            aria-hidden
          />
          <AppSidebar
            mobileOpen={mobileOpen}
            onCloseMobile={() => setMobileOpen(false)}
            onNavigate={() => setMobileOpen(false)}
            collapsed={sidebarCollapsed}
            onToggleCollapsed={toggleSidebarCollapsed}
          />
          <MainShell layout="app">{children}</MainShell>
        </div>
        <AppMobileTabBar />
        <AppOfflineBar />
        <AppOfflineRouteGuard />
        {/* Mobile floating chat commented out — Chat is a bottom-tab now
            (consciously-focus-into-manifest-chat-coach). Desktop FAB panel stays. */}
        <div className="hidden md:contents">
          <AssistantChatFab />
        </div>
        <AppToastHost />
        {/* Shared guest: sign-up sheet any control can open (consciously-guest-account-v4). */}
        <GuestUpgradeSheetHost />
      </div>
    </AppPrimaryTabsProvider>
  );
}
