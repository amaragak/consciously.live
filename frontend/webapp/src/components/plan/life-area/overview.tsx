import {
  BookOpen,
  Heart,
  MessageSquare,
  Pause,
  Play,
  Sparkles,
  Timer,
} from "lucide-react";
import {
  healItemHref,
  lifeAreaHref,
  lifeAreaHrefById,
  lifeAreaTrackerItemHref,
} from "@/lib/entity-href";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { HealNameChip } from "@/components/heal/heal-name-chip";
import { readCachedInsight } from "@/components/plan/life-area/insights";
import { OverviewDreamPictureCard } from "@/components/plan/life-area/overview-dream-picture";
import { useMvpFlags } from "@/lib/mvp-flags";
/* Was: DreamPoster light pastel hero (consciously-lifeareas-dark-palette).
import { DreamPoster } from "@/components/plan/life-area/poster";
*/
/* Was: LifeAreaHeroPage wrap + tabTrack under hero cream sheet
   (consciously-lifearea-tabs-hero — hero/tabs owned by shell).
import { LifeAreaHeroPage } from "@/components/plan/life-area-hero";
*/
import {
  AREA_LABEL,
  InsightText,
  MIST,
  OUTLINE,
  ProgressBar,
  areaThoughts,
  capWords,
  daysAgo,
  formatShortDate,
  goalsForArea,
  guessThoughtKind,
  progressFor,
} from "@/components/plan/life-area/kit";
import { useLibraryPlayer } from "@/components/library-player-provider";
import { MeditationReflectionLink } from "@/components/meditation-reflection-link";
import { meditationIdFromLibraryItem } from "@/lib/journal-meditation-reflect";
import { openAssistantChatFab } from "@/lib/assistant-chat-launch";
import { journalNewEntryHref } from "@/lib/journal-links";
import { startLifeAreaMeditation } from "@/lib/life-area-card-actions";
import {
  createHealItem,
  healItemsForLifeArea,
  linkObstacleToItem,
  loadHealStore,
  saveHealStore,
  type HealItem,
} from "@/lib/heal-store";
import { queueTrackerFocus } from "@/lib/focus-ideate-link";
import { newGoalHref } from "@/lib/life-area-summary";
import {
  descendantsOf,
  ensureTracker,
  goalsForAreaTracker,
  inFocusItem,
  itemsForArea,
  rollup,
  trackerPathSlug,
  type TrackerItem,
} from "@/lib/tracker-items";
import {
  listLibraryMeditations,
  type LibraryMeditationItem,
} from "@/lib/medimade-api";
import {
  isLifeAreaColorId,
  LIFE_AREA_COLORS,
} from "@/lib/ideate-life-area-colors";
/* Was: Colour/Icon rows on Overview (consciously-lifearea-tabs-hero — now in Edit).
import { LifeAreaColorPicker } from "@/components/plan/life-area-color-picker";
import { LifeAreaIconPicker } from "@/components/plan/life-area-icon-picker";
import {
  isLifeAreaIconId,
  type LifeAreaIconId,
} from "@/lib/life-area-icons";
*/
import {
  newDreamId,
  type PlanDream,
  type ThoughtKind,
} from "@/lib/plan-dreams";
import { loadIdeateStore } from "@/lib/plan-ideate-store";
import { startLifeAreaScopeSummaryScheduler } from "@/lib/life-area-scope-summary";

function insightQuiet(dream: PlanDream, createdAt: string): boolean {
  const at = new Date(createdAt).getTime();
  if (!Number.isFinite(at)) return false;
  if (Date.now() - at <= 21 * 24 * 60 * 60 * 1000) return false;
  const newerWriting = [
    ...areaThoughts(dream).map((t) => t.createdAt),
    ...(dream.checkIns ?? []).map((c) => c.createdAt),
  ].some((iso) => new Date(iso).getTime() > at);
  const newerGoal = goalsForArea(loadIdeateStore(), dream).some(
    (goal) => new Date(goal.updatedAt).getTime() > at,
  );
  return !newerWriting && !newerGoal;
}

