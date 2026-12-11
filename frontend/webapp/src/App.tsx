import { lazy, Suspense, type ReactNode } from "react";
import { useSharedGuestSession } from "./lib/shared-guest";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AdminAiCostsPanel } from "./components/admin-ai-costs-panel";
import { AdminGuestAccountsPanel } from "./components/admin-guest-accounts-panel";
import { AdminUsersPanel } from "./components/admin-users-panel";
import { AdminHealCheckPanel } from "./components/admin-heal-check-panel";
import { AdminCompositionCoversPanel } from "./components/admin-composition-covers-panel";
import { AdminAnalyticsPanel } from "./components/admin-analytics-panel";
import { AdminReadPanel } from "./components/admin-blog-panel";
import { AdminListenPanel } from "./components/admin-listen-panel";
import { AdminGuidesPanel } from "./components/admin-guides-panel";
import { AdminWaitlistPanel } from "./components/admin-waitlist-panel";
import { AdminEmailPanel } from "./components/admin-email-panel";
import { AdminDevUiPanel } from "./components/admin-dev-ui-panel";
import { AdminPrepromptsPanel } from "./components/admin-preprompts-panel";
import { AdminJournalThemesPanel } from "./components/admin-journal-themes-panel";
import { AdminLibraryCategoriesPanel } from "./components/admin-library-categories-panel";
import { AdminProgramsPanel } from "./components/admin-programs-panel";
import { AdminScriptLabPanel } from "./components/admin-script-lab-panel";
import { AdminSoundsPanel } from "./components/admin-sounds-panel";
import { AdminStressTestPanel } from "./components/admin-stress-test-panel";
import { AdminVoicePanel } from "./components/admin-voice-panel";
import { AdminVoiceCalibrationList } from "./components/admin-voice-calibration-list";
// import { AdminVoiceDetail } from "./components/admin-voice-detail";
import { AdminDeliveryProfiles } from "./components/admin-delivery-profiles";
import { AdminStylesPanel } from "./components/admin-styles-panel";
import { AdminVoiceFxPanel } from "./components/admin-voice-fx-panel";
import { MixerSoundsStudio } from "./components/mixer-sounds-studio";
import { AppShell } from "./shell/app-shell";
import { AdminLayout } from "./pages/admin-layout";
import { ChatPage } from "./pages/chat-page";
import { CreatePage } from "./pages/create-page";
import { FocusPage } from "./pages/focus-page";
import { FocusHistoryPage } from "./pages/focus-history-page";
import { FocusInsightsPage } from "./pages/focus-insights-page";
import { migrateLegacyFocusPath } from "./lib/focus-paths";
import {
  HealHomePage,
  HealItemPage,
  HealLetterPage,
  HealNewPage,
  HealResolvedPage,
  HealRestedPage,
  HealSupportPage,
} from "./pages/heal-page";
import { HomePage } from "./pages/home-page";
import { OnboardingPage } from "./pages/onboarding-page";
import { JournalPage } from "./pages/journal-page";
import { LibraryPage } from "./pages/library-page";
import { ManifestGoalPage } from "./pages/manifest-goal-page";
import {
  ManifestHomePage,
  ManifestPosterPage,
  ManifestStoryPage,
} from "./pages/manifest-home-page";
import { ManifestInsightsPage } from "./pages/manifest-insights-page";
import { ManifestQuestionsPage } from "./pages/manifest-questions-page";
import { ManifestTrackerPage } from "./pages/manifest-tracker-page";
import { ManifestVisionBoardPage } from "./pages/manifest-vision-board-page";
import { ManifestFoundationsPage } from "./pages/manifest-foundations-page";
import { ManifestAffirmationsPage } from "./pages/manifest-affirmations-page";
import { ManifestAffirmationsKeptPage } from "./pages/manifest-affirmations-kept-page";
import { ManifestSayPositivelyPage } from "./pages/manifest-say-positively-page";
import { ManifestWordsPage } from "./pages/manifest-words-page";
import { JournalOverviewPage } from "./pages/journal-overview-page";
import { JournalImportPage } from "./pages/journal-import-page";
import {
  HealGuideArticlePage,
  HealGuidesIndexPage,
  JournalGuideArticlePage,
  JournalGuidesIndexPage,
  ManifestGuideArticlePage,
  ManifestGuidesIndexPage,
  MeditateGuideArticlePage,
  MeditateGuidesIndexPage,
} from "./pages/meditate-guides-page";
import { MeditateOverviewPage } from "./pages/meditate-overview-page";
import { SchedulePage } from "./pages/schedule-page";
import { NotificationsPage } from "./pages/notifications-page";
import { SettingsPage } from "./pages/settings-page";
import { PricingPage } from "./pages/pricing-page";
import { PricingSuccessPage } from "./pages/pricing-success-page";
import { SoundsPage } from "./pages/sounds-page";
import { LoggedOutShell } from "./shell/logged-out-shell";
import { CognitoCallbackPage } from "./pages/cognito-callback-page";
import AuthVerifyPage from "./pages/auth-verify-page";
import AuthCompleteProfilePage from "./pages/auth-complete-profile-page";
import GuestCreateAccountPage from "./pages/guest-create-account-page";
import { NATIVE_DEV_TOOLS_ENABLED } from "./lib/native/native-bridge";

