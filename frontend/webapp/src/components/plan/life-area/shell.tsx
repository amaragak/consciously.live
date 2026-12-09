import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
/* Was: top-bar CardSegmentTabs / MobileHeaderSubPill track
   (consciously-lifearea-tabs-hero — tabs move under the hero).
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import {
  CardSegmentTabs,
  type CardSegmentTabOption,
} from "@/components/card-segment-tabs";
import {
  MobileHeaderSubPillPortal,
  MobileHeaderSubPillTabs,
} from "@/components/mobile-header-sub-pill";
import { useMinWidth } from "@/hooks/use-min-width";
*/
import { VoiceCheckIn } from "@/components/plan/life-area/checkin";
import { LifeAreaTracker, trackerOpenCount } from "@/components/plan/life-area/tracker";
import { LifeAreaInsights } from "@/components/plan/life-area/insights";
import { areaThoughts } from "@/components/plan/life-area/kit";
import { LifeAreaJournal } from "@/components/plan/life-area/journal";
import {
  ensureMeditationOrigins,
  journalRowsForLifeArea,
  subscribeJournalEntries,
  subscribeMeditationOrigins,
} from "@/lib/journal-links";
import { lifeAreaLastSeen, markLifeAreaSeen } from "@/lib/life-area-visits";
import { LifeAreaOverview } from "@/components/plan/life-area/overview";
import { RaiseSideFrame } from "@/components/plan/raise-ceiling-panel";
import { LifeAreaHeroChrome } from "@/components/plan/life-area-hero";
import type { LifeAreaPageTabOption } from "@/components/plan/life-area-page-tabs";
import { LifeAreaThoughts } from "@/components/plan/life-area/thoughts";
import { LifeAreaWhiteboard } from "@/components/plan/life-area/whiteboard";
import { WhiteboardBackChip } from "@/components/plan/life-area/whiteboard-return";
import { PlanLifeAreaMeditationsPanel } from "@/components/plan/plan-life-area-meditations-panel";
import type { PlanDream } from "@/lib/plan-dreams";
import { listLibraryMeditations } from "@/lib/medimade-api";
import { useMvpFlags } from "@/lib/mvp-flags";
import { lifeAreaHref } from "@/lib/entity-href";
import {
  ensureTracker,
  findTrackerByPathSlug,
  itemsForArea,
  trackerPathSlug,
} from "@/lib/tracker-items";
import { loadIdeateStore } from "@/lib/plan-ideate-store";
import { looksLikeUuid } from "@/lib/readable-url";

const TABS = [
  "overview",
  "tracker",
  "thoughts",
  "insights",
  "journal",
  "meditations",
  "whiteboard",
] as const;

type TabId = (typeof TABS)[number];

const LEGACY: Record<string, TabId> = {
  vision: "overview",
  reflect: "overview",
  steps: "tracker",
  thoughts: "thoughts",
  insights: "insights",
  meditations: "meditations",
  journal: "journal",
  whiteboard: "whiteboard",
  overview: "overview",
  goals: "tracker",
  tracker: "tracker",
};

const TAB_LABEL: Record<TabId, string> = {
  overview: "Overview",
  tracker: "Tracker",
  thoughts: "Thoughts",
  insights: "Insights",
  journal: "Journal",
  meditations: "Meditations",
  whiteboard: "Whiteboard",
};

type Props = {
  dream: PlanDream;
  onPatch: (partial: Partial<PlanDream>) => void;
  onRefresh: () => void;
};