type Props = {
  dream: PlanDream;
  onPatch: (partial: Partial<PlanDream>) => void;
  onRefresh: () => void;
  onCheckIn: () => void;
};

export function LifeAreaOverview({
  dream,
  onPatch,
  onRefresh,
  onCheckIn,
}: Props) {
  void onRefresh;
  void onCheckIn;
  useEffect(() => startLifeAreaScopeSummaryScheduler(), []);
  // Keep scope summary scheduler + AI text; hide the Overview paragraph (pack).
  void dream.scopeSummary;

  return (
    <div className="flex flex-col gap-4">
      {/* Was: LifeAreaHeroPage + tabTrack (consciously-lifearea-tabs-hero). */}
      {/* Was: <DreamPoster … /> light pastel inset hero. */}
      {/* Was: ScopeSummaryLine / In focus / Thoughts / Journal cards on Overview
         (consciously-life-area-overview — those stay on their own tabs).
      <ScopeSummaryLine dream={dream} onPatch={onPatch} />
      … ActiveGoalCard / ThoughtsCapture / MeditationsCard grid …
      */}
      {dream.visionSuggestion ? (
        <VisionSuggestion dream={dream} onPatch={onPatch} />
      ) : null}

      <OverviewQuickActions dream={dream} />
      <OverviewDreamPictureCard dream={dream} />
      <OverviewBlockerCard dream={dream} />
      <OverviewTrackerSummary dream={dream} />
      <OverviewMeditationsSummary dream={dream} />
    </div>
  );
}

function OverviewQuickActions({ dream }: { dream: PlanDream }) {
  const navigate = useNavigate();
  return (
    <div className="flex flex-col gap-2.5">
      <button
        type="button"
        className={`${MIST} h-12 w-full text-[15px]`}
        onClick={() => {
          const href = startLifeAreaMeditation(dream.id, dream.title);
          if (href) navigate(href);
          else {
            navigate(
              `/meditate/create?step=shape&fromLifeArea=${encodeURIComponent(dream.urlSlug || dream.id)}`,
            );
          }
        }}
      >
        <Sparkles className="size-4 shrink-0" strokeWidth={1.75} />
        Create a meditation
      </button>
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          className={`${OUTLINE} h-12 w-full text-[14px]`}
          onClick={() =>
            openAssistantChatFab({
              kind: "life_area_ideate",
              lifeAreaId: dream.id,
            })
          }
        >
          <MessageSquare className="size-4 shrink-0" strokeWidth={1.75} />
          Talk it through
        </button>
        <Link
          to={journalNewEntryHref({
            targetType: "life_area",
            targetId: dream.id,
            label: dream.title,
          })}
          className={`${OUTLINE} h-12 w-full text-[14px]`}
        >
          <BookOpen className="size-4 shrink-0" strokeWidth={1.75} />
          Journal entry
        </Link>
      </div>
    </div>
  );
}

function OverviewBlockerCard({ dream }: { dream: PlanDream }) {
  const navigate = useNavigate();
  const blocker = dream.obstacleText.trim();
  if (!blocker) return null;

  function openHeal() {
    const store = loadHealStore();
    const answerId = dream.healObstacleAnswers?.[0]?.healItemId;
    const fromAnswer = answerId
      ? store.items.find((item) => item.id === answerId)
      : null;
    const linked =
      fromAnswer ??
      store.items.find(
        (item) =>
          item.linkedObstacles.some((link) => link.lifeAreaId === dream.id) ||
          item.linkedLifeAreaIds.includes(dream.id),
      );
    if (linked) {
      navigate(healItemHref(linked));
      return;
    }
    let next = createHealItem(store, {
      type: "recurring_thought",
      title: blocker.slice(0, 60) || "What's in the way",
      since: null,
      aboutText: blocker,
      lifeAreaId: dream.id,
      photoDataUrl: null,
    });
    const created = next.items[0]!;
    next = linkObstacleToItem(
      next,
      created.id,
      dream.id,
      blocker.slice(0, 80) || "Blocker",
    );
    saveHealStore(next);
    navigate(healItemHref(created));
  }

  return (
    <section className="rounded-2xl border border-border bg-card px-5 py-[18px] shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
      <p className={AREA_LABEL}>What&apos;s in the way</p>
      <p className="mt-2 text-[15px] leading-snug text-foreground">{blocker}</p>
      <button
        type="button"
        onClick={openHeal}
        className="mt-3 text-[13px] font-semibold text-accent-link"
      >
        Work on this in Heal ›
      </button>
    </section>
  );
}

