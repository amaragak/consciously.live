/**
 * Focus Timer tab chrome — navy paisley hero + goals card + sheets
 * (consciously-focus-paisley).
 */

import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { OverviewHeroFullBleed } from "@/components/overview-hero-fullbleed";
import { SegmentedPillTabs } from "@/components/segmented-pill-tabs";
import { SelectChevron } from "@/components/select-chevron";
import {
  FOCUS_SECTION_HREF,
  FOCUS_SECTION_TABS,
  type FocusSectionId,
} from "@/components/focus-section-chrome";
import {
  FocusStrikeTitle,
  TimerFace,
} from "@/components/focus-board";
import type {
  FocusDisplayId,
  FocusSessionPrefs,
  FocusTaskItem,
} from "@/lib/focus-timer-storage";
import {
  APP_MOBILE_TAB_BAR_CHANGED,
  getAppMobileTabBarState,
} from "@/lib/app-mobile-tab-bar";
import {
  APP_OVERLAY_PANEL_MOTION_CLASS,
  APP_OVERLAY_SCRIM_CLASS,
  overlayDurationClass,
  useOverlayEnterExit,
} from "@/hooks/use-overlay-enter-exit";
import {
  childrenOf,
  ensureTracker,
  type TrackerItem,
} from "@/lib/tracker-items";
import { lifeAreaColorToken } from "@/lib/ideate-life-area-colors";
import type { IdeateStoreV2 } from "@/lib/plan-ideate-store";

const FOCUS_CHIPS = [15, 25, 45, 60] as const;
const BREAK_CHIPS = [5, 10, 15] as const;
const STYLE_CHIPS: { id: FocusDisplayId; label: string }[] = [
  { id: "ring", label: "Ring" },
  { id: "bar", label: "Bar" },
  { id: "sun", label: "Sun" },
  { id: "digits", label: "Digits" },
];

export type AddGoalStep = "menu" | "new" | "tracker";

function styleLabel(id: FocusDisplayId): string {
  return STYLE_CHIPS.find((s) => s.id === id)?.label ?? "Ring";
}

function PaisleyTick({
  done,
  striking,
  label,
  onClick,
}: {
  done: boolean;
  striking?: boolean;
  label: string;
  onClick: () => void;
}) {
  const filled = done || Boolean(striking);
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="inline-flex size-[22px] shrink-0 cursor-pointer items-center justify-center rounded-full border-[1.5px] border-border bg-card"
      style={
        filled
          ? {
              background: "var(--success, #067647)",
              borderColor: "var(--success, #067647)",
              color: "#fff",
            }
          : undefined
      }
    >
      {filled ? (
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden>
          <path d="M5 12l5 5 9-10" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ) : null}
    </button>
  );
}

function HeroRingFace({
  size,
  remainingSec,
  progress,
  eyebrow,
}: {
  size: number;
  remainingSec: number;
  progress: number;
  eyebrow: string;
}) {
  const stroke = 6;
  const radius = (size - stroke) / 2;
  const circ = 2 * Math.PI * radius;
  const offset = circ * (1 - Math.min(1, Math.max(0, progress)));
  const mm = String(Math.floor(Math.max(0, remainingSec) / 60)).padStart(2, "0");
  const ss = String(Math.max(0, remainingSec) % 60).padStart(2, "0");
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="rgba(246,241,231,0.12)"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="#D9B87C"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={offset}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 px-3 text-center">
        <p className="text-[11px] font-semibold uppercase tracking-[1.4px] text-[#D9B87C]">
          {eyebrow}
        </p>
        <p className="font-display text-[44px] leading-none tracking-tight text-[#F6F1E7]">
          {mm}:{ss}
        </p>
      </div>
    </div>
  );
}