/** Dev / internal builds only — production drops the route and its chunk. */
const DevAudioPage = NATIVE_DEV_TOOLS_ENABLED
  ? lazy(() => import("./pages/dev-audio-page"))
  : null;

/** `/journal/my…` → `/journal/entries|gratitudes|insights…` */
function LegacyJournalMyRedirect() {
  const { pathname, search, hash } = useLocation();
  const rest = pathname.replace(/^\/journal\/my\/?/, "");
  let to = "/journal/entries";
  if (rest === "gratitudes" || rest.startsWith("gratitudes/")) {
    to = `/journal/${rest}`;
  } else if (rest === "insights" || rest.startsWith("insights/")) {
    to = `/journal/${rest}`;
  } else if (rest) {
    to = `/journal/entries/${rest}`;
  }
  return <Navigate to={`${to}${search}${hash}`} replace />;
}

/** `/chat/my…` → `/chat…` */
function LegacyChatMyRedirect() {
  const { pathname, search, hash } = useLocation();
  const rest = pathname.replace(/^\/chat\/my\/?/, "");
  const to = rest ? `/chat/${rest}` : "/chat";
  return <Navigate to={`${to}${search}${hash}`} replace />;
}

/** Old `/focus…` → `/manifest/focus…` (keep query: autoStart, minutes, …). */
function LegacyFocusRedirect() {
  const { pathname, search, hash } = useLocation();
  const to =
    migrateLegacyFocusPath(pathname) ?? "/manifest/focus";
  return <Navigate to={`${to}${search}${hash}`} replace />;
}

/**
 * Shared guest (guest@ / guestNN) can't reach Settings or account screens
 * (consciously-guest-no-settings-v2). Real accounts and guest-source pass through.
 */
function GuestSettingsGuard({ children }: { children: ReactNode }) {
  const sharedGuest = useSharedGuestSession();
  if (sharedGuest) return <Navigate to="/" replace />;
  return <>{children}</>;
}