function OverviewTrackerSummary({ dream }: { dream: PlanDream }) {
  const tracked = ensureTracker(loadIdeateStore());
  const goals = goalsForAreaTracker(tracked, dream.id).filter(
    (item) => item.status !== "done",
  );
  const shown = goals.slice(0, 2);
  const doing = itemsForArea(tracked, dream.id)
    .filter((item) => item.status === "doing")
    .sort(
      (a, b) =>
        Date.parse(b.lastTouchedAt || b.updatedAt) -
        Date.parse(a.lastTouchedAt || a.updatedAt),
    )[0];
  const colorId = isLifeAreaColorId(dream.colorId) ? dream.colorId : "mist";
  const barColor = LIFE_AREA_COLORS[colorId].deep;

  return (
    <section className="rounded-2xl border border-border bg-card px-5 py-[18px] shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
      <div className="flex items-center justify-between gap-3">
        <p className={AREA_LABEL}>Tracker</p>
        <Link
          to={lifeAreaHref(dream, "tracker")}
          className="text-[13px] font-semibold text-accent-link"
        >
          See all ›
        </Link>
      </div>
      {shown.length === 0 ? (
        <p className="mt-2 text-[15px] text-muted">
          No goals yet{" "}
          <Link
            to={newGoalHref(dream.id)}
            className="font-semibold text-accent-link"
          >
            + New goal
          </Link>
        </p>
      ) : (
        <ul className="mt-2 flex flex-col">
          {shown.map((goal, i) => {
            const stats = rollup(itemsForArea(tracked, dream.id), goal.id);
            return (
              <li
                key={goal.id}
                className={i > 0 ? "border-t border-border pt-3 mt-3" : ""}
              >
                <div className="flex items-start justify-between gap-3">
                  <p className="min-w-0 flex-1 text-[15px] font-semibold leading-snug text-foreground">
                    {goal.title || "Untitled"}
                  </p>
                  <p className="shrink-0 text-[13px] text-muted">
                    {stats.doneLeaves} of {stats.leaves}
                  </p>
                </div>
                <ProgressBar
                  done={stats.doneLeaves}
                  total={stats.leaves}
                  barColor={barColor}
                  className="mt-2 !h-[5px]"
                />
              </li>
            );
          })}
          {doing ? (
            <li className="mt-3 border-t border-border pt-3">
              <p className="text-[14px] text-foreground">
                Doing: {doing.title || "Untitled"}
              </p>
            </li>
          ) : null}
        </ul>
      )}
    </section>
  );
}

