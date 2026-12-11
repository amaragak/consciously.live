import { guestBlocks } from "@/lib/shared-guest";
import { Link, useNavigate } from "react-router-dom";
import { useMvpFlags } from "@/lib/mvp-flags";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { IconEye, IconSparkles, IconWind } from "@tabler/icons-react";
import { ChevronRight, Plus } from "lucide-react";
/* Was: DailyAffirmationsCard on overview (consciously-affirmations-page).
import { DailyAffirmationsCard } from "@/components/plan/daily-affirmations-card";
*/
import { AffirmationsNarrateRow } from "@/components/plan/affirmations-narrate-row";
import { ManifestNextStepRow } from "@/components/plan/manifest-next-step-row";
import { ManifestSayPositivelyRow } from "@/components/plan/manifest-say-positively-row";
import { SayPositivelySuggestion } from "@/components/say-positively-suggestion";
/* Was: LifeAreaCard grid on Manifest overview (consciously-manifest-hero-order).
import { LifeAreaCard } from "@/components/plan/life-area-card";
*/
import { LifeAreaColorPicker } from "@/components/plan/life-area-color-picker";
import {
  nextLifeAreaColorId,
  type LifeAreaColorId,
} from "@/lib/ideate-life-area-colors";
import {
  ManifestLifeAreaOverviewRow,
  ManifestMobileHero,
  ManifestMobileLifeAreas,
  // ManifestMobileNextStep — overview no longer shows Next step (life area keeps it).
  ManifestMobileVisionBoard,
  type ManifestMobileLifeArea,
} from "@/components/plan/manifest-mobile-overview";
import { ManifestFoundationsRow } from "@/components/plan/manifest-foundations-row";
/* Commented out (manifest-foundations): accordion replaced by Foundations row.
import { ManifestMobileFoundations } from "@/components/plan/manifest-mobile-foundations";
*/
import { ManifestoFoundations } from "@/components/plan/manifesto-foundations";
import { SelectChevron } from "@/components/select-chevron";
import { ManifestoHeroBento } from "@/components/plan/manifesto-hero-bento";
import { useMinWidth } from "@/hooks/use-min-width";
import {
  finishOverviewEntrance,
  useOverviewEntrance,
} from "@/hooks/use-overview-entrance";
import {
  LIGHT_ACCENT_BORDER,
  MANIFESTO_EYEBROW_CLASS,
  // Was: ManifestoHeaderAction on life areas (consciously-manifest-hero-order → All ›).
  // ManifestoHeaderAction,
  ManifestoHeaderLink,
  ManifestoSectionHeader,
} from "@/components/plan/manifesto-section";
import { MeditateGuidesGrid } from "@/components/meditate-guide-cards";
import { useGuides } from "@/content/guides";
import {
  createPlanDream,
  dreamExcerpt,
  loadPlanDreamsStore,
  MAX_LIFE_AREAS,
  savePlanDreamsStore,
  upsertPlanDream,
  type PlanDream,
} from "@/lib/plan-dreams";
import { PlanResistanceThreadBanner } from "@/components/plan/plan-resistance-thread-banner";
import { consumeSuggestLifeAreaDraft } from "@/lib/assistant-chat-handoff";
import { loadIdeateStore } from "@/lib/plan-ideate-store";
import { globalResistanceThreads } from "@/lib/plan-resistance-threads";
import {
  loadIdeateVisionBoardStore,
  saveIdeateVisionBoardStore,
  setVisionItemFavourite,
  type VisionBoardItem,
} from "@/lib/ideate-vision-board";
import { maybeSeedManifestoMountainPicture } from "@/lib/story-default-hero";
import {
  getVisionMedia,
  visionMediaToObjectUrl,
} from "@/lib/ideate-vision-media";
import { subscribeVisionFrames } from "@/lib/vision-image-jobs";
import {
  loadIdeateReflectionQuestionsStore,
  saveIdeateReflectionQuestionsStore,
  type IdeateReflectionQuestion,
} from "@/lib/ideate-reflection-questions";
import {
  loadIdeateValuesStore,
  saveIdeateValuesStore,
  type IdeateValue,
} from "@/lib/ideate-values";
import {
  loadIdeateQuotesStore,
  saveIdeateQuotesStore,
  type IdeateQuote,
} from "@/lib/ideate-quotes";
import {
  type LibraryMeditationItem,
} from "@/lib/medimade-api";
import {
  fetchLibraryMeditationsCached,
  peekLibraryMeditationsCache,
} from "@/lib/library-list-cache";
import { useTabScrollRestore } from "@/hooks/use-tab-scroll-restore";
import {
  ensureMedimadeSession,
  getMedimadeSessionJwt,
  isMedimadeSessionActive,
} from "@/lib/auth-session";
import { loadManifestoStoryStore } from "@/lib/manifesto-story";
import { ManifestoFocusCard } from "@/components/plan/manifesto-focus-card";
import {
  // Was: ManifestOverviewStoryCard standalone (consciously-manifest-hero-order → hero).
  // ManifestOverviewStoryCard,
  resolveManifestStoryCardModel,
} from "@/components/plan/manifest-overview-story-card";
import {
  lastActivityMs,
  lifeAreaActivityMeta,
  lifeAreaHref,
  newGoalHref,
} from "@/lib/life-area-summary";
import {
  doingItemHref,
  doingItemsForLifeArea,
  trackerChooseHref,
} from "@/lib/life-area-doing";
import {
  ensureTracker,
  goalsForAreaTracker,
  itemsForArea,
  rollup,
} from "@/lib/tracker-items";
import { queueTrackerFocus } from "@/lib/focus-ideate-link";
/* Create meditation removed from overview life-area cards.
import { startLifeAreaMeditation } from "@/lib/life-area-card-actions";
*/
import { hasMonthStats, manifestMonthStats } from "@/lib/manifest-month-stats";
import { addVisionBoardImageFromFile } from "@/lib/ideate-vision-upload";
import { useIdeateCloud } from "@/components/plan/ideate-cloud-provider";
import { subscribeIdeateCloud } from "@/lib/ideate-cloud";
import {
  ensureIdeateManifesto,
  loadIdeateManifestoStore,
  loadStoredManifesto,
  saveIdeateManifestoManual,
} from "@/lib/ideate-manifesto";
import {
  applySayPositivelySuggestion,
  checkSayPositively,
  dismissSayPositivelyFinding,
  runInitialSayPositivelyScan,
  type SayPositivelyFinding,
} from "@/lib/say-positively";
function lifeAreaSnippet(d: PlanDream): string | null {
  const raw = (d.dreamText || d.firstThought || d.visionText || "").trim();
  if (!raw) return null;
  return dreamExcerpt(d) === "—" ? null : dreamExcerpt(d);
}