export function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<HomePage />} />
        <Route path="create-account" element={<GuestCreateAccountPage />} />
        <Route path="onboarding" element={<OnboardingPage />} />
        <Route path="heal" element={<HealHomePage />} />
        <Route path="heal/new" element={<HealNewPage />} />
        <Route path="heal/rested" element={<HealRestedPage />} />
        <Route path="heal/resolved" element={<HealResolvedPage />} />
        <Route path="heal/support" element={<HealSupportPage />} />
        <Route path="heal/guides" element={<HealGuidesIndexPage />} />
        <Route path="heal/guides/:slug" element={<HealGuideArticlePage />} />
        <Route path="heal/:itemSlug/letter" element={<HealLetterPage />} />
        <Route path="heal/:itemSlug/letter/:entrySlug" element={<HealLetterPage />} />
        <Route path="heal/:itemSlug" element={<HealItemPage />} />
        {/* Legacy top-level Focus → Manifest › Focus */}
        <Route path="focus/*" element={<LegacyFocusRedirect />} />
        <Route path="focus" element={<LegacyFocusRedirect />} />
        <Route path="journal">
          <Route index element={<JournalOverviewPage />} />
          <Route path="guides" element={<JournalGuidesIndexPage />} />
          <Route path="guides/:slug" element={<JournalGuideArticlePage />} />
          <Route path="import" element={<JournalImportPage />} />
          <Route path="entries" element={<JournalPage />} />
          {/* Legacy UUID paths → readable slugs (handled inside JournalPage). */}
          <Route path="entries/:entrySlug" element={<JournalPage />} />
          <Route path="gratitudes" element={<JournalPage />} />
          <Route path="gratitudes/all" element={<JournalPage />} />
          <Route path="gratitudes/:entrySlug" element={<JournalPage />} />
          <Route path="gratitude" element={<JournalPage />} />
          <Route path="gratitude/all" element={<JournalPage />} />
          <Route path="gratitude/:entrySlug" element={<JournalPage />} />
          <Route path="insights/*" element={<JournalPage />} />
          {/* Legacy `/journal/my/*` */}
          <Route path="my/*" element={<LegacyJournalMyRedirect />} />
          {/* Readable entry: `/journal/2026-10-29-morning-pages` */}
          <Route path=":entrySlug" element={<JournalPage />} />
        </Route>
        {/* Legacy `/chat/my/*` before `/chat/*` so RR ranks the old prefix. */}
        <Route path="chat/my/*" element={<LegacyChatMyRedirect />} />
        <Route path="chat/*" element={<ChatPage />} />
        <Route path="manifest" element={<ManifestHomePage />} />
        <Route path="manifest/story" element={<ManifestStoryPage />} />
        <Route path="manifest/poster" element={<ManifestPosterPage />} />
        <Route path="manifest/guides" element={<ManifestGuidesIndexPage />} />
        <Route
          path="manifest/guides/:slug"
          element={<ManifestGuideArticlePage />}
        />
        <Route
          path="manifest/vision-board"
          element={<ManifestVisionBoardPage />}
        />
        <Route path="manifest/tracker" element={<ManifestTrackerPage />} />
        {/* Focus under Manifest — before `:areaSlug` so "focus" is not a life area. */}
        <Route path="manifest/focus" element={<FocusPage />} />
        <Route path="manifest/focus/history" element={<FocusHistoryPage />} />
        <Route path="manifest/focus/insights" element={<FocusInsightsPage />} />
        <Route path="manifest/insights" element={<ManifestInsightsPage />} />
        <Route
          path="manifest/foundations"
          element={<ManifestFoundationsPage />}
        />
        <Route
          path="manifest/affirmations/kept"
          element={<ManifestAffirmationsKeptPage />}
        />
        <Route
          path="manifest/affirmations"
          element={<ManifestAffirmationsPage />}
        />
        <Route path="manifest/words" element={<ManifestWordsPage />} />
        <Route path="manifest/questions" element={<ManifestQuestionsPage />} />
        {/* Before `:areaSlug` so this review page is not treated as a life area. */}
        <Route
          path="manifest/say-positively"
          element={<ManifestSayPositivelyPage />}
        />
        {/* Legacy `/manifest/my/*` */}
        <Route path="manifest/my" element={<Navigate to="/manifest" replace />} />
        <Route
          path="manifest/my/vision-board"
          element={<Navigate to="/manifest/vision-board" replace />}
        />
        <Route
          path="manifest/my/insights"
          element={<Navigate to="/manifest/insights" replace />}
        />
        {/* Legacy UUID life-area paths — page redirects to `/manifest/<slug>`. */}
        <Route path="manifest/goal/:id" element={<ManifestGoalPage />} />
        <Route path="manifest/goal/:id/goals/:goalId" element={<ManifestGoalPage />} />
        <Route path="manifest/goal/:id/tracker/:itemId" element={<ManifestGoalPage />} />
        <Route path="manifest/goal/:id/:tab" element={<ManifestGoalPage />} />
        {/* Readable: `/manifest/career`, `/manifest/career/tracker/...` */}
        <Route path="manifest/:areaSlug" element={<ManifestGoalPage />} />
        <Route path="manifest/:areaSlug/goals/:goalSlug" element={<ManifestGoalPage />} />
        <Route path="manifest/:areaSlug/tracker/:itemSlug" element={<ManifestGoalPage />} />
        <Route path="manifest/:areaSlug/:tab" element={<ManifestGoalPage />} />
        <Route path="meditate">
          <Route index element={<MeditateOverviewPage />} />
          <Route path="guides" element={<MeditateGuidesIndexPage />} />
          <Route path="guides/:slug" element={<MeditateGuideArticlePage />} />
          <Route path="create" element={<CreatePage />} />
          <Route path="create/*" element={<CreatePage />} />
          <Route
            path="library"
            element={<Navigate to="/meditate/library/creations" replace />}
          />
          <Route path="library/*" element={<LibraryPage />} />
          <Route path="sounds/*" element={<SoundsPage />} />
        </Route>
        <Route path="create" element={<Navigate to="/meditate/create" replace />} />
        <Route
          path="library"
          element={<Navigate to="/meditate/library/creations" replace />}
        />
        <Route path="notifications" element={<NotificationsPage />} />
        {/* Was: <SettingsPage /> unguarded — shared guests now redirect Home. */}
        <Route
          path="settings"
          element={
            <GuestSettingsGuard>
              <SettingsPage />
            </GuestSettingsGuard>
          }
        />
        <Route
          path="settings/:section"
          element={
            <GuestSettingsGuard>
              <SettingsPage />
            </GuestSettingsGuard>
          }
        />
        {/* Unknown settings subpaths → Account (avoid catch-all → home). */}
        <Route
          path="settings/*"
          element={
            <GuestSettingsGuard>
              <Navigate to="/settings/account" replace />
            </GuestSettingsGuard>
          }
        />
        {/* /account* has no route — the catch-all below sends it Home. */}
        <Route path="pricing" element={<PricingPage />} />
        <Route path="pricing/success" element={<PricingSuccessPage />} />
        <Route path="pro" element={<Navigate to="/pricing" replace />} />
        <Route path="schedule" element={<SchedulePage />} />
        <Route path="admin" element={<AdminLayout />}>
          <Route index element={<Navigate to="sounds" replace />} />
          <Route path="sounds" element={<AdminSoundsPanel />} />
          <Route
            path="sound-mixes"
            element={<MixerSoundsStudio variant="admin" />}
          />
          <Route path="voice" element={<AdminVoiceCalibrationList />} />
          <Route path="voice/catalogue" element={<AdminVoicePanel />} />
          {/* <Route path="voice/:modelId" element={<AdminVoiceDetail />} /> */}
          <Route path="delivery" element={<AdminDeliveryProfiles />} />
          <Route path="styles" element={<AdminStylesPanel />} />
          <Route path="fx" element={<AdminVoiceFxPanel />} />
          <Route path="programs" element={<AdminProgramsPanel />} />
          <Route path="blog" element={<AdminReadPanel />} />
          <Route path="read" element={<AdminReadPanel />} />
          <Route path="listen" element={<AdminListenPanel />} />
          <Route path="guides" element={<AdminGuidesPanel />} />
          <Route path="waitlist" element={<AdminWaitlistPanel />} />
          <Route path="email" element={<AdminEmailPanel />} />
          <Route path="analytics" element={<AdminAnalyticsPanel />} />
          <Route path="ai-costs" element={<AdminAiCostsPanel />} />
          <Route path="users" element={<AdminUsersPanel />} />
          <Route path="guest-accounts" element={<AdminGuestAccountsPanel />} />
          <Route path="script-lab" element={<AdminScriptLabPanel />} />
          <Route path="stress-test" element={<AdminStressTestPanel />} />
          <Route path="heal-check" element={<AdminHealCheckPanel />} />
          <Route path="dev-ui" element={<AdminDevUiPanel />} />
          <Route path="preprompts" element={<AdminPrepromptsPanel />} />
          <Route path="preprompts/:entryId" element={<AdminPrepromptsPanel />} />
          <Route path="journal-themes" element={<AdminJournalThemesPanel />} />
          <Route
            path="category-images"
            element={<AdminLibraryCategoriesPanel />}
          />
          <Route
            path="composition-covers"
            element={<AdminCompositionCoversPanel />}
          />
        </Route>
      </Route>
      <Route path="login" element={<LoggedOutShell />} />
      <Route path="auth/cognito/callback" element={<CognitoCallbackPage />} />
      <Route path="auth/verify" element={<AuthVerifyPage />} />
      <Route path="auth/complete-profile" element={<AuthCompleteProfilePage />} />
      {DevAudioPage ? (
        <Route
          path="dev/audio"
          element={
            <Suspense fallback={null}>
              <DevAudioPage />
            </Suspense>
          }
        />
      ) : null}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