export function LifeAreaShell({
  dream,
  onPatch,
  onRefresh,
}: Props) {
  const navigate = useNavigate();
  const params = useParams();
  const [search] = useSearchParams();
  const [checkIn, setCheckIn] = useState(false);
  const [toast, setToast] = useState<{ text: string; undo: () => void } | null>(
    null,
  );
  const [meditations, setMeditations] = useState(0);
  const [journalCount, setJournalCount] = useState(0);
  const nestedItemParam =
    params.itemSlug || params.itemId || params.goalSlug || params.goalId;
  const tab = resolveTab(
    params.tab,
    params.goalId || params.goalSlug,
    params.itemId || params.itemSlug,
    search.get("tab"),
  );
  const mvp = useMvpFlags();
  const tabs = TABS.filter((id) => {
    if (id === "insights") return mvp.manifestInsights;
    if (id === "whiteboard") return mvp.whiteboard;
    return true;
  });
  const nestedRaw = nestedItemParam
    ? decodeURIComponent(String(nestedItemParam))
    : null;
  const resolvedTracker = nestedRaw
    ? findTrackerByPathSlug(
        itemsForArea(ensureTracker(loadIdeateStore()), dream.id),
        nestedRaw,
      )
    : null;
  const itemId = resolvedTracker?.id ?? null;
  const base = lifeAreaHref(dream);

  useEffect(() => {
    if (!resolvedTracker || !nestedRaw) return;
    const canonical = trackerPathSlug(resolvedTracker);
    if (
      nestedRaw !== canonical &&
      (looksLikeUuid(nestedRaw) ||
        nestedRaw.startsWith("item_") ||
        nestedRaw.startsWith("todo_") ||
        nestedRaw === resolvedTracker.id)
    ) {
      navigate(
        lifeAreaHref(
          dream,
          `tracker/${encodeURIComponent(canonical)}`,
        ),
        { replace: true },
      );
    }
  }, [dream, navigate, nestedRaw, resolvedTracker]);

  useEffect(() => {
    const legacy = search.get("tab");
    if (legacy && !params.tab && !nestedItemParam) {
      const next = LEGACY[legacy] ?? "overview";
      const hidden =
        (next === "insights" && !mvp.manifestInsights) ||
        (next === "whiteboard" && !mvp.whiteboard);
      navigate(hidden || next === "overview" ? base : `${base}/${next}`, {
        replace: true,
      });
    }
  }, [
    base,
    mvp.manifestInsights,
    mvp.whiteboard,
    navigate,
    nestedItemParam,
    params.tab,
    search,
  ]);

  useEffect(() => {
    if (params.tab === "goals") {
      navigate(`${base}/tracker`, { replace: true });
      return;
    }
    if (params.goalId || params.goalSlug) {
      const gid = String(params.goalId || params.goalSlug);
      const hit = findTrackerByPathSlug(
        itemsForArea(ensureTracker(loadIdeateStore()), dream.id),
        gid,
      );
      const slug = hit ? trackerPathSlug(hit) : gid;
      navigate(`${base}/tracker/${encodeURIComponent(slug)}`, { replace: true });
    }
  }, [base, dream.id, navigate, params.goalId, params.goalSlug, params.tab]);

  useEffect(() => {
    if (tab === "insights" && !mvp.manifestInsights) {
      navigate(base, { replace: true });
    } else if (tab === "whiteboard" && !mvp.whiteboard) {
      navigate(base, { replace: true });
    }
  }, [base, mvp.manifestInsights, mvp.whiteboard, navigate, tab]);

  useEffect(() => {
    let cancel = false;
    void listLibraryMeditations()
      .then((items) => {
        if (cancel) return;
        setMeditations(
          items.filter(
            (m) => !m.archived && !m.isDraft && m.lifeAreaId === dream.id,
          ).length,
        );
      })
      .catch(() => setMeditations(0));
    return () => {
      cancel = true;
    };
  }, [dream.id]);

  useEffect(() => {
    const sync = () => setJournalCount(journalRowsForLifeArea(dream.id).length);
    sync();
    const stopEntries = subscribeJournalEntries(sync);
    const stopOrigins = subscribeMeditationOrigins(sync);
    void ensureMeditationOrigins().then(sync);
    return () => {
      stopEntries();
      stopOrigins();
    };
  }, [dream.id]);

  const thoughtsSeen = lifeAreaLastSeen(dream.id, "thoughts");
  const insightsSeen = lifeAreaLastSeen(dream.id, "insights");
  const thoughtFeed = thoughtTimes(dream);
  const thoughtFresh =
    tab === "thoughts" || !thoughtsSeen
      ? 0
      : thoughtFeed.filter((at) => at > thoughtsSeen).length;
  const openItems = trackerOpenCount(dream.id);
  const latestInsight = (dream.insights ?? [])[0];
  const insightNew =
    tab !== "insights" &&
    ((latestInsight &&
      (!insightsSeen || latestInsight.createdAt > insightsSeen)) ||
      areaThoughts(dream).some(
        (row) =>
          (row.kind === "hard_blocker" || row.kind === "resistance") &&
          (!insightsSeen || row.createdAt > insightsSeen),
      ));

  useEffect(() => {
    if (tab === "thoughts") markLifeAreaSeen(dream.id, "thoughts");
    if (tab === "insights") markLifeAreaSeen(dream.id, "insights");
  }, [dream.id, tab]);

  function go(next: TabId) {
    navigate(next === "overview" ? base : `${base}/${next}`);
  }

  const tabOptions = useMemo((): LifeAreaPageTabOption<TabId>[] => {
    return tabs.map((id) => {
      let count: string | number | null = null;
      if (id === "tracker" && openItems > 0) count = openItems;
      else if (id === "thoughts") {
        if (thoughtFresh > 0) count = `+${thoughtFresh}`;
        else if (thoughtFeed.length > 0) count = thoughtFeed.length;
      } else if (id === "insights" && insightNew) count = "new";
      else if (id === "meditations" && meditations > 0) count = meditations;
      else if (id === "journal" && journalCount > 0) count = journalCount;
      return { id, label: TAB_LABEL[id], count };
    });
  }, [
    tabs,
    openItems,
    thoughtFresh,
    thoughtFeed.length,
    insightNew,
    meditations,
    journalCount,
  ]);

    return (
    // Was: pb-28 for tab clearance — MainShell in-flow spacer owns that now.
    <RaiseSideFrame className="min-h-[100dvh] bg-background pb-4 sm:pb-10">
      <LifeAreaHeroChrome
        dream={dream}
        onPatch={onPatch}
        tab={tab}
        isOverview={tab === "overview"}
        tabOptions={tabOptions}
        onSelectTab={go}
      />
      <div className="mx-auto w-full min-w-0 max-w-6xl px-4 pt-4 sm:px-6">
        {mvp.whiteboard && search.get("wb") === "1" && tab !== "whiteboard" ? (
          <WhiteboardBackChip areaId={dream.id} />
        ) : null}
        {tab === "overview" ? (
          <LifeAreaOverview
            dream={dream}
            onPatch={onPatch}
            onRefresh={onRefresh}
            onCheckIn={() => setCheckIn(true)}
          />
        ) : null}
        {tab === "tracker" ? (
          <LifeAreaTracker dream={dream} itemId={itemId} onRefresh={onRefresh} />
        ) : null}
        {tab === "thoughts" ? (
          <LifeAreaThoughts
            dream={dream}
            onPatch={onPatch}
            onRefresh={onRefresh}
          />
        ) : null}
        {tab === "insights" && mvp.manifestInsights ? (
          <LifeAreaInsights
            dream={dream}
            onPatch={onPatch}
            onRefresh={onRefresh}
            onCheckIn={() => setCheckIn(true)}
          />
        ) : null}
        {tab === "journal" ? <LifeAreaJournal dream={dream} /> : null}
        {tab === "meditations" ? (
          <PlanLifeAreaMeditationsPanel
            lifeAreaId={dream.id}
            lifeAreaTitle={dream.title}
          />
        ) : null}
        {tab === "whiteboard" && mvp.whiteboard ? (
          <LifeAreaWhiteboard
            dream={dream}
            onPatch={onPatch}
            onRefresh={onRefresh}
          />
        ) : null}
      </div>
      {checkIn ? (
        <VoiceCheckIn
          dream={dream}
          onClose={() => setCheckIn(false)}
          onPatch={onPatch}
          onRefresh={onRefresh}
          onFilled={(text, undo) => setToast({ text, undo })}
        />
      ) : null}
      {toast ? (
        <div className="fixed bottom-24 left-1/2 z-[170] flex -translate-x-1/2 items-center gap-3 rounded-full bg-foreground px-4 py-2 text-sm text-background">
          <span>{toast.text}</span>
          <button type="button" className="font-semibold" onClick={() => setToast(null)}>
            See what changed
          </button>
          <button
            type="button"
            className="font-semibold"
            onClick={() => {
              toast.undo();
              setToast(null);
            }}
          >
            Undo
          </button>
        </div>
      ) : null}
    </RaiseSideFrame>
  );
}

/*
 * Was: LifeAreaTabTrack — top-bar MobileHeaderSubPill / CardSegmentTabs
 * (consciously-lifearea-tabs-hero). See git history for the full component.
 */

function thoughtTimes(dream: import("@/lib/plan-dreams").PlanDream): string[] {
  return areaThoughts(dream).map((row) => row.createdAt);
}

function resolveTab(
  pathTab: string | undefined,
  goalId: string | undefined,
  itemId: string | undefined,
  queryTab: string | null,
): TabId {
  if (itemId || goalId) return "tracker";
  if (pathTab === "goals") return "tracker";
  if (pathTab && (TABS as readonly string[]).includes(pathTab)) {
    return pathTab as TabId;
  }
  if (queryTab && LEGACY[queryTab]) return LEGACY[queryTab]!;
  return "overview";
}