export function PlanHomeClient() {
  const rootRef = useOverviewEntrance("manifest");
  useTabScrollRestore();
  const wide = useMinWidth(768);
  const navigate = useNavigate();
  const manifestInsights = useMvpFlags().manifestInsights;
  const [dreams, setDreams] = useState<PlanDream[]>(
    () => loadPlanDreamsStore().dreams,
  );
  const [visionItems, setVisionItems] = useState<VisionBoardItem[]>(
    () => loadIdeateVisionBoardStore().items,
  );
  const [visionTileUrls, setVisionTileUrls] = useState<Record<string, string>>(
    {},
  );
  const visionBlobUrlsRef = useRef<Record<string, string>>({});
  const [questions, setQuestions] = useState<IdeateReflectionQuestion[]>(
    () => loadIdeateReflectionQuestionsStore().questions,
  );
  const [values, setValues] = useState<IdeateValue[]>(
    () => loadIdeateValuesStore().values,
  );
  const [quotes, setQuotes] = useState<IdeateQuote[]>(
    () => loadIdeateQuotesStore().quotes,
  );
  const [addImageBusy, setAddImageBusy] = useState(false);
  const [addImageError, setAddImageError] = useState<string | null>(null);
  const addImageInputRef = useRef<HTMLInputElement>(null);
  const { guides: manifestGuides } = useGuides("manifest");
  const [manifesto, setManifesto] = useState<string>(
    () => loadStoredManifesto() ?? "",
  );
  const [manifestoLoading, setManifestoLoading] = useState(false);
  const [editingManifesto, setEditingManifesto] = useState(false);
  const [manifestoDraft, setManifestoDraft] = useState("");
  const [positiveSuggestion, setPositiveSuggestion] =
    useState<SayPositivelyFinding | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newDream, setNewDream] = useState("");
  const [newObstacle, setNewObstacle] = useState("");
  const [newVision, setNewVision] = useState("");
  const [newColorId, setNewColorId] = useState<string | null>(null);
  const [hydrated] = useState(true);
  const [libraryItems, setLibraryItems] = useState<LibraryMeditationItem[]>(
    () => peekLibraryMeditationsCache() ?? [],
  );
  const manifestoReqRef = useRef(0);
  const positiveCheckReqRef = useRef(0);

  const refresh = useCallback(() => {
    setDreams(loadPlanDreamsStore().dreams);
    setVisionItems(loadIdeateVisionBoardStore().items);
    setQuestions(loadIdeateReflectionQuestionsStore().questions);
    setValues(loadIdeateValuesStore().values);
    setQuotes(loadIdeateQuotesStore().quotes);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!isMedimadeSessionActive()) {
        if (!cancelled) setLibraryItems([]);
        return;
      }
      try {
        await ensureMedimadeSession();
        if (cancelled || !getMedimadeSessionJwt()) return;
        const items = await fetchLibraryMeditationsCached();
        if (!cancelled) setLibraryItems(items);
      } catch {
        if (!cancelled) setLibraryItems([]);
      }
    };
    void load();
    const onSession = () => {
      void load();
    };
    window.addEventListener("medimade-session-changed", onSession);
    return () => {
      cancelled = true;
      window.removeEventListener("medimade-session-changed", onSession);
    };
  }, []);

  const resolveVisionTiles = useCallback(async (items: VisionBoardItem[]) => {
    const next: Record<string, string> = {};
    for (const item of items) {
      if (typeof item.imageUrl === "string" && item.imageUrl.trim()) {
        next[item.id] = item.imageUrl;
        continue;
      }
      if (!item.mediaId) continue;
      try {
        const rec = await getVisionMedia(item.mediaId);
        if (!rec) continue;
        next[item.id] = visionMediaToObjectUrl(rec);
      } catch {
        /* ignore */
      }
    }
    for (const u of Object.values(visionBlobUrlsRef.current)) {
      if (u.startsWith("blob:")) URL.revokeObjectURL(u);
    }
    visionBlobUrlsRef.current = next;
    setVisionTileUrls(next);
  }, []);

  const { ready: cloudReady, revision, signedIn } = useIdeateCloud();
  const sessionActive = signedIn;

  // Sidebar "Add a life area" deep-link (`/manifest?new=1`).
  const newLifeAreaHandledRef = useRef(false);
  const writeManifestoHandledRef = useRef(false);
  /** Set when "New life area" came from a guide: open a drafted goal after create. */
  const pendingGoalDraftRef = useRef<string | null>(null);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("new") !== "1") {
      newLifeAreaHandledRef.current = false;
      return;
    }
    if (!hydrated || !cloudReady || newLifeAreaHandledRef.current) return;
    newLifeAreaHandledRef.current = true;
    const activeCount = loadPlanDreamsStore().dreams.filter(
      (d) => !d.completedAt,
    ).length;
    if (activeCount >= MAX_LIFE_AREAS) {
      params.delete("new");
      params.delete("then");
      params.delete("goalTitle");
      params.delete("title");
      const qs = params.toString();
      navigate(`/manifest${qs ? `?${qs}` : ""}${window.location.hash}`, {
        replace: true,
      });
      return;
    }
    // Chat suggestion / query title prefill (consciously-chat-context-scope).
    const titleFromQuery = params.get("title")?.trim() || "";
    const titleFromChat = consumeSuggestLifeAreaDraft()?.title?.trim() || "";
    const prefill = titleFromQuery || titleFromChat;
    if (prefill) setNewTitle(prefill);
    setModalOpen(true);
    // Guide practice card → "New life area": continue to a drafted goal after create.
    if (params.get("then") === "goal") {
      pendingGoalDraftRef.current = params.get("goalTitle") ?? "";
    }
    params.delete("new");
    params.delete("then");
    params.delete("goalTitle");
    params.delete("title");
    const qs = params.toString();
    navigate(`/manifest${qs ? `?${qs}` : ""}${window.location.hash}`, { replace: true });
  }, [hydrated, cloudReady, navigate]);

  // Get set up → Your manifesto (`/manifest?write=1`).
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("write") !== "1") {
      writeManifestoHandledRef.current = false;
      return;
    }
    if (!hydrated || writeManifestoHandledRef.current) return;
    writeManifestoHandledRef.current = true;
    setManifestoDraft(loadIdeateManifestoStore().text);
    setEditingManifesto(true);
    params.delete("write");
    const qs = params.toString();
    navigate(`/manifest${qs ? `?${qs}` : ""}${window.location.hash}`, { replace: true });
  }, [hydrated, navigate]);

  // Always paint from local Ideate immediately (guest demos + signed-in cache).
  // Was: signed-in only refreshed after cloudReady — empty local + stalled pull
  // left Manifest with no life areas and no manifesto forever; Heal still worked.
  useEffect(() => {
    refresh();
    const onFocus = () => refresh();
    window.addEventListener("focus", onFocus);
    window.addEventListener("storage", onFocus);
    const unsub = subscribeIdeateCloud(refresh);
    return () => {
      unsub();
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("storage", onFocus);
    };
  }, [refresh, signedIn]);

  useEffect(() => {
    if (!cloudReady) return;
    refresh();
    finishOverviewEntrance();
  }, [cloudReady, revision, refresh]);

  useEffect(() => {
    void resolveVisionTiles(visionItems);
  }, [visionItems, resolveVisionTiles]);

  useEffect(() => {
    return subscribeVisionFrames(() => {
      setVisionItems(loadIdeateVisionBoardStore().items);
    });
  }, []);

  useEffect(() => {
    return () => {
      for (const u of Object.values(visionBlobUrlsRef.current)) {
        if (u.startsWith("blob:")) URL.revokeObjectURL(u);
      }
      visionBlobUrlsRef.current = {};
    };
  }, []);


  /** Add order: first created stays first (createdAt, not updatedAt). */
  const orderedDreams = useMemo(
    () =>
      [...dreams].sort(
        (a, b) =>
          new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
      ),
    [dreams],
  );

  /** Palette index follows add order. */
  const lifeAreaCreationIndex = useMemo(() => {
    const map = new Map<string, number>();
    orderedDreams.forEach((d, i) => map.set(d.id, i));
    return map;
  }, [orderedDreams]);


  const valueTexts = useMemo(
    () => values.map((v) => v.text.trim()).filter(Boolean),
    [values],
  );

  const lifeAreaTitles = useMemo(
    () => orderedDreams.map((d) => d.title.trim()).filter(Boolean),
    [orderedDreams],
  );

  useEffect(() => {
    if (valueTexts.length === 0) {
      // No values to distil from — keep a statement the user wrote by hand.
      setManifesto(loadStoredManifesto() ?? "");
      setManifestoLoading(false);
      return;
    }
    const stored = loadStoredManifesto();
    if (stored) {
      setManifesto(stored);
      setManifestoLoading(false);
      return;
    }
    // Signed-in: wait briefly for cloud so we don't regenerate over a stored
    // sentence — but keep showing whatever local/cache already has.
    if (sessionActive && !cloudReady) {
      setManifesto(loadStoredManifesto() ?? "");
      setManifestoLoading(true);
      return;
    }
    // First-time only — never regenerate on refresh / input churn.
    const req = ++manifestoReqRef.current;
    setManifestoLoading(true);
    void ensureIdeateManifesto({
      values: valueTexts,
      lifeAreaTitles,
    }).then((text) => {
      if (manifestoReqRef.current !== req) return;
      setManifesto(text);
      setManifestoLoading(false);
    });
  }, [valueTexts, lifeAreaTitles, cloudReady, revision, sessionActive]);

  function beginEditManifesto() {
    if (!manifesto) return;
    setManifestoDraft(manifesto);
    setEditingManifesto(true);
  }

  function cancelEditManifesto() {
    setEditingManifesto(false);
    setManifestoDraft("");
  }

  /** Empty manifesto: write a statement from scratch (same editor as Edit). */
  function beginWriteManifesto() {
    setManifestoDraft(manifesto);
    setEditingManifesto(true);
  }

  function saveEditManifesto() {
    const text = saveIdeateManifestoManual({
      values: valueTexts,
      lifeAreaTitles,
      text: manifestoDraft,
    });
    if (text) setManifesto(text);
    setEditingManifesto(false);
    setManifestoDraft("");
    setPositiveSuggestion(null);
    if (text) {
      const request = ++positiveCheckReqRef.current;
      void checkSayPositively([
        {
          sourceKey: "manifesto",
          kind: "manifesto",
          sourceId: "manifesto",
          text,
          eyebrow: "MANIFESTO",
        },
      ])
        .then((findings) => {
          if (positiveCheckReqRef.current === request) {
            setPositiveSuggestion(findings[0] ?? null);
          }
        })
        .catch(() => {
          /* Saving is never blocked by the optional wording check. */
        });
    }
  }

  async function onAddImageFile(file: File | null) {
    if (!file || addImageBusy) return;
    setAddImageBusy(true);
    setAddImageError(null);
    try {
      await addVisionBoardImageFromFile(file, signedIn);
      refresh();
    } catch (e) {
      setAddImageError(
        e instanceof Error ? e.message : "Could not add that image",
      );
    } finally {
      setAddImageBusy(false);
      if (addImageInputRef.current) addImageInputRef.current.value = "";
    }
  }

  function addDream(opts?: { skipReflections?: boolean }) {
    const title = newTitle.trim();
    if (!title) return;
    const store = loadPlanDreamsStore();
    const activeCount = store.dreams.filter((d) => !d.completedAt).length;
    if (activeCount >= MAX_LIFE_AREAS) return;
    const dream = createPlanDream({
      title,
      dreamText: opts?.skipReflections ? "" : newDream,
      obstacleText: opts?.skipReflections ? "" : newObstacle,
      visionText: opts?.skipReflections ? "" : newVision,
      colorId: newColorId,
    });
    savePlanDreamsStore(upsertPlanDream(store, dream));
    setNewTitle("");
    setNewDream("");
    setNewObstacle("");
    setNewVision("");
    setNewColorId(null);
    setModalOpen(false);
    refresh();
    const pendingGoal = pendingGoalDraftRef.current;
    if (pendingGoal !== null) {
      pendingGoalDraftRef.current = null;
      navigate(newGoalHref(dream.id, pendingGoal));
    }
  }

  function persistQuestions(next: IdeateReflectionQuestion[]) {
    saveIdeateReflectionQuestionsStore({ v: 1, questions: next });
    setQuestions(next);
  }

  function persistValues(next: IdeateValue[]) {
    saveIdeateValuesStore({ v: 1, values: next });
    setValues(next);
  }


  function persistQuotes(next: IdeateQuote[]) {
    saveIdeateQuotesStore({ v: 1, quotes: next });
    setQuotes(next);
  }


  const ideateStore = loadIdeateStore();
  const resistanceThreads = globalResistanceThreads(ideateStore);

  const [storyStoreTick, setStoryStoreTick] = useState(0);
  useEffect(() => {
    const bump = () => setStoryStoreTick((n) => n + 1);
    window.addEventListener("focus", bump);
    window.addEventListener("storage", bump);
    return () => {
      window.removeEventListener("focus", bump);
      window.removeEventListener("storage", bump);
    };
  }, []);
  const storyCardModel = useMemo(() => {
    void storyStoreTick;
    void revision;
    return resolveManifestStoryCardModel(
      libraryItems,
      loadManifestoStoryStore(),
    );
  }, [libraryItems, storyStoreTick, revision]);
  /* Was: standalone Your story card (consciously-manifest-hero-order → navy hero).
  const storyOverviewCard = (
    <ManifestOverviewStoryCard model={storyCardModel} />
  );
  */

  // Paint from memory/device cache immediately. Only keep the loading shell when
  // signed-in, local is empty, and cloud hasn't finished — never forever-blank
  // once we have any cached Manifest data.
  const hasCachedPaint =
    dreams.length > 0 ||
    visionItems.length > 0 ||
    values.length > 0 ||
    Boolean(manifesto.trim()) ||
    questions.length > 0 ||
    quotes.length > 0;
  const dataReady =
    hydrated && (cloudReady || hasCachedPaint || !sessionActive);
  const firstLoad = !dataReady;
  const statement = manifesto.trim();

  useEffect(() => {
    if (firstLoad || (sessionActive && !cloudReady)) return;
    void runInitialSayPositivelyScan().catch(() => {
      /* Try again on a later Manifest open if the one-shot check was offline. */
    });
  }, [cloudReady, firstLoad, sessionActive]);

  useEffect(() => {
    if (firstLoad) return;
    void maybeSeedManifestoMountainPicture({
      manifestoText: manifesto,
      hasLifeAreas: orderedDreams.length > 0,
    }).then(() => {
      setVisionItems(loadIdeateVisionBoardStore().items);
    });
  }, [firstLoad, manifesto, orderedDreams.length]);

  const monthStats = manifestMonthStats(ideateStore);
  const publishedManifestGuides = manifestGuides.filter(
    (g) => !g.status || g.status === "published",
  );
  const guidesForSection = publishedManifestGuides.slice(0, 4);

  const mobileLifeAreas: ManifestMobileLifeArea[] = orderedDreams.map((d) => {
    const tracked = ensureTracker(ideateStore);
    const areaItems = itemsForArea(tracked, d.id);
    const firstGoal =
      goalsForAreaTracker(tracked, d.id).find((item) => item.status !== "done") ??
      null;
    const doing = doingItemsForLifeArea(tracked, d.id);
    const topDoing = doing[0] ?? null;
    const goalStats = firstGoal ? rollup(areaItems, firstGoal.id) : null;
    return {
      dream: d,
      href: lifeAreaHref(d.id),
      snippet: lifeAreaSnippet(d),
      activity: lifeAreaActivityMeta(lastActivityMs(ideateStore, d)),
      goal: firstGoal
        ? {
            title: firstGoal.title,
            done: goalStats?.doneLeaves ?? 0,
            total: goalStats?.leaves ?? 0,
            doing: topDoing
              ? {
                  title: topDoing.title,
                  href: doingItemHref(d, topDoing),
                }
              : null,
            chooseHref: trackerChooseHref(d.id),
          }
        : null,
      setGoalHref: newGoalHref(d.id),
      onFocus:
        doing.length > 0
          ? () => {
              navigate(
                queueTrackerFocus(
                  doing.map((item) => ({
                    id: item.id,
                    title: item.title,
                    lifeAreaId: item.lifeAreaId,
                  })),
                ),
              );
            }
          : undefined,
      /* Create meditation removed from overview life-area cards.
      onMeditate: goal
        ? () => {
            const href = startLifeAreaMeditation(d.id, goal.subtask.title);
            if (href) navigate(href);
          }
        : undefined,
      */
      creationIndex: lifeAreaCreationIndex.get(d.id) ?? 0,
    };
  });

  return (
    <div
      ref={rootRef}
      className="overview-entrance bg-background min-h-[calc(100vh-var(--app-header-h))] md:pb-20"
      aria-busy={firstLoad}
      aria-live="polite"
    >
      {firstLoad ? (
        <span className="sr-only">Loading Manifest overview</span>
      ) : null}
      <input
        ref={addImageInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        aria-hidden
        tabIndex={-1}
        onChange={(e) => void onAddImageFile(e.target.files?.[0] ?? null)}
      />

      {/* —— Mobile: full-bleed hero → vision → life areas
          (consciously-manifest-hero-fullbleed / hero-order). —— */}
      {!wide ? (
      <>
        {/* Was: data-dash-reveal on hero — matched Journal: hero paints immediately,
            only cream content below cascades in. */}
        <ManifestMobileHero
          statement={firstLoad ? "" : statement}
          loading={firstLoad || (manifestoLoading && !statement)}
          editing={!firstLoad && editingManifesto}
          draft={manifestoDraft}
          onDraft={setManifestoDraft}
          onBeginEdit={beginEditManifesto}
          onBeginWrite={beginWriteManifesto}
          onCancelEdit={cancelEditManifesto}
          onSaveEdit={saveEditManifesto}
          positiveSuggestion={
            positiveSuggestion ? (
              <SayPositivelySuggestion
                finding={positiveSuggestion}
                tone="dark"
                onUse={() => {
                  if (applySayPositivelySuggestion(positiveSuggestion)) {
                    setManifesto(positiveSuggestion.suggestion);
                  }
                  setPositiveSuggestion(null);
                }}
                onKeep={() => {
                  dismissSayPositivelyFinding(positiveSuggestion);
                  setPositiveSuggestion(null);
                }}
              />
            ) : null
          }
          storyModel={storyCardModel}
        />
        {/* One full-width cream sheet under the hero through Foundations.
            Was: Affirmations outside a short cream strip while scroll-root navy
            still showed through.
            Was: pb-[tab-bar+1.5rem] here — left a dead gap before Guides
            (Guides is outside this sheet; tab clearance lives on Guides / end). */}
        <div
          className={`relative z-[1] w-full bg-background ${
            !firstLoad && guidesForSection.length > 0
              ? "pb-4"
              : "pb-[calc(var(--app-mobile-tab-h,5.5rem)+1.5rem)]"
          }`}
        >
          <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 pt-4">
            {!firstLoad ? (
              <ManifestSayPositivelyRow />
            ) : null}
            {!firstLoad ? (
              <div data-dash-reveal>
                <ManifestNextStepRow
                  onAddLifeArea={
                    orderedDreams.length >= MAX_LIFE_AREAS
                      ? undefined
                      : () => {
                    if (guestBlocks("generic")) return;
                    setModalOpen(true);
                  }
                  }
                />
              </div>
            ) : null}
            {!firstLoad ? (
              <div data-dash-reveal>
                {/* Was: full DailyAffirmationsCard list on overview
                    (consciously-affirmations-page → one-row card). */}
                <AffirmationsNarrateRow />
              </div>
            ) : (
              <div className="mm-skeleton h-[68px] rounded-2xl" aria-hidden />
            )}
            <div data-dash-reveal>
              <ManifestMobileVisionBoard
                items={firstLoad ? [] : visionItems}
                urls={firstLoad ? {} : visionTileUrls}
                loading={firstLoad}
                lifeAreas={
                  firstLoad
                    ? []
                    : orderedDreams.map((d) => ({
                        id: d.id,
                        title: d.title,
                        colorId: d.colorId,
                      }))
                }
              />
            </div>
            <div data-dash-reveal>
              <ManifestMobileLifeAreas
                areas={firstLoad ? [] : mobileLifeAreas}
                loading={firstLoad}
                onAdd={() => {
                    if (guestBlocks("generic")) return;
                    setModalOpen(true);
                  }}
              />
            </div>
            <div data-dash-reveal>
              {!firstLoad ? (
                <ManifestoFocusCard compact />
              ) : (
                <div className="mm-skeleton h-[88px] rounded-2xl" aria-hidden />
              )}
            </div>
          </div>
          {/* Affirmations / Foundations keep their own horizontal padding. */}
          {!firstLoad && hasMonthStats(monthStats) ? (
            <section
              data-dash-reveal
              aria-label="This month"
              className="mx-auto mt-4 max-w-6xl px-4"
            >
              <div
                className={`flex flex-col rounded-2xl border bg-accent-soft px-5 py-2.5 ${LIGHT_ACCENT_BORDER}`}
              >
                <div className="flex flex-col gap-0.5 pb-2">
                  <span className="text-xs font-semibold uppercase tracking-[1.6px] text-accent-link">
                    This month
                  </span>
                  {manifestInsights ? (
                    <Link
                      to="/manifest/insights"
                      className="inline-flex items-center gap-0.5 text-sm font-semibold text-accent-link underline-offset-2 hover:underline"
                    >
                      See insights
                      <ChevronRight
                        aria-hidden
                        className="size-4"
                        strokeWidth={1.8}
                      />
                    </Link>
                  ) : null}
                </div>
                {(
                  [
                    ["Pace", monthStats.pace],
                    ["Done", monthStats.done],
                    ["Sentiment", monthStats.sentiment],
                  ] as const
                ).flatMap(([label, stat]) =>
                  stat
                    ? [
                        <div
                          key={label}
                          className="flex min-w-0 flex-1 flex-col gap-0.5 border-t border-border py-2"
                        >
                          <span className="text-[10px] font-semibold uppercase tracking-[1.4px] text-muted">
                            {label}
                          </span>
                          <span className="font-display text-xl leading-none text-foreground">
                            {stat.value}
                          </span>
                          {stat.note ? (
                            <span className="text-xs text-foreground/75">
                              {stat.note}
                            </span>
                          ) : null}
                        </div>,
                      ]
                    : [],
                )}
              </div>
            </section>
          ) : null}
          {/* Was: DailyAffirmationsCard here under month stats
              (consciously-affirmations-narrate-v3 → under hero, above vision board). */}
          {!firstLoad ? (
            <div data-dash-reveal className="mt-4">
              <ManifestFoundationsRow
                values={values}
                quotes={quotes}
                questions={questions}
              />
              {/*
                Commented out (manifest-foundations): Values / Words / Questions
                accordion. Replaced by ManifestFoundationsRow → /manifest/foundations.
                <ManifestMobileFoundations
                  values={values}
                  quotes={quotes}
                  questions={questions}
                  onValues={persistValues}
                  onQuestions={persistQuestions}
                />
              */}
            </div>
          ) : null}
        </div>
      </>
      ) : (
      <>
      {/* Desktop: hero full width of content column (not under sidebar).
          Was: data-dash-reveal on hero — hero paints immediately like Journal. */}
      <div className="w-full">
      <ManifestoHeroBento
        items={firstLoad ? [] : visionItems}
        urls={firstLoad ? {} : visionTileUrls}
        statement={firstLoad ? "" : statement}
        loading={firstLoad || (manifestoLoading && !statement)}
        editing={!firstLoad && editingManifesto}
        draft={manifestoDraft}
        onDraft={setManifestoDraft}
        onBeginEdit={beginEditManifesto}
        onBeginWrite={beginWriteManifesto}
        onCancelEdit={cancelEditManifesto}
        onSaveEdit={saveEditManifesto}
        positiveSuggestion={
          positiveSuggestion ? (
            <SayPositivelySuggestion
              finding={positiveSuggestion}
              tone="dark"
              onUse={() => {
                if (applySayPositivelySuggestion(positiveSuggestion)) {
                  setManifesto(positiveSuggestion.suggestion);
                }
                setPositiveSuggestion(null);
              }}
              onKeep={() => {
                dismissSayPositivelyFinding(positiveSuggestion);
                setPositiveSuggestion(null);
              }}
            />
          ) : null
        }
        onAddImage={() => addImageInputRef.current?.click()}
        addBusy={addImageBusy}
        addError={addImageError}
        storyModel={storyCardModel}
        lifeAreas={
          firstLoad
            ? []
            : orderedDreams.map((d) => ({
                id: d.id,
                title: d.title,
                colorId: d.colorId,
              }))
        }
        onToggleFavourite={(id) => {
          const item = visionItems.find((entry) => entry.id === id);
          if (!item) return;
          const next = setVisionItemFavourite(
            loadIdeateVisionBoardStore(),
            id,
            !item.favourite,
          );
          saveIdeateVisionBoardStore(next);
          setVisionItems(next.items);
        }}
      />
      </div>

      {/* Was: Focus above life areas. Now after life areas (manifest-order-focus-vb). */}

      <section className="mx-auto max-w-6xl px-4 sm:px-6">
        {!firstLoad && resistanceThreads[0] ? (
          <div data-dash-reveal className="pt-10">
            <PlanResistanceThreadBanner theme={resistanceThreads[0]} />
          </div>
        ) : null}

        {/* —— Life areas (stacked full-width — consciously-manifest-hero-order) —— */}
        <section
          id="life-areas"
          data-dash-reveal
          className="flex scroll-mt-20 flex-col gap-2.5 pb-1 pt-10"
          aria-labelledby="ideate-life-areas-heading"
        >
          <div className="flex items-center justify-between gap-3">
            <h2
              id="ideate-life-areas-heading"
              className="text-[11px] font-semibold uppercase tracking-[1.6px] text-[#8A6424]"
            >
              Your life areas
            </h2>
            <a
              href="#life-areas"
              className="inline-flex h-[34px] shrink-0 items-center gap-1 rounded-full border border-border bg-card pl-3.5 pr-2 text-[13px] font-semibold text-foreground"
            >
              All
              <SelectChevron direction="right" />
            </a>
          </div>
          {/* Was: 4-col LifeAreaCard grid + ManifestoSectionHeader with Add. */}
          <ul className="flex flex-col gap-2.5">
            {firstLoad
              ? [0, 1, 2].map((i) => (
                  <li key={i} className="min-w-0">
                    <div
                      className="mm-skeleton h-[88px] w-full rounded-2xl"
                      aria-hidden
                    />
                  </li>
                ))
              : mobileLifeAreas.map((a) => (
                  <li key={a.dream.id}>
                    <ManifestLifeAreaOverviewRow area={a} />
                  </li>
                ))}

            {!firstLoad && orderedDreams.length === 0 ? (
              <li className="min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    if (guestBlocks("generic")) return;
                    setModalOpen(true);
                  }}
                  aria-label="Add new life area"
                  className={`group flex min-h-[56px] w-full cursor-pointer flex-row items-center justify-center gap-2 rounded-2xl border-[1.5px] border-dashed bg-transparent text-accent-link transition-opacity hover:opacity-80 ${LIGHT_ACCENT_BORDER}`}
                >
                  <Plus aria-hidden className="size-6" strokeWidth={1.5} />
                  <span className="px-2 text-center text-[13px] font-semibold">
                    Add life area
                  </span>
                </button>
              </li>
            ) : null}
            {!firstLoad &&
            orderedDreams.length > 0 &&
            orderedDreams.length < MAX_LIFE_AREAS ? (
              <li className="min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    if (guestBlocks("generic")) return;
                    setModalOpen(true);
                  }}
                  aria-label="Add new life area"
                  className={`group flex min-h-[56px] w-full cursor-pointer flex-row items-center justify-center gap-2 rounded-2xl border-[1.5px] border-dashed bg-transparent text-accent-link transition-opacity hover:opacity-80 ${LIGHT_ACCENT_BORDER}`}
                >
                  <Plus aria-hidden className="size-6" strokeWidth={1.5} />
                  <span className="px-2 text-center text-[13px] font-semibold">
                    Add life area
                  </span>
                </button>
              </li>
            ) : null}
            {!firstLoad && orderedDreams.length >= MAX_LIFE_AREAS ? (
              <li className="min-w-0">
                <p className="px-1 py-2 text-center text-[13px] text-muted">
                  You can have up to {MAX_LIFE_AREAS} life areas
                </p>
              </li>
            ) : null}
          </ul>
        </section>

        {!firstLoad ? (
          <div data-dash-reveal className="pt-6 pb-1">
            <ManifestoFocusCard />
          </div>
        ) : null}
      </section>
      </>
      )}

      {/* Desktop only — mobile renders these inside the cream sheet above. */}
      {wide && !firstLoad && hasMonthStats(monthStats) ? (
        <section
          data-dash-reveal
          aria-label="This month"
          className="mx-auto mt-4 max-w-6xl px-4 sm:px-6"
        >
          <div
            className={`flex flex-col rounded-2xl border bg-accent-soft px-5 py-2.5 md:flex-row md:items-center ${LIGHT_ACCENT_BORDER}`}
          >
            <div className="flex flex-col gap-0.5 pb-2 md:min-w-[140px] md:pb-0 md:pr-4">
              <span className="text-xs font-semibold uppercase tracking-[1.6px] text-accent-link">
                This month
              </span>
              {manifestInsights ? (
              <Link
                to="/manifest/insights"
                className="inline-flex items-center gap-0.5 text-sm font-semibold text-accent-link underline-offset-2 hover:underline"
              >
                See insights
                <ChevronRight
                  aria-hidden
                  className="size-4"
                  strokeWidth={1.8}
                />
              </Link>
              ) : null}
            </div>
            {(
              [
                ["Pace", monthStats.pace],
                ["Done", monthStats.done],
                ["Sentiment", monthStats.sentiment],
              ] as const
            ).flatMap(([label, stat]) =>
              stat
                ? [
                    <div
                      key={label}
                      className="flex min-w-0 flex-1 flex-col gap-0.5 border-t border-border py-2 md:border-l md:border-t-0 md:px-5 md:py-0"
                    >
                      <span className="text-[10px] font-semibold uppercase tracking-[1.4px] text-muted">
                        {label}
                      </span>
                      <span className="font-display text-xl leading-none text-foreground">
                        {stat.value}
                      </span>
                      {stat.note ? (
                        <span className="text-xs text-foreground/75">
                          {stat.note}
                        </span>
                      ) : null}
                    </div>,
                  ]
                : [],
            )}
          </div>
        </section>
      ) : null}

      {wide && !firstLoad ? (
        <ManifestSayPositivelyRow className="mx-auto max-w-6xl px-4 pt-6 sm:px-6" />
      ) : null}
      {wide && !firstLoad ? (
        <div className="mx-auto max-w-6xl px-4 pt-6 sm:px-6">
          <ManifestNextStepRow
            onAddLifeArea={
              orderedDreams.length >= MAX_LIFE_AREAS
                ? undefined
                : () => {
                    if (guestBlocks("generic")) return;
                    setModalOpen(true);
                  }
            }
          />
        </div>
      ) : null}
      {/* Was: <DailyAffirmationsCard /> on wide overview
          (consciously-affirmations-page → one-row card). */}
      {wide && !firstLoad ? (
        <div className="mx-auto max-w-6xl px-4 pt-4 sm:px-6">
          <AffirmationsNarrateRow />
        </div>
      ) : null}

      {wide && !firstLoad ? (
        <div data-dash-reveal>
          <ManifestoFoundations
            values={values}
            quotes={quotes}
            questions={questions}
            onValues={persistValues}
            onQuotes={persistQuotes}
            onQuestions={persistQuestions}
          />
        </div>
      ) : null}

      {/* —— Guides —— */}
      {!firstLoad && guidesForSection.length > 0 ? (
        <section
          data-dash-reveal
          className="mx-auto flex max-w-6xl flex-col gap-2.5 px-4 pb-[calc(var(--app-mobile-tab-h,5.5rem)+1.5rem)] pt-6 sm:gap-5 sm:px-6 sm:pb-12 sm:pt-10"
          aria-labelledby="manifesto-guides-heading"
        >
          {/* Desktop: large serif title + subline. Mobile: small caps + All pill. */}
          <div className="hidden md:block">
            <ManifestoSectionHeader
              id="manifesto-guides-heading"
              title="Guides"
              subline="Short reads on vision, goals and following through."
              right={
                <ManifestoHeaderLink to="/manifest/guides">
                  All guides
                </ManifestoHeaderLink>
              }
            />
          </div>
          <div className="flex items-center justify-between gap-3 md:hidden">
            <h2
              id="manifesto-guides-heading"
              className="text-[11px] font-semibold uppercase tracking-[1.6px] text-[#8A6424]"
            >
              Guides
            </h2>
            <Link
              to="/manifest/guides"
              className="inline-flex h-[34px] shrink-0 items-center gap-1 rounded-full border border-border bg-card pl-3.5 pr-2 text-[13px] font-semibold text-foreground"
            >
              All
              <SelectChevron direction="right" />
            </Link>
          </div>
          <MeditateGuidesGrid guides={guidesForSection} area="manifest" />
        </section>
      ) : null}

      {modalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-foreground/25 p-4 sm:items-center"
          role="presentation"
          onClick={() => {
            setModalOpen(false);
            pendingGoalDraftRef.current = null;
          }}
        >
          <div
            role="dialog"
            aria-labelledby="ideate-add-dream-title"
            className="max-h-[min(92vh,40rem)] w-full max-w-lg overflow-y-auto rounded-[16px] border border-[#E5DFD0] bg-[#FBFAF6] p-6 shadow-xl dark:border-border dark:bg-card"
            onClick={(e) => e.stopPropagation()}
          >
            <h2
              id="ideate-add-dream-title"
              className="font-display text-xl font-medium text-[#1E2530] dark:text-foreground"
            >
              New life area
            </h2>
            <p className="mt-1 text-sm text-muted">
              Name it, and optionally seed the dream, resistance, and a lived
              moment.
            </p>

            <label className="mt-5 block text-sm font-medium text-foreground">
              Title
              <input
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g. Music, Health, This app"
                autoFocus
                className="mt-1.5 w-full rounded-xl border border-[#E5DFD0] bg-card px-3 py-2.5 text-base outline-none ring-accent/30 focus:ring-2 dark:border-border"
              />
            </label>

            <div className="mt-5">
              <p className="text-sm font-medium text-foreground">Colour</p>
              <div className="mt-2">
                <LifeAreaColorPicker
                  value={
                    newColorId ??
                    nextLifeAreaColorId(dreams.map((d) => d.colorId))
                  }
                  onChange={(id: LifeAreaColorId) => setNewColorId(id)}
                />
              </div>
            </div>

            <div className="mt-5 space-y-4">
              <label className="block">
                <span className="flex items-center gap-2 text-sm font-medium text-foreground">
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#B8703A]/15 text-[#B8703A]">
                    <IconSparkles size={15} stroke={1.75} aria-hidden />
                  </span>
                  The dream
                </span>
                <textarea
                  value={newDream}
                  onChange={(e) => setNewDream(e.target.value)}
                  placeholder="Say it messy. No one is grading this."
                  rows={2}
                  className="mt-2 w-full resize-none rounded-xl border border-[#E5DFD0] bg-card px-3 py-2.5 text-base leading-relaxed outline-none ring-accent/30 focus:ring-2 dark:border-border"
                />
              </label>

              <label className="block">
                <span className="flex items-center gap-2 text-sm font-medium text-foreground">
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#A65252]/15 text-[#A65252]">
                    <IconWind size={15} stroke={1.75} aria-hidden />
                  </span>
                  What&apos;s in the way?
                  <span className="font-normal text-muted">(optional)</span>
                </span>
                <textarea
                  value={newObstacle}
                  onChange={(e) => setNewObstacle(e.target.value)}
                  placeholder="Name it without fixing it yet."
                  rows={2}
                  className="mt-2 w-full resize-none rounded-xl border border-[#E5DFD0] bg-card px-3 py-2.5 text-base leading-relaxed outline-none ring-accent/30 focus:ring-2 dark:border-border"
                />
              </label>

              <label className="block">
                <span className="flex items-center gap-2 text-sm font-medium text-foreground">
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#5A7A5E]/15 text-[#5A7A5E]">
                    <IconEye size={15} stroke={1.75} aria-hidden />
                  </span>
                  Describe the moment
                  <span className="font-normal text-muted">(optional)</span>
                </span>
                <textarea
                  value={newVision}
                  onChange={(e) => setNewVision(e.target.value)}
                  placeholder="A concrete scene where this has already happened — where you are, what you notice, how it feels."
                  rows={2}
                  className="mt-2 w-full resize-none rounded-xl border border-[#E5DFD0] bg-card px-3 py-2.5 text-base leading-relaxed outline-none ring-accent/30 focus:ring-2 dark:border-border"
                />
              </label>
            </div>

            <div className="mt-6 flex items-center justify-between gap-3">
              <button
                type="button"
                disabled={!newTitle.trim()}
                onClick={() => addDream({ skipReflections: true })}
                className="cursor-pointer text-sm font-medium text-muted transition-colors hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
              >
                Skip for now
              </button>
              <button
                type="button"
                disabled={!newTitle.trim()}
                onClick={() => addDream()}
                className="cursor-pointer rounded-full bg-accent-button px-5 py-2.5 text-sm font-medium text-on-accent transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Create
              </button>
            </div>
          </div>
        </div>
      ) : null}

    </div>
  );
}