function SessionSheet({
  open,
  prefs,
  onChange,
  onClose,
}: {
  open: boolean;
  prefs: FocusSessionPrefs;
  onChange: (next: FocusSessionPrefs) => void;
  onClose: () => void;
}) {
  const { mounted, entered } = useOverlayEnterExit(open, "bottom");
  const motionMs = overlayDurationClass(entered, "bottom");
  const [customFocus, setCustomFocus] = useState(
    () => !FOCUS_CHIPS.includes(prefs.focusMinutes as (typeof FOCUS_CHIPS)[number]),
  );
  const [customBreak, setCustomBreak] = useState(
    () => !BREAK_CHIPS.includes(prefs.breakMinutes as (typeof BREAK_CHIPS)[number]),
  );

  useEffect(() => {
    if (!open) return;
    setCustomFocus(!FOCUS_CHIPS.includes(prefs.focusMinutes as (typeof FOCUS_CHIPS)[number]));
    setCustomBreak(!BREAK_CHIPS.includes(prefs.breakMinutes as (typeof BREAK_CHIPS)[number]));
  }, [open, prefs.focusMinutes, prefs.breakMinutes]);

  if (!mounted) return null;

  const chip = (on: boolean) =>
    on
      ? "border-transparent bg-[#0F1B2D] text-[#F6F1E7]"
      : "border-border bg-card text-foreground";

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center">
      <button
        type="button"
        aria-label="Close"
        className={`absolute inset-0 ${APP_OVERLAY_SCRIM_CLASS} ${motionMs} ${
          entered ? "opacity-100" : "opacity-0"
        }`}
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Session"
        className={`relative w-full max-w-lg rounded-t-[20px] border border-border bg-card px-5 pb-[max(16px,env(safe-area-inset-bottom))] pt-2 shadow-[0_-8px_28px_rgb(15_27_45_/_0.12)] ${APP_OVERLAY_PANEL_MOTION_CLASS} ${motionMs} ${
          entered ? "translate-y-0" : "translate-y-full"
        }`}
      >
        <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-border" aria-hidden />
        <h2 className="pb-4 font-display text-[22px] text-foreground">Session</h2>

        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <p className="text-[13px] font-semibold text-foreground">Focus</p>
            <div className="flex flex-wrap gap-2">
              {FOCUS_CHIPS.map((mins) => {
                const on = !customFocus && prefs.focusMinutes === mins;
                return (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => {
                      setCustomFocus(false);
                      onChange({ ...prefs, focusMinutes: mins });
                    }}
                    className={`inline-flex h-[34px] cursor-pointer items-center rounded-full border px-3.5 text-[14px] font-semibold ${chip(on)}`}
                  >
                    {mins} min
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setCustomFocus(true)}
                className={`inline-flex h-[34px] cursor-pointer items-center rounded-full border px-3.5 text-[14px] font-semibold ${chip(customFocus)}`}
              >
                Custom
              </button>
            </div>
            {customFocus ? (
              <label className="flex items-center gap-2 text-[13px] text-muted">
                Minutes
                <input
                  type="number"
                  min={1}
                  max={180}
                  value={prefs.focusMinutes}
                  onChange={(e) => {
                    const n = Math.max(1, Math.min(180, Number(e.target.value) || 1));
                    onChange({ ...prefs, focusMinutes: n });
                  }}
                  className="h-9 w-20 rounded-xl border border-border bg-card px-3 text-[15px] font-semibold text-foreground outline-none"
                />
              </label>
            ) : null}
          </div>

          <div className="flex flex-col gap-2">
            <p className="text-[13px] font-semibold text-foreground">Break</p>
            <div className="flex flex-wrap gap-2">
              {BREAK_CHIPS.map((mins) => {
                const on = !customBreak && prefs.breakMinutes === mins;
                return (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => {
                      setCustomBreak(false);
                      onChange({ ...prefs, breakMinutes: mins });
                    }}
                    className={`inline-flex h-[34px] cursor-pointer items-center rounded-full border px-3.5 text-[14px] font-semibold ${chip(on)}`}
                  >
                    {mins} min
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setCustomBreak(true)}
                className={`inline-flex h-[34px] cursor-pointer items-center rounded-full border px-3.5 text-[14px] font-semibold ${chip(customBreak)}`}
              >
                Custom
              </button>
            </div>
            {customBreak ? (
              <label className="flex items-center gap-2 text-[13px] text-muted">
                Minutes
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={prefs.breakMinutes}
                  onChange={(e) => {
                    const n = Math.max(1, Math.min(60, Number(e.target.value) || 1));
                    onChange({ ...prefs, breakMinutes: n });
                  }}
                  className="h-9 w-20 rounded-xl border border-border bg-card px-3 text-[15px] font-semibold text-foreground outline-none"
                />
              </label>
            ) : null}
          </div>

          <div className="flex flex-col gap-2">
            <p className="text-[13px] font-semibold text-foreground">Timer style</p>
            <div className="flex flex-wrap gap-2">
              {STYLE_CHIPS.map((s) => {
                const on = prefs.display === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => onChange({ ...prefs, display: s.id })}
                    className={`inline-flex h-[34px] cursor-pointer items-center rounded-full border px-3.5 text-[14px] font-semibold ${chip(on)}`}
                  >
                    {s.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="mt-5 flex items-center justify-between gap-3 border-t border-border pt-4">
          <p className="text-[15px] text-foreground">2-min meditation first</p>
          <button
            type="button"
            role="switch"
            aria-checked={prefs.meditateFirst}
            aria-label="2-min meditation first"
            onClick={() => onChange({ ...prefs, meditateFirst: !prefs.meditateFirst })}
            className="relative h-7 w-12 shrink-0 cursor-pointer rounded-full"
            style={{ background: prefs.meditateFirst ? "#0F1B2D" : "#D9D1C2" }}
          >
            <span
              className="absolute top-[3px] h-[22px] w-[22px] rounded-full bg-white shadow"
              style={{ left: prefs.meditateFirst ? 23 : 3 }}
            />
          </button>
        </div>
      </div>
    </div>
  );
}

function AddGoalSheet({
  step,
  onStep,
  onClose,
  taskInput,
  setTaskInput,
  onAddNew,
  ideateStore,
  existingIds,
  onAddTracker,
}: {
  step: AddGoalStep | null;
  onStep: (step: AddGoalStep) => void;
  onClose: () => void;
  taskInput: string;
  setTaskInput: (v: string) => void;
  onAddNew: () => void;
  ideateStore: IdeateStoreV2 | null;
  existingIds: Set<string>;
  onAddTracker: (item: TrackerItem) => void;
}) {
  const open = step != null;
  const { mounted, entered } = useOverlayEnterExit(open, "bottom");
  const motionMs = overlayDurationClass(entered, "bottom");

  const groups = useMemo(() => {
    if (!ideateStore) return [] as { areaId: string; title: string; color: string; items: TrackerItem[] }[];
    const ensured = ensureTracker(ideateStore);
    const areas = ensured.dreams.filter((d) => !d.completedAt);
    const items = ensured.trackerItems ?? [];
    const roots = childrenOf(items, null);
    const ordered: TrackerItem[] = [];
    const walk = (node: TrackerItem) => {
      ordered.push(node);
      childrenOf(items, node.id).forEach(walk);
    };
    roots.forEach(walk);
    const openItems = ordered.filter((item) => item.title.trim() && item.status !== "done");
    const doing = openItems
      .filter((item) => item.status === "doing")
      .sort(
        (a, b) =>
          Date.parse(b.lastTouchedAt || b.updatedAt) -
          Date.parse(a.lastTouchedAt || a.updatedAt),
      );
    const doingIds = new Set(doing.map((i) => i.id));
    const sorted = [...doing, ...openItems.filter((i) => !doingIds.has(i.id))];
    return areas
      .map((area) => {
        const areaItems = sorted.filter((i) => i.lifeAreaId === area.id);
        if (!areaItems.length) return null;
        return {
          areaId: area.id,
          title: area.title?.trim() || "Life area",
          color: lifeAreaColorToken(area.colorId).deep,
          items: areaItems,
        };
      })
      .filter(Boolean) as { areaId: string; title: string; color: string; items: TrackerItem[] }[];
  }, [ideateStore]);

  if (!mounted || !step) return null;

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center">
      <button
        type="button"
        aria-label="Close"
        className={`absolute inset-0 ${APP_OVERLAY_SCRIM_CLASS} ${motionMs} ${
          entered ? "opacity-100" : "opacity-0"
        }`}
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={
          step === "menu" ? "Add goal" : step === "new" ? "New goal" : "From your tracker"
        }
        className={`relative flex max-h-[min(85dvh,100%)] w-full max-w-lg flex-col overflow-hidden rounded-t-[20px] border border-border bg-card pb-[max(16px,env(safe-area-inset-bottom))] pt-2 shadow-[0_-8px_28px_rgb(15_27_45_/_0.12)] ${APP_OVERLAY_PANEL_MOTION_CLASS} ${motionMs} ${
          entered ? "translate-y-0" : "translate-y-full"
        }`}
      >
        <div className="mx-auto mb-2 h-1 w-10 shrink-0 rounded-full bg-border" aria-hidden />

        {step === "menu" ? (
          <div className="px-5 pb-3">
            <h2 className="pb-3 font-display text-[22px] text-foreground">Add goal</h2>
            <button
              type="button"
              onClick={() => onStep("new")}
              className="flex w-full cursor-pointer items-center gap-3 rounded-2xl py-3 text-left"
            >
              <span className="inline-flex size-[38px] shrink-0 items-center justify-center rounded-full bg-[#F0E6D4] text-[#8A6424]">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
                  <path d="M12 5v14M5 12h14" />
                </svg>
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold text-foreground">New goal</span>
                <span className="mt-0.5 block text-[12.5px] text-muted">
                  Type something to get done today
                </span>
              </span>
              <SelectChevron direction="right" className="shrink-0 text-muted" />
            </button>
            <button
              type="button"
              onClick={() => onStep("tracker")}
              className="flex w-full cursor-pointer items-center gap-3 rounded-2xl py-3 text-left"
            >
              <span className="inline-flex size-[38px] shrink-0 items-center justify-center rounded-full bg-[#F0E6D4] text-[#8A6424]">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
                  <path d="M4 7h16M4 12h16M4 17h10" />
                </svg>
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold text-foreground">
                  From your tracker
                </span>
                <span className="mt-0.5 block text-[12.5px] text-muted">
                  Pick from your life areas&apos; tracker items
                </span>
              </span>
              <SelectChevron direction="right" className="shrink-0 text-muted" />
            </button>
          </div>
        ) : null}

        {step === "new" ? (
          <div className="flex flex-col gap-4 px-5 pb-4">
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Back"
                onClick={() => onStep("menu")}
                className="inline-flex size-9 cursor-pointer items-center justify-center rounded-full text-foreground"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
                  <path d="M15 6l-6 6 6 6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
              <h2 className="font-display text-[22px] text-foreground">New goal</h2>
            </div>
            <input
              value={taskInput}
              onChange={(e) => setTaskInput(e.target.value)}
              placeholder="What do you want to get done?"
              aria-label="What do you want to get done?"
              autoFocus
              className="h-[46px] w-full rounded-xl border border-border bg-card px-3.5 text-[16px] text-foreground outline-none placeholder:text-muted"
              onKeyDown={(e) => {
                if (e.key === "Enter") onAddNew();
              }}
            />
            <button
              type="button"
              disabled={!taskInput.trim()}
              onClick={onAddNew}
              className="inline-flex h-12 w-full cursor-pointer items-center justify-center rounded-full bg-accent-button text-[15px] font-semibold text-on-accent disabled:cursor-default disabled:opacity-45"
            >
              Add goal
            </button>
          </div>
        ) : null}

        {step === "tracker" ? (
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex shrink-0 items-center gap-2 px-5 pb-1">
              <button
                type="button"
                aria-label="Back"
                onClick={() => onStep("menu")}
                className="inline-flex size-9 cursor-pointer items-center justify-center rounded-full text-foreground"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
                  <path d="M15 6l-6 6 6 6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
              <h2 className="font-display text-[22px] text-foreground">From your tracker</h2>
            </div>
            <p className="shrink-0 px-5 pb-3 text-[12.5px] text-muted">
              Your Doing items first, then the rest.
            </p>
            <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-4">
              {groups.length === 0 ? (
                <p className="py-8 text-center text-[14px] text-muted">Nothing in the Tracker yet.</p>
              ) : (
                groups.map((group) => (
                  <div key={group.areaId} className="mb-4">
                    <div className="mb-1.5 flex items-center gap-2">
                      <span
                        className="size-2.5 shrink-0 rounded-full"
                        style={{ background: group.color }}
                        aria-hidden
                      />
                      <p className="text-[10px] font-semibold uppercase tracking-[1.4px] text-[#8A6424]">
                        {group.title}
                      </p>
                    </div>
                    {group.items.map((item) => {
                      const added = existingIds.has(item.id);
                      return (
                        <div
                          key={item.id}
                          className="flex items-center gap-3 border-t border-border py-3 first:border-t-0"
                        >
                          <p className="min-w-0 flex-1 text-[15px] text-foreground">{item.title}</p>
                          <button
                            type="button"
                            disabled={added}
                            onClick={() => onAddTracker(item)}
                            className="inline-flex h-8 shrink-0 cursor-pointer items-center rounded-full border border-border px-3 text-[13px] font-semibold text-foreground disabled:cursor-default disabled:opacity-50"
                          >
                            {added ? "Added" : "Add"}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ))
              )}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function FocusTimerPaisleyLayout({
  mode,
  prefs,
  remainingSec,
  durationSec,
  progress,
  running,
  meditateGate,
  tasks,
  strikingIds,
  taskInput,
  setTaskInput,
  ideateStore,
  onToggleGoal,
  onPrimary,
  onRestart,
  onSkip,
  onSavePrefs,
  onAddNewGoal,
  onAddTrackerItem,
  onFullscreen,
  onPrepareAdd,
}: {
  mode: "focus" | "shortBreak" | "longBreak";
  prefs: FocusSessionPrefs;
  remainingSec: number;
  durationSec: number;
  progress: number;
  running: boolean;
  meditateGate: boolean;
  tasks: FocusTaskItem[];
  strikingIds: ReadonlySet<string>;
  taskInput: string;
  setTaskInput: (v: string) => void;
  ideateStore: IdeateStoreV2 | null;
  onToggleGoal: (id: string) => void;
  onPrimary: () => void;
  onRestart: () => void;
  onSkip: () => void;
  onSavePrefs: (next: FocusSessionPrefs) => void;
  onAddNewGoal: () => void;
  onAddTrackerItem: (item: TrackerItem) => void;
  onFullscreen: () => void;
  onPrepareAdd?: () => void;
}) {
  const navigate = useNavigate();
  const [sessionOpen, setSessionOpen] = useState(false);
  const [addStep, setAddStep] = useState<AddGoalStep | null>(null);
  const [shortPhone, setShortPhone] = useState(false);
  const [tabClearance, setTabClearance] = useState(
    () => getAppMobileTabBarState().offsetPx || 84,
  );

  useEffect(() => {
    const measure = () => setShortPhone(window.innerHeight < 700);
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  useEffect(() => {
    const sync = () => {
      const s = getAppMobileTabBarState();
      setTabClearance(s.visible ? s.offsetPx : 84);
    };
    sync();
    window.addEventListener(APP_MOBILE_TAB_BAR_CHANGED, sync);
    return () => window.removeEventListener(APP_MOBILE_TAB_BAR_CHANGED, sync);
  }, []);

  const ringSize = shortPhone ? 160 : 190;
  const phaseBreak = mode !== "focus";
  const phaseMins = phaseBreak
    ? mode === "longBreak"
      ? prefs.longBreakMinutes
      : prefs.breakMinutes
    : prefs.focusMinutes;
  const eyebrow = `${phaseBreak ? "Break" : "Focus"} · ${phaseMins} min`;
  const paused = !running && remainingSec > 0 && remainingSec < durationSec;
  const primaryLabel = running
    ? "Pause"
    : meditateGate
      ? "Writing…"
      : paused
        ? "Resume"
        : "Start";
  const doneCount = tasks.filter((t) => t.done).length;
  const existingIds = useMemo(
    () => new Set(tasks.map((t) => t.ideateId).filter((id): id is string => Boolean(id))),
    [tasks],
  );

  const heroBtn =
    "inline-flex size-11 cursor-pointer items-center justify-center rounded-full text-[#F6F1E7] disabled:cursor-default disabled:opacity-35";
  const heroBtnBg = { background: "rgba(246,241,231,0.10)" } as const;

  return (
    <div
      className="relative flex min-h-0 w-full flex-1 flex-col overflow-hidden"
      style={{ paddingBottom: tabClearance + 12 }}
    >
      <OverviewHeroFullBleed
        aria-label="Focus timer"
        className="shrink-0"
        contentClassName="!px-[22px] !pb-4 !pt-[calc(var(--app-header-h)+0.75rem)]"
      >
        <div className="flex flex-col items-center gap-2.5">
          <SegmentedPillTabs
            aria-label="Focus section"
            value="timer"
            equalWidth
            onChange={(id) => navigate(FOCUS_SECTION_HREF[id as FocusSectionId])}
            options={FOCUS_SECTION_TABS}
            className="w-full border-0 bg-white/10 p-1"
            idleClassName="h-[34px] text-[14px] font-semibold text-white/75"
            selectedClassName="h-[34px] bg-[#F6F1E7] text-[14px] font-semibold text-[#0F1B2D]"
          />

          <div className="relative flex w-full flex-col items-center gap-2.5">
            <button
              type="button"
              aria-label="Full screen"
              onClick={onFullscreen}
              className="absolute right-0 top-0 z-[1] cursor-pointer text-white/80"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden>
                <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
              </svg>
            </button>

            <div
              className="flex items-center justify-center"
              style={{ width: ringSize, height: ringSize }}
            >
              {prefs.display === "ring" ? (
                <HeroRingFace
                  size={ringSize}
                  remainingSec={remainingSec}
                  progress={progress}
                  eyebrow={eyebrow}
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center gap-1">
                  <p className="text-[11px] font-semibold uppercase tracking-[1.4px] text-[#D9B87C]">
                    {eyebrow}
                  </p>
                  <TimerFace
                    display={prefs.display}
                    remainingSec={remainingSec}
                    durationSec={durationSec}
                    progress={progress}
                    light
                    fit={{ width: ringSize, height: ringSize - 28 }}
                  />
                </div>
              )}
            </div>

            <div className="flex items-center justify-center gap-4">
              <button
                type="button"
                aria-label="Restart"
                disabled={!running}
                onClick={onRestart}
                className={heroBtn}
                style={heroBtnBg}
              >
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M4 12a8 8 0 1 0 8-8 8 8 0 0 0-6 2.7" />
                  <path d="M4 4v4h4" />
                </svg>
              </button>
              <button
                type="button"
                onClick={onPrimary}
                disabled={!running && meditateGate}
                className="inline-flex h-12 shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full bg-accent-button px-[30px] text-[16px] font-semibold text-on-accent disabled:cursor-default disabled:opacity-60"
              >
                {running ? (
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden>
                    <path d="M8 5v14M16 5v14" />
                  </svg>
                ) : (
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                    <path d="M8 5v14l11-7z" />
                  </svg>
                )}
                {primaryLabel}
              </button>
              <button
                type="button"
                aria-label="Skip"
                disabled={!running}
                onClick={onSkip}
                className={heroBtn}
                style={heroBtnBg}
              >
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M6 5l9 7-9 7z" />
                  <path d="M18 5v14" />
                </svg>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setSessionOpen(true)}
              className="inline-flex cursor-pointer items-center gap-1 text-[13px] text-white/70"
            >
              <span>
                {prefs.focusMinutes} min focus · {prefs.breakMinutes} min break ·{" "}
                {styleLabel(prefs.display)}
              </span>
              <SelectChevron className="opacity-70" />
            </button>
          </div>
        </div>
      </OverviewHeroFullBleed>

      <section className="mx-4 mt-3 flex min-h-0 flex-1 flex-col overflow-hidden rounded-[18px] border border-border bg-card p-3.5 shadow-[0_2px_12px_rgba(15,27,45,0.05)]">
        <div className="flex shrink-0 items-center gap-2">
          <p className="text-[11px] font-semibold uppercase tracking-[1.4px] text-[#8A6424]">
            Today&apos;s goals
          </p>
          <div className="ml-auto flex items-center gap-2">
            {tasks.length > 0 ? (
              <p className="text-[13px] text-muted">
                {doneCount} of {tasks.length} done
              </p>
            ) : null}
            <button
              type="button"
              onClick={() => {
                onPrepareAdd?.();
                setAddStep("menu");
              }}
              className="inline-flex h-[30px] cursor-pointer items-center gap-1 rounded-full bg-accent-button px-3 text-[13.5px] font-semibold text-on-accent"
            >
              <span aria-hidden>+</span> Add
            </button>
          </div>
        </div>

        <div
          className="mt-2 min-h-0 flex-1 overflow-y-auto"
          style={{
            maskImage: "linear-gradient(to bottom, #000 0%, #000 calc(100% - 24px), transparent 100%)",
            WebkitMaskImage:
              "linear-gradient(to bottom, #000 0%, #000 calc(100% - 24px), transparent 100%)",
          }}
        >
          {tasks.length === 0 ? (
            <p className="py-4 text-[14px] text-muted">No goals for today yet.</p>
          ) : (
            <ul>
              {tasks.map((task) => {
                const striking = strikingIds.has(task.id);
                return (
                  <li
                    key={task.id}
                    className="flex items-center gap-3 border-b border-border py-3 last:border-b-0"
                  >
                    <PaisleyTick
                      done={task.done}
                      striking={striking}
                      label={task.done ? `Untick ${task.text}` : `Tick ${task.text}`}
                      onClick={() => onToggleGoal(task.id)}
                    />
                    {task.done ? (
                      <span className="min-w-0 flex-1 text-[15px] text-muted line-through">
                        {task.text}
                      </span>
                    ) : (
                      <FocusStrikeTitle
                        text={task.text}
                        striking={striking}
                        className="min-w-0 flex-1 text-[15px]"
                      />
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>

      <SessionSheet
        open={sessionOpen}
        prefs={prefs}
        onChange={onSavePrefs}
        onClose={() => setSessionOpen(false)}
      />
      <AddGoalSheet
        step={addStep}
        onStep={setAddStep}
        onClose={() => setAddStep(null)}
        taskInput={taskInput}
        setTaskInput={setTaskInput}
        onAddNew={() => {
          onAddNewGoal();
          setAddStep(null);
        }}
        ideateStore={ideateStore}
        existingIds={existingIds}
        onAddTracker={(item) => onAddTrackerItem(item)}
      />
    </div>
  );
}
