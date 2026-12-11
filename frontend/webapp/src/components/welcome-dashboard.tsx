import { Link } from "@/lib/spa-nav";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ensureMedimadeSession,
  getMedimadeSessionDisplayName,
  getMedimadeSessionEmail,
  getMedimadeSessionJwt,
  /* Was: isDemoGuestAccount (Sam greeting) — see greetingName().
  isDemoGuestAccount,
  */
  isMedimadeGuestAccount,
  isMedimadeSessionActive,
} from "@/lib/auth-session";
import { isSharedGuestSession, useSharedGuestSession } from "@/lib/shared-guest";
import { GuestWelcomeModal } from "@/components/guest-welcome-modal";
import { useOverviewEntrance } from "@/hooks/use-overview-entrance";
import { useTabScrollRestore } from "@/hooks/use-tab-scroll-restore";
import {
  pullIdeateStoreFromCloud,
  subscribeIdeateCloud,
} from "@/lib/ideate-cloud";
import {
  fetchLibraryMeditationsCached,
  peekLibraryMeditationsCache,
} from "@/lib/library-list-cache";
import { isDemoIdeateDream } from "@/lib/ideate-demo-seed";
import { formatLibraryMeditationDuration } from "@/components/library-meditation-card";
import { PRIMARY_ACCENT_FILL_STYLE } from "@/components/primary-create-button";
/* Was: loose DashboardAffirmationsCard under sections (consciously-home-dashboard → inside Manifest).
import { DashboardAffirmationsCard } from "@/components/plan/daily-affirmations-card";
*/
import { AffirmationsNarrateRow } from "@/components/plan/affirmations-narrate-row";
import { GetSetUpPanel } from "@/components/get-set-up-panel";
import { HomePinsPanel } from "@/components/home-pins-panel";
import { JournalNewTypeSheet } from "@/components/journal-new-type-sheet";
import { CoverImage } from "@/components/cover-image";
/* Was: coloured featured Heal boxes (consciously-home-sections-v2 → overview rows).
import {
  healItemHeroBase,
  healItemHeroGradient,
} from "@/lib/heal-item-colors";
*/
import { HealItemTypeCircle } from "@/components/heal/heal-bits";
import { itemEyebrow } from "@/lib/heal-deeper";
import {
  boardVisionItems,
  visionPickOrder,
} from "@/lib/ideate-vision-board";
import type { JournalWritingType } from "@/lib/journal-storage";
import { useNavigate } from "react-router-dom";
import {
  OverviewHeroCreamSheet,
  OverviewHeroFullBleed,
} from "@/components/overview-hero-fullbleed";
import { MostlySetUpSheet } from "@/components/onboarding/mostly-set-up-sheet";
import { JournalEntryListTitle } from "@/components/journal-prompt-question";
import { SelectChevron } from "@/components/select-chevron";
import { useLibraryPlayer } from "@/components/library-player-provider";
import {
  isDemoJournalEntry,
  isGratitudeEntry,
  journalEntryHasMeaningfulContent,
  loadJournalStoreRaw,
  stripHtmlToText,
  withoutDemoJournalEntries,
  journalEntryHref,
  type JournalEntry,
} from "@/lib/journal-storage";
import {
  fetchJournalStoreRemote,
  type LibraryMeditationItem,
} from "@/lib/medimade-api";
import {
  loadIdeateStore,
  sortSubtasks,
  subtasksForProject,
  todosForSubtask,
  type IdeateStoreV2,
} from "@/lib/plan-ideate-store";
import type { PlanDream } from "@/lib/plan-dreams";
import {
  DailyHabitTracker,
  type TodayDoingStep,
} from "@/components/daily-habit-tracker";
import {
  doingItemsAcrossLifeAreas,
  doingItemsForLifeArea,
} from "@/lib/life-area-doing";
import { timeOfDayGreeting } from "@/lib/time-of-day-greeting";
import { loadIdeateManifestoStore } from "@/lib/ideate-manifesto";
/* Was: values chips on Home Manifest (consciously-home-dashboard — removed).
import { loadIdeateValuesStore } from "@/lib/ideate-values";
*/
import {
  loadIdeateVisionBoardStore,
  type VisionBoardItem,
} from "@/lib/ideate-vision-board";
import { creationPathDisplayLabel } from "@/lib/meditation-creation-provenance";
import { firstNameFromAccount } from "@/lib/manifesto-print";
import {
  pickUnplayedNewMeditation,
  resolveNarratedStoryPlacement,
  isLibraryStoryItem,
} from "@/lib/manifesto-story-placement";
/* Was: DashboardStoryManifestRow dark compact card (consciously-home-dashboard → Listen row).
import { DashboardStoryManifestRow } from "@/components/dashboard-story-slot";
*/
import {
  readFocusSessionPrefs,
  readFocusTasksList,
  /* Was: readSessionsCompletedToday under Focus timer box (home-sections-v2).
  readSessionsCompletedToday,
  */
  writeFocusTasksList,
  type FocusTaskItem,
} from "@/lib/focus-timer-storage";
import { newFocusTaskId, writeIdeateDoneFromFocus } from "@/lib/focus-ideate-link";
import {
  activeHealItems,
  /* Was: currentView for featured Heal card blurb (home-sections-v2).
  currentView,
  */
  loadHealStore,
  type HealItem,
  /* Was: HealStoreV1 for featured card (home-sections-v2).
  type HealStoreV1,
  */
} from "@/lib/heal-store";
/* Was: healTypeLabel on featured Heal cards (home-sections-v2 → itemEyebrow).
import { healTypeLabel } from "@/lib/heal-copy";
*/
import { healItemHref, lifeAreaHref } from "@/lib/entity-href";
import {
  /* Was: lifeAreaCardGradient — light pastel fills (consciously-lifeareas-dark-palette). */
  lifeAreaColorToken,
} from "@/lib/ideate-life-area-colors";
import { lifeAreaIconComponent } from "@/lib/life-area-icons";