function OverviewMeditationsSummary({ dream }: { dream: PlanDream }) {
  const { playItem, nowPlaying, toggleCurrent } = useLibraryPlayer();
  const [rows, setRows] = useState<LibraryMeditationItem[]>([]);
  useEffect(() => {
    let cancel = false;
    void listLibraryMeditations()
      .then((items) => {
        if (cancel) return;
        setRows(
          items
            .filter(
              (m) => !m.archived && !m.isDraft && m.lifeAreaId === dream.id,
            )
            .sort((a, b) =>
              (b.createdAt || "").localeCompare(a.createdAt || ""),
            ),
        );
      })
      .catch(() => setRows([]));
    return () => {
      cancel = true;
    };
  }, [dream.id]);

  const latest = rows[0] ?? null;
  const playing =
    latest && nowPlaying?.s3Key === latest.s3Key;

  if (!latest) {
    return (
      <section className="rounded-2xl border border-border bg-card px-5 py-[18px] shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
        <p className="text-[15px] text-foreground">
          No meditations yet{" "}
          <Link
            to={`/meditate/create?step=shape&fromLifeArea=${encodeURIComponent(dream.urlSlug || dream.id)}`}
            className="font-semibold text-accent-link"
            onClick={(e) => {
              const href = startLifeAreaMeditation(dream.id, dream.title);
              if (!href) return;
              e.preventDefault();
              window.location.assign(href);
            }}
          >
            Create one ›
          </Link>
        </p>
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-border bg-card px-5 py-[18px] shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
      <div className="flex items-center justify-between gap-3">
        <p className={AREA_LABEL}>
          Meditations · {rows.length}
        </p>
        <Link
          to={lifeAreaHref(dream, "meditations")}
          className="text-[13px] font-semibold text-accent-link"
        >
          See all ›
        </Link>
      </div>
      <div className="mt-3 flex min-w-0 items-center gap-2.5 rounded-xl border border-border bg-background p-2.5">
        <span className="size-[52px] shrink-0 overflow-hidden rounded-lg bg-accent-soft">
          {latest.coverImageUrl || latest.speakerPortraitUrl ? (
            <img
              src={latest.coverImageUrl || latest.speakerPortraitUrl || ""}
              alt=""
              className="size-full object-cover"
            />
          ) : null}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-display text-[15px] text-foreground">
            {latest.title}
          </span>
          <span className="text-xs text-muted">
            {latest.durationSeconds
              ? `${Math.max(1, Math.round(latest.durationSeconds / 60))} min`
              : "Meditation"}
          </span>
        </span>
        <button
          type="button"
          aria-label={playing ? "Pause" : `Play ${latest.title}`}
          onClick={() => {
            if (playing) toggleCurrent();
            else playItem(latest);
          }}
          className={`${MIST} size-9 shrink-0 text-sm`}
        >
          {playing ? (
            <Pause className="size-3.5" />
          ) : (
            <Play className="size-3.5" fill="currentColor" />
          )}
        </button>
      </div>
    </section>
  );
}

/* Was: Colour + Icon rows on Overview (consciously-lifearea-tabs-hero).
function LifeAreaColourRow({
  dream,
  onPatch,
}: {
  dream: PlanDream;
  onPatch: (partial: Partial<PlanDream>) => void;
}) {
  const [open, setOpen] = useState(false);
  const value = isLifeAreaColorId(dream.colorId) ? dream.colorId : "mist";
  return (
    <div className="rounded-2xl border border-border bg-card px-4 py-3.5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
      <button
        type="button"
        className="flex w-full cursor-pointer items-center justify-between gap-3 text-left"
        onClick={() => setOpen((v) => !v)}
      >
        <span className="text-[13px] font-semibold text-foreground">Colour</span>
        <span className="text-[12px] text-muted">{open ? "Hide" : "Edit"}</span>
      </button>
      {open ? (
        <div className="mt-3">
          <LifeAreaColorPicker
            value={value}
            onChange={(id: LifeAreaColorId) =>
              onPatch({ colorId: id, cardColor: id })
            }
          />
        </div>
      ) : null}
    </div>
  );
}

function LifeAreaIconRow({
  dream,
  onPatch,
}: {
  dream: PlanDream;
  onPatch: (partial: Partial<PlanDream>) => void;
}) {
  const [open, setOpen] = useState(false);
  const value = isLifeAreaIconId(dream.iconId) ? dream.iconId : "sparkles";
  return (
    <div className="rounded-2xl border border-border bg-card px-4 py-3.5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
      <button
        type="button"
        className="flex w-full cursor-pointer items-center justify-between gap-3 text-left"
        onClick={() => setOpen((v) => !v)}
      >
        <span className="text-[13px] font-semibold text-foreground">Icon</span>
        <span className="text-[12px] text-muted">{open ? "Hide" : "Edit"}</span>
      </button>
      {open ? (
        <div className="mt-3">
          <LifeAreaIconPicker
            value={value}
            onChange={(id: LifeAreaIconId) => onPatch({ iconId: id })}
          />
        </div>
      ) : null}
    </div>
  );
}
*/

function ScopeSummaryLine({
  dream,
  onPatch,
}: {
  dream: PlanDream;
  onPatch: (partial: Partial<PlanDream>) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(dream.scopeSummary ?? "");
  useEffect(() => {
    setDraft(dream.scopeSummary ?? "");
  }, [dream.id, dream.scopeSummary]);
  if (!dream.scopeSummary && !editing) {
    return (
      <button
        type="button"
        className="self-start text-[12px] font-semibold text-muted"
        onClick={() => setEditing(true)}
      >
        Add a one-line scope
      </button>
    );
  }
  if (editing) {
    return (
      <div className="-mt-2 flex flex-wrap items-center gap-2">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          className="min-w-0 flex-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-[13px] text-muted outline-none"
          placeholder="e.g. Home: the flat, bills, repairs"
        />
        <button
          type="button"
          className="text-[12px] font-semibold text-accent-link"
          onClick={() => {
            onPatch({
              scopeSummary: draft.trim() || null,
              scopeSummaryUserEdited: true,
              scopeSummaryAt: new Date().toISOString(),
            });
            setEditing(false);
          }}
        >
          Save
        </button>
        <button
          type="button"
          className="text-[12px] font-semibold text-muted"
          onClick={() => setEditing(false)}
        >
          Cancel
        </button>
      </div>
    );
  }
  return (
    <p className="-mt-2 flex flex-wrap items-baseline gap-2 text-[13px] text-muted">
      <span>{dream.scopeSummary}</span>
      <button
        type="button"
        className="font-semibold text-accent-link"
        onClick={() => {
          setDraft(dream.scopeSummary ?? "");
          setEditing(true);
        }}
      >
        Edit
      </button>
    </p>
  );
}

function HealLine({ item }: { item: HealItem }) {
  const store = loadHealStore();
  return (
    <Link
      to={healItemHref(item)}
      className="flex items-center gap-2 rounded-[14px] bg-card px-4 py-3 text-sm text-foreground"
    >
      <Heart className="size-4 shrink-0 text-heal-accent" strokeWidth={1.75} />
      <span>
        For <HealNameChip item={item} store={store} />
        {item.valuesAction ? ` ${item.valuesAction}` : ""}
      </span>
    </Link>
  );
}

function VisionSuggestion({
  dream,
  onPatch,
}: {
  dream: PlanDream;
  onPatch: (partial: Partial<PlanDream>) => void;
}) {
  if (!dream.visionSuggestion) return null;
  return (
    <p className="mt-3 text-[13px] text-foreground">
      1 suggested change
      <button
        type="button"
        className="ml-2 font-semibold text-accent-link"
        onClick={() =>
          onPatch({
            visionText: dream.visionSuggestion || dream.visionText,
            visionSuggestion: null,
          })
        }
      >
        Accept
      </button>
      <button
        type="button"
        className="ml-2 font-semibold text-accent-link"
        onClick={() => onPatch({ visionSuggestion: null })}
      >
        Dismiss
      </button>
    </p>
  );
}

function ActiveGoalCard({
  dream,
  item,
  items,
  keptPlan,
}: {
  dream: PlanDream;
  item: TrackerItem;
  items: TrackerItem[];
  keptPlan?: string;
}) {
  const navigate = useNavigate();
  const stats = rollup(items, item.id);
  const doing = descendantsOf(items, item.id)
    .filter((row) => row.status === "doing")
    .sort(
      (a, b) =>
        Date.parse(b.lastTouchedAt || b.updatedAt) -
        Date.parse(a.lastTouchedAt || a.updatedAt),
    );
  const shown = doing.slice(0, 3);
  const extra = Math.max(0, doing.length - shown.length);

  return (
    <section className="flex h-full flex-col gap-3.5 rounded-2xl border border-border bg-card px-5 py-[18px]">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className={AREA_LABEL}>In focus</p>
          <h2 className="mt-1 font-display text-2xl text-foreground">
            {item.title || "Untitled"}
          </h2>
        </div>
        <Link
          to={lifeAreaHref(dream, "tracker")}
          className="shrink-0 text-[13px] font-semibold text-accent-link"
        >
          All items →
        </Link>
      </div>
      {stats.leaves > 1 || stats.tickable ? (
        <div>
          <ProgressBar done={stats.doneLeaves} total={stats.leaves} />
          <p className="mt-1.5 text-[13px] text-muted">
            {stats.doneLeaves} of {stats.leaves}
          </p>
        </div>
      ) : null}
      {shown.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {shown.map((row) => (
            <li key={row.id} className="flex items-center justify-between gap-2 text-[15px]">
              <span className="font-semibold">{row.title || "Untitled"}</span>
              <button
                type="button"
                className={`${MIST} h-9 shrink-0 px-3 text-[13px]`}
                onClick={() =>
                  navigate(
                    queueTrackerFocus([
                      { id: row.id, title: row.title, lifeAreaId: row.lifeAreaId },
                    ]),
                  )
                }
              >
                <Timer className="size-3.5" aria-hidden />
                Focus
              </button>
            </li>
          ))}
          {extra > 0 ? (
            <li>
              <Link
                to={lifeAreaTrackerItemHref(dream, item)}
                className="text-[13px] text-muted"
              >
                + {extra} more
              </Link>
            </li>
          ) : null}
        </ul>
      ) : (
        <div className="flex flex-col items-start gap-2">
          <p className="text-sm text-muted">Nothing marked Doing</p>
          <Link
            to={lifeAreaTrackerItemHref(dream, item)}
            className={`${OUTLINE} h-10 px-4 text-sm`}
          >
            Choose what you're on
          </Link>
        </div>
      )}
      {keptPlan ? (
        <p className="text-[13px] text-foreground">If … then … {keptPlan}</p>
      ) : null}
    </section>
  );
}

function GoalsEmpty({ dreamId }: { dreamId: string }) {
  return (
    <section className="flex h-full flex-col gap-3 rounded-2xl border border-border bg-card px-5 py-[18px]">
      <p className="text-[15px] text-foreground">No goals here yet</p>
      <Link
        to={lifeAreaHrefById(dreamId, "tracker")}
        className="text-[13px] font-semibold text-accent-link"
      >
        New goal
      </Link>
    </section>
  );
}

function OtherGoalsCard({
  dreamId,
  goalIds,
  className = "",
}: {
  dreamId: string;
  goalIds: string[];
  className?: string;
}) {
  const store = loadIdeateStore();
  const tracker = itemsForArea(ensureTracker(store), dreamId);
  const rows = goalIds
    .map((id) => store.subtasks.find((s) => s.id === id))
    .filter((goal): goal is NonNullable<typeof goal> => Boolean(goal));
  if (rows.length === 0) return null;
  return (
    <section
      className={`flex flex-col rounded-2xl border border-border bg-card px-5 py-[18px] ${className}`}
    >
      <div className="flex items-baseline justify-between gap-3">
        <p className={AREA_LABEL}>Other goals</p>
        <Link
          to={lifeAreaHrefById(dreamId, "tracker")}
          className="text-[13px] text-muted"
        >
          New goal
        </Link>
      </div>
      <div className="mt-1">
        {rows.map((goal) => {
          const { done, total } = progressFor(store, goal);
          const item = tracker.find((t) => t.id === goal.id);
          return (
            <Link
              key={goal.id}
              to={lifeAreaHrefById(
                dreamId,
                `tracker/${encodeURIComponent(item ? trackerPathSlug(item) : goal.id)}`,
              )}
              className="flex items-center gap-3.5 border-t border-border py-2.5"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold text-foreground">
                  {goal.title}
                </span>
                <span className="mt-0.5 block text-xs leading-snug text-muted">
                  {done} of {total}
                </span>
              </span>
              <span className="hidden w-[90px] shrink-0 min-[360px]:block">
                <ProgressBar done={done} total={total} className="!h-[5px]" />
              </span>
              <span aria-hidden className="text-lg text-muted">
                ›
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

function MeditationsCard({
  lifeAreaId,
  className = "",
}: {
  lifeAreaId: string;
  className?: string;
}) {
  const { playItem } = useLibraryPlayer();
  const [rows, setRows] = useState<LibraryMeditationItem[]>([]);
  useEffect(() => {
    let cancel = false;
    void listLibraryMeditations()
      .then((items) => {
        if (cancel) return;
        setRows(
          items
            .filter((m) => !m.archived && !m.isDraft && m.lifeAreaId === lifeAreaId)
            .slice(0, 3),
        );
      })
      .catch(() => setRows([]));
    return () => {
      cancel = true;
    };
  }, [lifeAreaId]);
  return (
    <section
      className={`rounded-2xl border border-border bg-card px-5 py-[18px] ${className}`}
    >
      <div className="flex items-center justify-between">
        <p className={AREA_LABEL}>Meditations</p>
        <Link
          to={lifeAreaHrefById(lifeAreaId, "meditations")}
          className="text-[13px] text-muted"
        >
          See all
        </Link>
      </div>
      {rows.length === 0 ? (
        <p className="mt-3 text-sm italic text-muted">
          None yet. Use Create meditation when you have a vision written, or
          pick this life area in Create.
        </p>
      ) : (
      <div className="mt-3 flex flex-col gap-2.5 xl:flex-row">
        {rows.map((m) => (
          <div key={m.sk || m.s3Key} className="flex min-w-0 flex-1 flex-col gap-2">
          <div
            className="flex min-w-0 items-center gap-2.5 rounded-xl border border-border bg-background p-2.5"
          >
            <span className="size-[52px] shrink-0 overflow-hidden rounded-lg bg-accent-soft">
              {m.speakerPortraitUrl ? (
                <img
                  src={m.speakerPortraitUrl}
                  alt=""
                  className="size-full object-cover"
                />
              ) : null}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-display text-[15px] text-foreground">
                {m.title}
              </span>
              <span className="text-xs text-muted">
                {m.durationSeconds
                  ? `${Math.max(1, Math.round(m.durationSeconds / 60))} min · `
                  : ""}
                {m.meditationStyle || m.meditationType || "Meditation"}
              </span>
            </span>
            <button
              type="button"
              aria-label={`Play ${m.title}`}
              onClick={() => playItem(m)}
              className={`${MIST} size-8 shrink-0 text-sm`}
            >
              ▶
            </button>
          </div>
          <MeditationReflectionLink
            meditationId={meditationIdFromLibraryItem(m)}
            item={m}
          />
          </div>
        ))}
      </div>
      )}
    </section>
  );
}

function InsightCard({
  dream,
  onCheckIn,
  className = "",
}: {
  dream: PlanDream;
  onCheckIn: () => void;
  className?: string;
}) {
  const cached = readCachedInsight(dream.id);
  const latest = cached
    ? { createdAt: cached.createdAt, text: cached.text, sections: undefined }
    : (dream.insights ?? [])[0];
  if (!latest || insightQuiet(dream, latest.createdAt)) return null;
  const read = capWords(
    latest.sections?.find((s) => s.id === "summary")?.body || latest.text || "",
    25,
  );
  const working = capWords(
    latest.sections?.find((s) => s.id === "working")?.body || "",
    12,
  );
  const stalled = capWords(
    latest.sections?.find((s) => s.id === "not_working")?.body || "",
    12,
  );
  const last = dream.checkIns?.[0]?.createdAt;
  const ago = daysAgo(last);
  return (
    <section
      className={`rounded-2xl border border-border border-l-[3px] border-l-accent bg-card px-4 py-4 ${className}`}
    >
      <div className="flex items-center justify-between">
        <p className={AREA_LABEL}>
          Insight · {formatShortDate(latest.createdAt)}
        </p>
        <Link
          to={lifeAreaHref(dream, "insights")}
          className="text-xs text-muted"
          aria-label="Refresh on the Insights tab"
        >
          ↻
        </Link>
      </div>
      {read ? (
        <p className="mt-2 font-display text-[17px] italic text-foreground">
          <InsightText text={read} />
        </p>
      ) : null}
      {working ? (
        <p className="mt-2 text-[13px] text-foreground">
          <span className="text-accent-link">↑ </span>
          <span className="font-semibold">Working:</span>{" "}
          <InsightText text={working} />
        </p>
      ) : null}
      {stalled ? (
        <p className="mt-1 text-[13px] text-muted">
          → <span className="font-semibold">Stalled:</span>{" "}
          <InsightText text={stalled} />
        </p>
      ) : null}
      <div className="mt-3 flex items-center justify-between gap-2 border-t border-border pt-3 text-[13px]">
        <Link
          to={lifeAreaHref(dream, "insights")}
          className="font-semibold text-accent-link"
        >
          Full insights →
        </Link>
        <span className="text-muted">
          {ago == null ? "No check-in yet" : `Last check-in ${ago} days ago`}
          {" · "}
          <button
            type="button"
            onClick={onCheckIn}
            className="font-semibold text-accent-link"
          >
            Check in
          </button>
        </span>
      </div>
    </section>
  );
}

function ThoughtsCapture({
  dream,
  onPatch,
  className = "",
}: {
  dream: PlanDream;
  onPatch: (partial: Partial<PlanDream>) => void;
  className?: string;
}) {
  const [text, setText] = useState("");
  const [kind, setKind] = useState<ThoughtKind | null>(null);
  const latest = areaThoughts(dream)[0];

  function add() {
    const value = text.trim();
    if (!value) return;
    const entry = {
      id: newDreamId().replace(/^dream_/, "thought_"),
      text: value,
      createdAt: new Date().toISOString(),
      coachReply: "",
      kind: kind ?? guessThoughtKind(value),
    };
    onPatch({ dreamEntries: [...(dream.dreamEntries ?? []), entry] });
    setText("");
    setKind(null);
  }

  return (
    <section
      className={`rounded-2xl border border-border bg-card px-4 py-4 ${className}`}
    >
      <div className="flex items-center justify-between">
        <p className={AREA_LABEL}>Thoughts</p>
        <Link
          to={lifeAreaHref(dream, "thoughts")}
          className="text-[13px] font-semibold text-accent-link"
        >
          See all
        </Link>
      </div>
      <form
        className="mt-3 rounded-xl border border-border bg-background p-3"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={`What's on your mind about ${dream.title.trim() || "this"}?`}
          className="w-full bg-transparent text-base text-foreground outline-none placeholder:text-muted"
        />
      </form>
      {latest ? (
        <p className="mt-3 text-sm text-foreground">
          {latest.text}
          <span className="mt-1 block text-xs text-muted">
            {formatShortDate(latest.createdAt)}
            {latest.kind ? ` · ${latest.kind.replace(/_/g, " ")}` : ""}
          </span>
        </p>
      ) : null}
    </section>
  );
}