const JOURNAL_PREVIEW_LS = "mm_home_journal_show_previews_v1";

/* Was: shared sand tints LIFE_AREA_DASH_TINTS — now per-area colour tokens. */

function greetingName(): string {
  // Shared guest account: never a persona name (consciously-guest-account-v4).
  if (isSharedGuestSession()) return "guest";
  const raw = getMedimadeSessionDisplayName()?.trim();
  if (raw && !/^guest$/i.test(raw)) return raw.split(/\s+/)[0] || raw;
  /* Was: password demo guests are Sam (guest@… is only the login email).
  if (isDemoGuestAccount()) return "Sam";
  */
  if (isMedimadeGuestAccount()) {
    const email = getMedimadeSessionEmail()?.trim() ?? "";
    const local = email.split("@")[0]?.trim();
    if (local) return local;
  }
  return "there";
}

function provenanceLine(m: LibraryMeditationItem): string | null {
  const path = m.creationProvenance?.creationPath;
  if (!path) return null;
  const label = creationPathDisplayLabel(path);
  if (path === "goal") return "made from your goal";
  if (path === "journalReflect") return "made from your journal";
  if (label === "Manifest") return "made from your goal";
  if (label === "Journal") return "made from your journal";
  return null;
}

type TopSlotKind = "unplayed" | "story" | "create";

type LifeAreaProgress = {
  dream: PlanDream;
  goalTitle: string | null;
  /** Explicit Tracker Doing title, if any. */
  doingTitle: string | null;
  done: number;
  total: number;
  subtaskId: string | null;
};

function activeGoalForDream(
  store: IdeateStoreV2,
  dreamId: string,
): {
  goalTitle: string;
  done: number;
  total: number;
  subtaskId: string;
} | null {
  const subs = sortSubtasks(
    subtasksForProject(store, dreamId).filter((s) => s.status !== "done"),
    "updated_desc",
  );
  const goal = subs[0];
  if (!goal) return null;
  const todos = todosForSubtask(store, goal.id);
  const done = todos.filter((t) => t.isChecked).length;
  // Inferred next unchecked todo — not shown on the dashboard anymore:
  // const next = todos.find((t) => !t.isChecked);
  return {
    goalTitle: goal.title.trim() || "Untitled goal",
    done,
    total: todos.length,
    subtaskId: goal.id,
  };
}

function lifeAreaProgressRows(
  store: IdeateStoreV2,
  dreams: PlanDream[],
): LifeAreaProgress[] {
  return dreams.map((dream) => {
    const g = activeGoalForDream(store, dream.id);
    const doing = doingItemsForLifeArea(store, dream.id)[0] ?? null;
    return {
      dream,
      goalTitle: g?.goalTitle ?? null,
      doingTitle: doing?.title.trim() || null,
      done: g?.done ?? 0,
      total: g?.total ?? 0,
      subtaskId: g?.subtaskId ?? null,
    };
  });
}

/*
function focusGoalChip(
  store: IdeateStoreV2,
  dreams: PlanDream[],
): { title: string; href: string; subtaskId: string } | null {
  for (const d of dreams) {
    const g = activeGoalForDream(store, d.id);
    if (g) {
      return {
        title: g.goalTitle,
        href: lifeAreaHref(d),
        subtaskId: g.subtaskId,
      };
    }
  }
  return null;
}
*/

/* Was: waveform on dark READY WHEN YOU ARE box (consciously-home-sections-v2).
function Waveform({ compact = false }: { compact?: boolean }) {
  …
}
*/

/** Signed-in home — personal dashboard. */
function visibleLibraryItems(
  items: LibraryMeditationItem[],
): LibraryMeditationItem[] {
  return items
    .filter((x) => x.catalogued && x.archived !== true && x.isDraft !== true)
    .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
}

export function WelcomeDashboard() {
  const { playItem } = useLibraryPlayer();
  const sharedGuest = useSharedGuestSession();
  const rootRef = useOverviewEntrance("dashboard");
  useTabScrollRestore();
  const [greeting, setGreeting] = useState(() => timeOfDayGreeting());
  const [name, setName] = useState(() => greetingName());
  const [dreams, setDreams] = useState<PlanDream[]>([]);
  const [ideateStore, setIdeateStore] = useState<IdeateStoreV2>(() =>
    loadIdeateStore(),
  );
  const [manifesto, setManifesto] = useState("");
  /* Was: values chips on Home (consciously-home-dashboard).
  const [values, setValues] = useState<string[]>([]);
  */
  const [visionItems, setVisionItems] = useState<VisionBoardItem[]>([]);
  const [journalEntries, setJournalEntries] = useState<JournalEntry[]>([]);
  const [journalTypeSheetOpen, setJournalTypeSheetOpen] = useState(false);
  const navigate = useNavigate();
  const cachedLibrary = peekLibraryMeditationsCache();
  const [meditations, setMeditations] = useState<LibraryMeditationItem[]>(() =>
    cachedLibrary ? visibleLibraryItems(cachedLibrary) : [],
  );
  const [libraryReady, setLibraryReady] = useState(() => cachedLibrary != null);
  const [showJournalPreviews, setShowJournalPreviews] = useState(false);

  useEffect(() => {
    setGreeting(timeOfDayGreeting());
    setName(greetingName());
    try {
      setShowJournalPreviews(
        window.localStorage.getItem(JOURNAL_PREVIEW_LS) === "1",
      );
    } catch {
      /* */
    }
  }, []);

  useEffect(() => {
    const syncIdeate = () => {
      const store = loadIdeateStore();
      const next = store.dreams.filter((d) => !isDemoIdeateDream(d));
      const byUpdated = [...next].sort(
        (a, b) =>
          new Date(b.updatedAt || b.createdAt).getTime() -
          new Date(a.updatedAt || a.createdAt).getTime(),
      );
      setDreams(byUpdated);
      setIdeateStore(store);
      setManifesto(loadIdeateManifestoStore().text.trim());
      /* Was: setValues(loadIdeateValuesStore()…) — Home chips removed. */
      setVisionItems(loadIdeateVisionBoardStore().items);
    };
    syncIdeate();
    const unsub = subscribeIdeateCloud(syncIdeate);
    if (isMedimadeSessionActive()) {
      void pullIdeateStoreFromCloud().finally(syncIdeate);
    }
    window.addEventListener("medimade-session-changed", syncIdeate);
    return () => {
      unsub();
      window.removeEventListener("medimade-session-changed", syncIdeate);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const timers = new Set<ReturnType<typeof setTimeout>>();

    const applyJournal = (entries: JournalEntry[]) => {
      const real = entries
        .filter((e) => !isDemoJournalEntry(e))
        .filter(journalEntryHasMeaningfulContent);
      const sorted = [...real].sort(
        (a, b) =>
          new Date(b.updatedAt || b.createdAt).getTime() -
          new Date(a.updatedAt || a.createdAt).getTime(),
      );
      if (!cancelled) setJournalEntries(sorted);
    };

    const refreshJournal = () => {
      applyJournal(withoutDemoJournalEntries(loadJournalStoreRaw()).entries);
    };

    const scheduleLibraryRetry = () => {
      const t = setTimeout(() => {
        timers.delete(t);
        void refreshLibrary({ isRetry: true });
      }, 400);
      timers.add(t);
    };

    const refreshLibrary = async (opts?: { isRetry?: boolean }) => {
      if (!isMedimadeSessionActive()) {
        if (!cancelled) {
          setMeditations([]);
          setLibraryReady(true);
        }
        return;
      }
      try {
        await ensureMedimadeSession();
        if (cancelled) return;
        if (!getMedimadeSessionJwt()) {
          if (!opts?.isRetry) scheduleLibraryRetry();
          else if (!cancelled) setLibraryReady(true);
          return;
        }
        void fetchJournalStoreRemote()
          .then((remote) => {
            if (remote?.entries) applyJournal(remote.entries);
          })
          .catch(() => {
            /* keep local */
          });
        const items = await fetchLibraryMeditationsCached();
        if (cancelled) return;
        setMeditations(visibleLibraryItems(items));
        setLibraryReady(true);
      } catch {
        if (cancelled) return;
        if (!opts?.isRetry) {
          scheduleLibraryRetry();
          return;
        }
        setMeditations([]);
        setLibraryReady(true);
      }
    };

    refreshJournal();
    void refreshLibrary();

    const onSession = () => {
      refreshJournal();
      void refreshLibrary();
    };
    window.addEventListener("medimade-session-changed", onSession);
    return () => {
      cancelled = true;
      for (const t of timers) clearTimeout(t);
      timers.clear();
      window.removeEventListener("medimade-session-changed", onSession);
    };
  }, []);

  const lifeAreas = useMemo(
    () => lifeAreaProgressRows(ideateStore, dreams),
    [ideateStore, dreams],
  );

  const doingSteps: TodayDoingStep[] = useMemo(
    () =>
      doingItemsAcrossLifeAreas(ideateStore).map(({ item, dream }) => ({
        title: item.title.trim() || "Untitled",
        lifeAreaTitle: dream.title.trim() || "Life area",
        itemId: item.id,
        lifeAreaId: dream.id,
      })),
    [ideateStore],
  );

  const storyPlacement = useMemo(
    () => resolveNarratedStoryPlacement(meditations),
    [meditations],
  );
  /* Was: storyFirstName for DashboardStoryManifestRow.
  const storyFirstName =
    firstNameFromAccount(
      getMedimadeSessionDisplayName(),
      getMedimadeSessionEmail(),
    ) || name;
  */

  const unplayedReady = useMemo(
    () => pickUnplayedNewMeditation(meditations),
    [meditations],
  );

  // Never put the Manifest Story under “Ready when you are” — that label is
  // for a new unplayed meditation only.
  const topSlotKind: TopSlotKind = storyPlacement
    ? unplayedReady &&
      !isLibraryStoryItem(unplayedReady) &&
      unplayedReady.s3Key !== storyPlacement.libraryItem.s3Key
      ? "unplayed"
      : "story"
    : unplayedReady
      ? "unplayed"
      : "create";

  const ready = topSlotKind === "unplayed" ? unplayedReady : null;

  /** Meditation Try line only — story has its own Today check when narrated. */
  const todayTryTitle =
    topSlotKind === "unplayed" && ready
      ? ready.title?.trim() || null
      : null;

  const recentMeditations = meditations
    .filter((m) => !isLibraryStoryItem(m) && m.s3Key !== ready?.s3Key)
    .slice(0, 2);
  const recentJournal = journalEntries.filter((entry) => !isGratitudeEntry(entry)).slice(0, 3);
  /* Was: sand tint map by creation order — cards now use dream.colorId.
  const lifeAreaTint = useMemo(() => { … }, [dreams]);
  */
  /* Was: showManifestStoryRow when story also in Ready slot.
  const showManifestStoryRow =
    Boolean(storyPlacement) && topSlotKind !== "story";
  */

  const visionThumbs = useMemo(
    () => visionPickOrder(boardVisionItems(visionItems)).slice(0, 3),
    [visionItems],
  );

  function playReady() {
    if (!ready) return;
    playItem(ready);
  }

  function playStory() {
    if (!storyPlacement) return;
    playItem(storyPlacement.libraryItem);
  }

  const [todayStats, setTodayStats] = useState({ partialStreak: 0, doneCount: 0, totalCount: 4 });
  const [focusTasks, setFocusTasks] = useState<FocusTaskItem[]>([]);
  const [focusDraft, setFocusDraft] = useState("");
  const [focusAddOpen, setFocusAddOpen] = useState(false);
  /* Was: healStore for featured card “good” blurb (home-sections-v2).
  const [healStore, setHealStore] = useState<HealStoreV1 | null>(null);
  */
  const [healItems, setHealItems] = useState<HealItem[]>([]);

  useEffect(() => {
    setFocusTasks(readFocusTasksList());
    const store = loadHealStore();
    /* setHealStore(store); */
    setHealItems(activeHealItems(store));
  }, []);

  const focusDoneCount = focusTasks.filter((task) => task.done).length;
  const focusTotalCount = focusTasks.length;
  const focusMinutes = readFocusSessionPrefs().focusMinutes;
  /* Was: sessionsToday under the 25:00 timer box (home-sections-v2).
  const sessionsToday = readSessionsCompletedToday();
  */

  function addFocusGoal() {
    const text = focusDraft.trim();
    if (!text) {
      document.getElementById("dashboard-focus-add")?.focus();
      setFocusAddOpen(true);
      return;
    }
    const next = [
      ...focusTasks.filter((task) => !task.done),
      { id: newFocusTaskId(), text, done: false, inSession: true },
      ...focusTasks.filter((task) => task.done),
    ];
    writeFocusTasksList(next);
    setFocusTasks(next);
    setFocusDraft("");
    setFocusAddOpen(false);
  }

  function tickFocusGoal(id: string) {
    const item = focusTasks.find((task) => task.id === id);
    if (!item) return;
    const nextDone = !item.done;
    if (item.ideateKind && item.ideateId) {
      writeIdeateDoneFromFocus(item.ideateKind, item.ideateId, nextDone);
    }
    const next = focusTasks.map((task) =>
      task.id === id ? { ...task, done: nextDone, inSession: false } : task,
    );
    const ordered = [
      ...next.filter((task) => !task.done),
      ...next.filter((task) => task.done),
    ];
    writeFocusTasksList(ordered);
    setFocusTasks(ordered);
  }

  return (
    <div
      ref={rootRef}
      className="overview-entrance welcome-dashboard relative w-full min-w-0"
    >
      {/*
      Was: inset rounded-[22px] hero #0F1B2D inside max-w-6xl padded page
      (consciously-heroes-fullbleed-all → full-bleed #1E232E + paisley fade).
      <section
        data-dash-reveal
        aria-label="Today"
        className="relative flex flex-col gap-2.5 overflow-hidden rounded-[22px] px-5 pb-1.5 pt-4 …"
        style={{ backgroundColor: "#0F1B2D" }}
      >
        <div className="navy-paisley-plate" aria-hidden />
        …
      </section>
      */}
      <OverviewHeroFullBleed
        aria-label="Today"
        contentClassName="flex flex-col gap-2.5 text-[#F3EDE2] md:flex-row md:gap-7 md:pb-7"
      >
        <div className="relative flex min-w-0 flex-[1.2] flex-col justify-center gap-3.5">
          {/* Was: <FitGreeting text={`${greeting}, ${name}.`} /> — guest sees "Welcome, guest." */}
          <FitGreeting
            text={sharedGuest ? "Welcome, guest." : `${greeting}, ${name}.`}
          />
          {/* Reserved 2-line block so cloud manifesto load doesn’t grow the hero. Desktop only. */}
          <div className="hidden min-h-[calc(1.45em*2)] font-display text-[17px] italic leading-[1.45] md:block md:min-h-[calc(1.45em*2)] md:text-[19px]">
            {manifesto ? (
              <p className="line-clamp-2 text-[rgba(243,237,226,0.82)]">
                “{manifesto}”
              </p>
            ) : (
              <Link
                href="/manifest"
                className="line-clamp-2 text-[#D9B87C]"
              >
                Write your manifesto →
              </Link>
            )}
          </div>
          {/* Was: reserved streak band under greeting (consciously-home-streak-row). */}
        </div>
        <div className="relative hidden w-px self-stretch bg-[rgba(243,237,226,0.15)] md:block" />
        <div className="relative h-px bg-[rgba(243,237,226,0.15)] md:hidden" />
        <div className="relative flex min-w-0 flex-1 flex-col justify-center gap-1.5">
          <div className="relative flex items-center justify-between gap-3">
            <span className="text-[11px] font-semibold uppercase tracking-[1.6px] text-[#D9B87C]">
              Today
            </span>
            {todayStats.partialStreak >= 2 ? (
              <span
                className="pointer-events-none absolute left-1/2 top-1/2 inline-flex -translate-x-1/2 -translate-y-1/2 items-center gap-1.5 text-[12.5px] font-semibold text-[#D9B87C]"
                aria-label={`${todayStats.partialStreak}-day streak`}
              >
                <svg width="14" height="14" viewBox="0 0 48 48" aria-hidden>
                  <circle cx="24" cy="24" r="8.2" fill="#D9B87C" />
                  <g stroke="#D9B87C" strokeWidth="2" strokeLinecap="round">
                    <line x1="36.5" y1="24" x2="45" y2="24" />
                    <line x1="32.8" y1="32.8" x2="38.8" y2="38.8" />
                    <line x1="24" y1="36.5" x2="24" y2="45" />
                    <line x1="15.2" y1="32.8" x2="9.2" y2="38.8" />
                    <line x1="11.5" y1="24" x2="3" y2="24" />
                    <line x1="15.2" y1="15.2" x2="9.2" y2="9.2" />
                    <line x1="24" y1="11.5" x2="24" y2="3" />
                    <line x1="32.8" y1="15.2" x2="38.8" y2="9.2" />
                  </g>
                </svg>
                {todayStats.partialStreak}-day streak
              </span>
            ) : null}
            <span className="text-[12.5px] text-[rgba(243,237,226,0.6)]">
              {todayStats.doneCount} of {todayStats.totalCount} done
            </span>
          </div>
          <DailyHabitTracker
            embedded
            onStats={setTodayStats}
            readyMeditationTitle={todayTryTitle}
            onPlayReadyMeditation={topSlotKind === "unplayed" && ready ? playReady : null}
            storyAvailable={Boolean(storyPlacement)}
            storyMinutes={storyPlacement?.minutes ?? null}
            onPlayStory={storyPlacement ? playStory : null}
            doingSteps={doingSteps}
          />
          <HomePinsPanel meditations={meditations} variant="hero" />
        </div>
      </OverviewHeroFullBleed>

      {sharedGuest ? <GuestWelcomeModal /> : null}
      <OverviewHeroCreamSheet>
      {/*
        Commented out (home-hero-pins): cream Pinned card / "+ PIN SOMETHING".
        Pins now live in the Today navy hero above.
        <HomePinsPanel meditations={meditations} variant="cream" />
      */}
      <GetSetUpPanel />
      {/* Shared guest skips onboarding — no "mostly set up" sheet. */}
      {sharedGuest ? null : <MostlySetUpSheet />}

      {/* Order: Meditate → Journal → Manifest → Heal → Focus (consciously-home-dashboard). */}
      <div className="flex flex-col gap-5">
        <DashCard
          label="Meditate"
          action={<OutlineGo href="/meditate/library/creations" label={`Library · ${libraryReady ? meditations.length : "…"}`} short="Open" />}
        >
          {/* Was: dark READY WHEN YOU ARE box + bordered meditation cards
              (consciously-home-sections-v2 → flat divider rows). */}
          {!libraryReady ? (
            <span className="mm-placeholder block h-4 w-40 rounded-md" />
          ) : !ready && meditations.length === 0 ? (
            <p className="text-[14px] text-muted">Your first meditation is one prompt away</p>
          ) : (
            <div className="flex flex-col divide-y divide-border">
              {ready ? (
                <button
                  type="button"
                  onClick={playReady}
                  className="flex w-full cursor-pointer items-center gap-3 py-3 text-left first:pt-0"
                >
                  <span className="relative size-[52px] shrink-0 overflow-hidden rounded-[10px] bg-[linear-gradient(135deg,#E9C890,#7F93AE)]">
                    {ready.coverImageUrl ? (
                      <img src={ready.coverImageUrl} alt="" className="h-full w-full object-cover" />
                    ) : null}
                    <span className="absolute inset-0 flex items-center justify-center">
                      <span className="inline-flex size-[26px] items-center justify-center rounded-full bg-white/90 text-[#0F1B2D]">
                        <PlayMark small />
                      </span>
                    </span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[10.5px] font-semibold uppercase tracking-[1.4px] text-accent-strong">
                      Ready when you are
                    </span>
                    <span className="mt-0.5 block line-clamp-2 font-display text-[16px] leading-tight text-foreground">
                      {ready.title?.trim() || "Untitled"}
                    </span>
                    <span className="mt-0.5 block truncate text-[12px] text-muted">
                      {[
                        ready.speakerName?.trim(),
                        formatLibraryMeditationDuration(ready) !== "—"
                          ? formatLibraryMeditationDuration(ready)
                          : "",
                        provenanceLine(ready),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                </button>
              ) : null}
              {recentMeditations.map((item) => {
                const voice = item.speakerName?.trim();
                const duration = formatLibraryMeditationDuration(item);
                const meta = [voice, duration !== "—" ? duration : ""].filter(Boolean).join(" · ");
                return (
                  <button
                    key={item.s3Key}
                    type="button"
                    onClick={() => playItem(item)}
                    className="flex w-full cursor-pointer items-center gap-3 py-3 text-left"
                  >
                    <span className="relative size-[52px] shrink-0 overflow-hidden rounded-[10px] bg-[linear-gradient(135deg,#E9C890,#7F93AE)]">
                      {item.coverImageUrl ? (
                        <img src={item.coverImageUrl} alt="" className="h-full w-full object-cover" />
                      ) : null}
                      <span className="absolute inset-0 flex items-center justify-center">
                        <span className="inline-flex size-[26px] items-center justify-center rounded-full bg-white/90 text-[#0F1B2D]">
                          <PlayMark small />
                        </span>
                      </span>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block line-clamp-2 font-display text-[16px] leading-tight text-foreground">
                        {item.title?.trim() || "Untitled"}
                      </span>
                      {meta ? (
                        <span className="mt-0.5 block truncate text-[12px] text-muted">{meta}</span>
                      ) : null}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
          <div className="mt-auto flex flex-wrap gap-2 pt-1">
            <MistLink href="/meditate/create">Create meditation</MistLink>
            <Link
              href="/meditate/library/creations"
              className="inline-flex h-[38px] items-center rounded-full border border-border bg-card px-4 text-[14px] font-semibold text-foreground"
            >
              Library
            </Link>
          </div>
        </DashCard>

        <DashCard
          label="Journal"
          action={<OutlineGo href="/journal/entries" label={`All entries · ${journalEntries.length}`} short="Open" />}
        >
          {/* Was: bordered journal entry cards (consciously-home-sections-v2 → flat rows). */}
          {recentJournal.length === 0 ? (
            <p className="text-[14px] text-muted">Write your first entry</p>
          ) : (
            <ul className="flex flex-col divide-y divide-border">
              {recentJournal.map((entry) => {
                const when = journalDateParts(entry.updatedAt || entry.createdAt);
                const excerpt = stripHtmlToText(entry.contentHtml).replace(/\s+/g, " ").trim();
                return (
                  <li key={entry.id}>
                    <Link
                      href={journalEntryHref(entry)}
                      className="flex gap-3 py-3 first:pt-0"
                    >
                      {when ? (
                        <span className="flex w-11 shrink-0 flex-col items-center justify-center rounded-[10px] bg-[#F6EEDD] py-1.5">
                          {/* Was: border border-[#E6D3AE] on date tile (home-sections-v2). */}
                          <span className="font-display text-[20px] leading-none text-foreground">{when.day}</span>
                          <span className="text-[10px] font-semibold uppercase tracking-[1px] text-[#8A6424]">{when.month}</span>
                        </span>
                      ) : null}
                      <span className="min-w-0 flex-1">
                        <JournalEntryListTitle
                          entry={entry}
                          className="block line-clamp-2 text-[14.5px] font-semibold leading-snug text-foreground"
                        />
                        <span className="mt-0.5 block truncate text-[13px] text-muted">
                          {excerpt || "Empty entry"}
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="mt-auto flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={() => setJournalTypeSheetOpen(true)}
              className="inline-flex h-[38px] items-center gap-2 rounded-full border border-[#AFC2DC] px-5 text-[14px] font-semibold text-on-accent"
              style={PRIMARY_ACCENT_FILL_STYLE}
            >
              <PlusMark />
              New entry
            </button>
            <Link
              href="/journal/entries"
              className="inline-flex h-[38px] items-center rounded-full border border-border bg-card px-4 text-[14px] font-semibold text-foreground"
            >
              All entries
            </Link>
          </div>
        </DashCard>

        <DashCard
          label="Manifest"
          action={<OutlineGo href="/manifest" label="Open Manifest" short="Open" />}
        >
          <div className="flex flex-col divide-y divide-border">
            <div className="pb-3">
              <AffirmationsNarrateRow borderless />
            </div>
            <div className="relative flex items-center gap-3 py-3">
              <Link href="/manifest/story" className="absolute inset-0 z-0" aria-label="Your story" />
              <span className="relative z-[1] min-w-0 flex-1 text-[15px] font-semibold text-foreground pointer-events-none">
                Your story
              </span>
              {storyPlacement ? (
                <button
                  type="button"
                  className="accent-fill-gradient relative z-[1] inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-full px-3 text-[13px] font-semibold text-on-accent"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    playStory();
                  }}
                >
                  <PlayMark small />
                  Listen
                </button>
              ) : (
                <span className="relative z-[1] text-[13px] text-muted">Write it</span>
              )}
              <SelectChevron direction="right" className="relative z-[1] shrink-0" />
            </div>
            <div className="flex flex-col gap-3 py-3">
              {visionThumbs.length > 0 ? (
                <div className="grid grid-cols-3 gap-1.5">
                  {visionThumbs.map((item) => (
                    <Link
                      key={item.id}
                      href="/manifest/vision-board"
                      className="relative aspect-square overflow-hidden rounded-[10px]"
                      style={{ background: item.color || "var(--accent-soft)" }}
                    >
                      {item.imageUrl ? (
                        <CoverImage
                          src={item.imageUrl}
                          className="absolute inset-0 h-full w-full"
                        />
                      ) : null}
                    </Link>
                  ))}
                </div>
              ) : null}
              <Link
                href="/manifest/vision-board"
                className="flex items-center gap-2"
              >
                <span className="min-w-0 flex-1 text-[14px] font-semibold text-foreground">
                  Open vision board
                </span>
                <span className="shrink-0 text-[13px] text-muted">
                  {visionItems.length === 1
                    ? "1 picture"
                    : `${visionItems.length} pictures`}
                </span>
                <SelectChevron direction="right" className="shrink-0" />
              </Link>
            </div>
            <div className="flex flex-col gap-1 pt-3">
              {lifeAreas.length === 0 ? (
                <Link href="/manifest?new=1" className="text-[14px] font-medium text-accent-link">
                  Map your life areas →
                </Link>
              ) : (
                lifeAreas.map((row) => {
                  const token = lifeAreaColorToken(row.dream.colorId);
                  const Icon = lifeAreaIconComponent(row.dream.iconId);
                  return (
                    <Link
                      key={row.dream.id}
                      href={lifeAreaHref(row.dream)}
                      className="flex items-center gap-3 rounded-[12px] py-2"
                    >
                      <span
                        className="inline-flex size-9 shrink-0 items-center justify-center rounded-full text-white"
                        style={{ backgroundColor: token.deep }}
                        aria-hidden
                      >
                        <Icon className="size-3.5" strokeWidth={2} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-display text-[17px] text-foreground">
                          {row.dream.title.trim() || "Untitled"}
                        </span>
                        <span className="mt-0.5 block truncate text-[13px] text-muted">
                          {row.doingTitle
                            ? `Doing: ${row.doingTitle}`
                            : "Choose what you're on"}
                        </span>
                      </span>
                      <SelectChevron direction="right" className="shrink-0" />
                    </Link>
                  );
                })
              )}
            </div>
          </div>
          {/* Was: values chips, 0 of 0 tiles, Add a goal / Add to vision board, side-scrollers. */}
        </DashCard>

        <DashCard
          label="Heal"
          action={<OutlineGo href="/heal" label={`What you’re carrying · ${healItems.length}`} short={`Carrying · ${healItems.length}`} />}
        >
          {/* Was: large coloured Heal boxes (consciously-home-sections-v2 →
              overview-style flat rows, max 2). */}
          {healItems.length === 0 ? (
            <p className="text-[14px] text-muted">Nothing here yet. A breakup, a pattern, a thought you can’t shake.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-border">
              {healItems.slice(0, 2).map((item) => (
                <li key={item.id}>
                  <Link href={healItemHref(item)} className="flex flex-col gap-2.5 py-3 first:pt-0">
                    <span className="flex items-start justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-[1.6px] text-accent-strong">
                        {itemEyebrow(item)}
                      </span>
                      <SelectChevron direction="right" className="shrink-0" />
                    </span>
                    <span className="flex items-center gap-3">
                      <HealItemTypeCircle item={item} size={40} iconSize={17} />
                      <span className="min-w-0 flex-1 font-display text-[20px] leading-tight text-foreground">
                        {item.title}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-auto flex flex-wrap gap-2 pt-1">
            <MistLink href="/heal?describe=1">Add something</MistLink>
          </div>
        </DashCard>

        <DashCard
          label="Focus"
          action={<OutlineGo href="/focus" label="Open Focus" short="Open" />}
        >
          {/* Was: 25:00 timer box + always-visible “Add a goal” field
              (consciously-home-sections-v2 → goals header + tick rows + buttons). */}
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-[15px] font-semibold text-foreground">Today&apos;s goals</span>
            <span className="text-[13px] text-muted">
              {focusDoneCount} of {focusTotalCount} done
            </span>
          </div>
          {focusTotalCount === 0 ? (
            <p className="mt-2 text-[14px] text-muted">No goals for today yet</p>
          ) : (
            <ul className="mt-1 flex flex-col divide-y divide-border">
              {focusTasks.map((task) => (
                <li key={task.id} className="flex items-center gap-2.5 py-2.5">
                  <button
                    type="button"
                    aria-label={task.done ? `Untick ${task.text}` : `Tick ${task.text}`}
                    onClick={() => tickFocusGoal(task.id)}
                    className={
                      task.done
                        ? "inline-flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full bg-success text-white"
                        : "inline-flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full border-[1.5px] border-[#E6DDCB] bg-white"
                    }
                  >
                    {task.done ? <CheckMark /> : null}
                  </button>
                  <span
                    className={
                      task.done
                        ? "min-w-0 flex-1 truncate text-[14px] text-muted line-through"
                        : "min-w-0 flex-1 truncate text-[14px] text-foreground"
                    }
                  >
                    {task.text}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {/*
          <div className="flex items-center gap-3 rounded-[14px] border border-[#E6D3AE] bg-[#F6EEDD] px-3.5 py-3">
            <span className="font-display text-[26px] tabular-nums …">{focusMinutes}:00</span>
            …
            <Link href="/focus?autoStart=1">Start</Link>
          </div>
          <form>… always-visible Add a goal field …</form>
          */}
          <div className="mt-auto flex flex-wrap gap-2 pt-2">
            <Link
              href="/focus?autoStart=1"
              className="inline-flex h-[38px] items-center gap-2 rounded-full border border-[#AFC2DC] px-5 text-[14px] font-semibold text-on-accent"
              style={PRIMARY_ACCENT_FILL_STYLE}
            >
              <TimerMark />
              Start {focusMinutes} min focus
            </Link>
            <button
              type="button"
              onClick={() => {
                setFocusAddOpen(true);
                window.requestAnimationFrame(() => {
                  document.getElementById("dashboard-focus-add")?.focus();
                });
              }}
              className="inline-flex h-[38px] cursor-pointer items-center gap-2 rounded-full border border-border bg-card px-4 text-[14px] font-semibold text-foreground"
            >
              <PlusMark />
              Add goal
            </button>
          </div>
          {focusAddOpen ? (
            <form
              className="mt-2 flex flex-wrap items-center gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                addFocusGoal();
              }}
            >
              <input
                id="dashboard-focus-add"
                value={focusDraft}
                onChange={(event) => setFocusDraft(event.target.value)}
                placeholder="Add a goal for today"
                aria-label="Add a goal for today"
                className="h-[38px] min-w-0 flex-1 rounded-full border border-border bg-card px-4 text-base text-foreground outline-none placeholder:text-muted"
              />
              <button
                type="submit"
                className="inline-flex h-[38px] cursor-pointer items-center gap-2 rounded-full border border-[#AFC2DC] px-5 text-[14px] font-semibold text-on-accent"
                style={PRIMARY_ACCENT_FILL_STYLE}
              >
                Add
              </button>
            </form>
          ) : null}
        </DashCard>
      </div>

      {/* Was: <DashboardAffirmationsCard /> — now nested in Manifest. */}
      <JournalNewTypeSheet
        open={journalTypeSheetOpen}
        onClose={() => setJournalTypeSheetOpen(false)}
        onPick={(type: JournalWritingType) => {
          setJournalTypeSheetOpen(false);
          if (type === "gratitude") {
            navigate("/journal/entries?new=1&type=gratitude");
            return;
          }
          if (type === "morning_pages") {
            navigate("/journal/entries?new=1&type=morning_pages");
            return;
          }
          if (type === "thought") {
            navigate("/journal/entries?type=thought");
            return;
          }
          navigate("/journal/entries?new=1");
        }}
      />
      </OverviewHeroCreamSheet>
    </div>
  );
}

const GREETING_MOBILE_MAX_PX = 32;
const GREETING_MOBILE_MIN_PX = 22;

/**
 * Greeting on one line on mobile: shrinks from 32px to a 22px floor to fit the
 * card, and only wraps if it still overflows there. Desktop keeps its 40px.
 */
function FitGreeting({ text }: { text: string }) {
  const ref = useRef<HTMLHeadingElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const mq = window.matchMedia("(max-width: 767.98px)");
    const fit = () => {
      if (!mq.matches) {
        el.style.fontSize = "";
        el.style.whiteSpace = "";
        return;
      }
      el.style.whiteSpace = "nowrap";
      el.style.fontSize = `${GREETING_MOBILE_MAX_PX}px`;
      const available = el.clientWidth;
      const needed = el.scrollWidth;
      if (needed <= available) return;
      const size = Math.floor(((GREETING_MOBILE_MAX_PX * available) / needed) * 2) / 2;
      if (size >= GREETING_MOBILE_MIN_PX) {
        el.style.fontSize = `${size}px`;
        return;
      }
      el.style.fontSize = `${GREETING_MOBILE_MIN_PX}px`;
      el.style.whiteSpace = "normal";
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    mq.addEventListener("change", fit);
    let cancelled = false;
    void document.fonts?.ready.then(() => {
      if (!cancelled) fit();
    });
    return () => {
      cancelled = true;
      ro.disconnect();
      mq.removeEventListener("change", fit);
    };
  }, [text]);

  return (
    <h1
      ref={ref}
      className="min-h-[calc(22px*1.1*1.45)] font-display text-[32px] font-normal leading-[1.1] md:min-h-0 md:text-[40px]"
    >
      {text}
    </h1>
  );
}

/**
 * Horizontal swipe row (mobile). Clipped at the card's inner edge, no scrollbar;
 * "Swipe for more" shows only while the row actually overflows.
 */
function SwipeRow({ className, children }: { className: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [overflows, setOverflows] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () => setOverflows(el.scrollWidth > el.clientWidth + 1);
    const ro = new ResizeObserver(check);
    ro.observe(el);
    const mo = new MutationObserver(check);
    mo.observe(el, { childList: true });
    return () => {
      ro.disconnect();
      mo.disconnect();
    };
  }, []);

  return (
    <>
      <div ref={ref} className={`${className} [scrollbar-width:none] [&::-webkit-scrollbar]:hidden`}>
        {children}
      </div>
      {overflows ? (
        <p className="flex items-center gap-1 text-[11.5px] text-muted md:hidden">
          Swipe for more
          <SelectChevron direction="right" />
        </p>
      ) : null}
    </>
  );
}

function DashCard({
  label,
  action,
  children,
  className = "",
}: {
  label: string;
  action: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      data-dash-reveal
      className={`flex min-w-0 flex-col gap-3 overflow-hidden rounded-[22px] border border-border bg-card p-5 shadow-[0_2px_12px_rgba(15,27,45,0.05)] ${className}`}
    >
      <div className="flex items-center justify-between gap-3">
        <p className="text-[11px] font-semibold uppercase tracking-[1.6px] text-[#8A6424]">{label}</p>
        {action}
      </div>
      {children}
    </section>
  );
}

function OutlineGo({
  href,
  label,
  short,
  plain = false,
}: {
  href: string;
  label: string;
  short?: string;
  plain?: boolean;
}) {
  return (
    <Link href={href} className={`inline-flex items-center gap-1 rounded-full border border-border bg-card font-semibold text-foreground ${plain ? "h-[38px] gap-2 px-4 text-[14px]" : "h-[34px] pl-3.5 pr-2 text-[13px]"}`}>
      {plain ? <PlusMark /> : null}
      {short ? (
        <>
          <span className="md:hidden">{short}</span>
          <span className="hidden md:inline">{label}</span>
        </>
      ) : (
        label
      )}
      {plain ? null : <SelectChevron direction="right" />}
    </Link>
  );
}

function MistLink({ href, children }: { href: string; children: string }) {
  return (
    <Link href={href} className="inline-flex h-[38px] items-center gap-2 rounded-full border border-[#AFC2DC] px-5 text-[14px] font-semibold text-on-accent" style={PRIMARY_ACCENT_FILL_STYLE}>
      <PlusMark />
      {children}
    </Link>
  );
}

function PlusMark() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden>
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

function PlayMark({ small = false }: { small?: boolean }) {
  const size = small ? 11 : 14;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M8 5v14l11-7z" />
    </svg>
  );
}

function CheckMark() {
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M5 12l5 5L20 7" />
    </svg>
  );
}

function TimerMark() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="12" cy="13" r="8" />
      <path d="M12 9v4l2.5 1.5M9 2h6" />
    </svg>
  );
}

/* Was: sun glyph on featured Heal card blurb (consciously-home-sections-v2).
function SunMark() { … }
*/

function journalDateParts(iso: string): { day: string; month: string } | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return {
    day: String(d.getDate()),
    month: d.toLocaleDateString("en-US", { month: "short" }),
  };
}

/* Was: month label on featured Heal cards (consciously-home-sections-v2 → itemEyebrow).
function healSinceMonth(iso: string | null): string {
  …
}
*/

function journalDashChips(entry: JournalEntry): { kind: "Meditation" | "Manifest" | "Heal"; label: string }[] {
  const kinds: ("Meditation" | "Manifest" | "Heal")[] = [];
  const add = (kind: "Meditation" | "Manifest" | "Heal") => {
    if (!kinds.includes(kind)) kinds.push(kind);
  };
  for (const link of entry.links ?? []) {
    if (link.targetType === "meditation") add("Meditation");
    else if (link.targetType === "life_area") add("Manifest");
    else if (link.targetType === "heal_item") add("Heal");
  }
  if (kinds.length === 0 && entry.meditationId) add("Meditation");
  return kinds.slice(0, 2).map((kind) => ({ kind, label: kind }));
}

function JournalKindIcon({ kind }: { kind: "Meditation" | "Manifest" | "Heal" }) {
  const props = {
    width: 11,
    height: 11,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.7,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true as const,
  };
  if (kind === "Manifest") {
    return (
      <svg {...props}>
        <path d="M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z" />
      </svg>
    );
  }
  if (kind === "Heal") {
    return (
      <svg {...props}>
        <path d="M12 20s-7-4.4-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.6-7 10-7 10z" />
      </svg>
    );
  }
  return (
    <svg {...props}>
      <circle cx="12" cy="6" r="2" />
      <path d="M6 20c1-4 3-6 6-6s5 2 6 6M4 14l4-2M20 14l-4-2" />
    </svg>
  );
}
