/**
 * Life area Tracker tab (consciously-life-area-tracker).
 * Mobile-first cards, hide-done, item sheet. Keeps unlimited-depth data.
 */

import { Check, ChevronDown, ChevronRight, Plus } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ProgressBar } from "@/components/plan/life-area/kit";
import { SettingsSwitch } from "@/components/settings/settings-primitives";
import {
  APP_OVERLAY_PANEL_MOTION_CLASS,
  APP_OVERLAY_SCRIM_CLASS,
  useOverlayEnterExit,
} from "@/hooks/use-overlay-enter-exit";
import {
  readAccountLocalStorage,
  writeAccountLocalStorage,
} from "@/lib/account-scoped-storage";
import {
  mirrorTrackerDeleteToHeal,
  mirrorTrackerDoneToHeal,
  mirrorTrackerTitleToHeal,
} from "@/lib/heal-next-steps";
import { loadHealStore, saveHealStore } from "@/lib/heal-store";
import {
  isLifeAreaColorId,
  LIFE_AREA_COLORS,
} from "@/lib/ideate-life-area-colors";
import type { PlanDream } from "@/lib/plan-dreams";
import { loadIdeateStore, saveIdeateStore } from "@/lib/plan-ideate-store";
import {
  addTrackerItem,
  childrenOf,
  commitTracker,
  deleteTrackerItem,
  dueLabel,
  ensureTracker,
  itemsForArea,
  patchTrackerItem,
  rollup,
  toggleTrackerDone,
  trackerTargetLine,
  type TrackerItem,
  type TrackerStatus,
} from "@/lib/tracker-items";
import { useSearchParams } from "react-router-dom";

const HIDE_DONE_KEY = "mm_tracker_hide_done_v1";
/* Was: mm_tracker_project_open_v1 — same map, goals are top-level now. */
const PROJECT_OPEN_KEY = "mm_tracker_project_open_v1";
const DONE_FOLD_KEY = "mm_tracker_done_fold_v1";

const STATUS_SEGMENTS: { value: TrackerStatus | "not_started"; label: string }[] =
  [
    { value: "not_started", label: "Not started" },
    { value: "doing", label: "Doing" },
    { value: "done", label: "Done" },
  ];

function readBoolMap(key: string): Record<string, boolean> {
  try {
    const raw = readAccountLocalStorage(key);
    const parsed = raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeBoolMap(key: string, next: Record<string, boolean>) {
  try {
    writeAccountLocalStorage(key, JSON.stringify(next));
  } catch {
    /* */
  }
}

function readHideDone(): boolean {
  return readBoolMap(HIDE_DONE_KEY).global === true;
}

function writeHideDone(on: boolean) {
  writeBoolMap(HIDE_DONE_KEY, { ...readBoolMap(HIDE_DONE_KEY), global: on });
}

/** Every top-level Tracker card is a goal (consciously-manifest-positive-moment-goals).
 * Was: kind === "project" || has children.
 */
function isGoalTop(item: TrackerItem): boolean {
  return item.parentId == null;
}

function dueShort(iso: string | null): string {
  const label = dueLabel(iso);
  return label ? `Due ${label}` : "";
}

function toDateInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function fromDateInput(value: string): string | null {
  const v = value.trim();
  if (!v) return null;
  const d = new Date(`${v}T12:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

function statusForSheet(item: TrackerItem): TrackerStatus | "not_started" {
  if (item.status === "doing" || item.status === "done") return item.status;
  return "not_started";
}

export function LifeAreaTrackerTab({
  dream,
  itemId,
  onRefresh,
}: {
  dream: PlanDream;
  itemId: string | null;
  onRefresh: () => void;
}) {
  const [hideDone, setHideDone] = useState(readHideDone);
  const [projectOpen, setProjectOpen] = useState<Record<string, boolean>>(() =>
    readBoolMap(PROJECT_OPEN_KEY),
  );
  const [doneOpen, setDoneOpen] = useState<Record<string, boolean>>(() =>
    readBoolMap(DONE_FOLD_KEY),
  );
  const [sheetId, setSheetId] = useState<string | null>(null);
  const [sheetStack, setSheetStack] = useState<string[]>([]);
  const [freshId, setFreshId] = useState<string | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();

  useEffect(() => {
    const store = loadIdeateStore();
    const ensured = ensureTracker(store);
    if (ensured !== store) {
      saveIdeateStore(ensured);
      onRefresh();
    }
  }, [dream.id, onRefresh]);

  useEffect(() => {
    if (itemId) setSheetId(itemId);
  }, [itemId]);

  useEffect(() => {
    if (searchParams.get("newGoal") !== "1") return;
    addUnder(null, "goal");
    const next = new URLSearchParams(searchParams);
    next.delete("newGoal");
    next.delete("goalTitle");
    setSearchParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one-shot from deep link
  }, [dream.id]);

  const store = ensureTracker(loadIdeateStore());
  const items = itemsForArea(store, dream.id);
  const colorId = isLifeAreaColorId(dream.colorId) ? dream.colorId : "mist";
  const barColor = LIFE_AREA_COLORS[colorId].deep;

  const tops = useMemo(() => childrenOf(items, null), [items]);
  const goals = tops.filter((item) => isGoalTop(item));
  /* Was: loose tops that weren't projects.
  const loose = tops.filter((item) => !isProjectTop(item, items));
  */

  const total = items.length;
  const doneCount = items.filter((item) => item.status === "done").length;

  function mutate(recipe: Parameters<typeof commitTracker>[0]) {
    commitTracker(recipe);
    onRefresh();
  }

  function setHideDonePref(on: boolean) {
    setHideDone(on);
    writeHideDone(on);
  }

  function toggleProject(id: string) {
    setProjectOpen((prev) => {
      // Default open: missing key means open. Explicit false = folded.
      const open = prev[id] !== false;
      const next = { ...prev, [id]: !open };
      writeBoolMap(PROJECT_OPEN_KEY, next);
      return next;
    });
  }

  function isProjectExpanded(id: string): boolean {
    return projectOpen[id] !== false;
  }

  function toggleDoneFold(projectId: string) {
    setDoneOpen((prev) => {
      const next = { ...prev, [projectId]: !prev[projectId] };
      writeBoolMap(DONE_FOLD_KEY, next);
      return next;
    });
  }

  function markDone(item: TrackerItem) {
    const willDone = item.status !== "done";
    mutate((current) => toggleTrackerDone(current, item.id));
    if (item.sourceHealActionId) {
      saveHealStore(mirrorTrackerDoneToHeal(loadHealStore(), item.id, willDone));
    }
  }

  function addUnder(
    parentId: string | null,
    kind: "goal" | "project" | "task" | null = null,
  ) {
    let created = "";
    const resolvedKind =
      parentId == null && (kind === "project" || kind == null) ? "goal" : kind;
    mutate((current) => {
      const result = addTrackerItem(current, {
        lifeAreaId: dream.id,
        parentId,
        kind: resolvedKind,
        title: "",
      });
      created = result.id;
      return result.store;
    });
    if (parentId) {
      setProjectOpen((prev) => {
        const next = { ...prev, [parentId]: true };
        writeBoolMap(PROJECT_OPEN_KEY, next);
        return next;
      });
    }
    setFreshId(created);
    if (!parentId && (resolvedKind === "goal" || resolvedKind === "project")) {
      setProjectOpen((prev) => {
        const next = { ...prev, [created]: true };
        writeBoolMap(PROJECT_OPEN_KEY, next);
        return next;
      });
      openSheet(created);
    }
  }

  function finishTitle(item: TrackerItem, value: string) {
    const title = value.trim();
    if (!title) {
      mutate((current) => deleteTrackerItem(current, item.id));
      if (item.sourceHealActionId) {
        saveHealStore(mirrorTrackerDeleteToHeal(loadHealStore(), item.id));
      }
      if (sheetId === item.id) closeSheet();
      setFreshId(null);
      return;
    }
    mutate((current) => patchTrackerItem(current, item.id, { title }));
    if (item.sourceHealActionId) {
      saveHealStore(mirrorTrackerTitleToHeal(loadHealStore(), item.id, title));
    }
    setFreshId(null);
  }

  function openSheet(id: string, push = false) {
    if (push && sheetId) {
      setSheetStack((s) => [...s, sheetId]);
    } else {
      setSheetStack([]);
    }
    setSheetId(id);
  }

  function closeSheet() {
    if (sheetStack.length) {
      const prev = sheetStack[sheetStack.length - 1]!;
      setSheetStack((s) => s.slice(0, -1));
      setSheetId(prev);
      return;
    }
    setSheetId(null);
  }

  const sheetItem = sheetId
    ? items.find((row) => row.id === sheetId) ?? null
    : null;
  const sheetParent = sheetItem?.parentId
    ? items.find((row) => row.id === sheetItem.parentId) ?? null
    : null;

  return (
    <div className="flex flex-col gap-3.5 pb-8">
      <div className="flex items-center justify-between gap-3 px-0.5">
        <p className="text-[14px] text-muted">
          {doneCount} of {total} done
        </p>
        <label className="inline-flex items-center gap-2 text-[14px] text-foreground">
          Hide done
          <SettingsSwitch
            aria-label="Hide done"
            checked={hideDone}
            onCheckedChange={setHideDonePref}
          />
        </label>
      </div>

      {goals.map((goal) => {
        const open = isProjectExpanded(goal.id);
        const stats = rollup(items, goal.id);
        const kids = childrenOf(items, goal.id);
        const openKids = kids.filter((row) => row.status !== "done");
        const doneKids = kids.filter((row) => row.status === "done");
        const showDoneFold = !hideDone && doneKids.length > 0;
        const doneExpanded = doneOpen[goal.id] === true;
        const target = trackerTargetLine(goal);

        return (
          <section
            key={goal.id}
            className="rounded-2xl border border-border bg-card shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]"
          >
            <button
              type="button"
              className="flex w-full flex-col gap-2 px-4 py-3.5 text-left"
              onClick={() => toggleProject(goal.id)}
            >
              <span className="flex items-start gap-2">
                {open ? (
                  <ChevronDown
                    className="mt-0.5 size-4 shrink-0 text-muted"
                    strokeWidth={2}
                  />
                ) : (
                  <ChevronRight
                    className="mt-0.5 size-4 shrink-0 text-muted"
                    strokeWidth={2}
                  />
                )}
                <span className="min-w-0 flex-1">
                  <span className="block text-[16px] font-semibold leading-snug text-foreground">
                    {goal.title || "Untitled"}
                  </span>
                  {target ? (
                    <span className="mt-0.5 block text-[12.5px] text-muted">
                      {target}
                    </span>
                  ) : null}
                </span>
                <span className="shrink-0 text-[13px] text-muted">
                  {stats.doneLeaves} of {stats.leaves}
                </span>
              </span>
              <ProgressBar
                done={stats.doneLeaves}
                total={stats.leaves}
                barColor={barColor}
                className="!h-1"
              />
            </button>

            {open ? (
              <div className="border-t border-border px-2 pb-2 pt-1 sm:px-3">
                {openKids.map((item) => (
                  <ItemBlock
                    key={item.id}
                    item={item}
                    items={items}
                    depth={0}
                    hideDone={hideDone}
                    barColor={barColor}
                    freshId={freshId}
                    onFreshClear={() => setFreshId(null)}
                    onToggleDone={markDone}
                    onOpen={(id) => openSheet(id)}
                    onFinishTitle={finishTitle}
                  />
                ))}

                {showDoneFold ? (
                  <div>
                    <button
                      type="button"
                      className="flex w-full items-center gap-2 px-2 py-2.5 text-left"
                      onClick={() => toggleDoneFold(goal.id)}
                    >
                      {doneExpanded ? (
                        <ChevronDown
                          className="size-4 shrink-0 text-muted"
                          strokeWidth={2}
                        />
                      ) : (
                        <ChevronRight
                          className="size-4 shrink-0 text-muted"
                          strokeWidth={2}
                        />
                      )}
                      <span className="text-[14px] font-semibold text-muted">
                        {doneKids.length} done
                      </span>
                    </button>
                    {doneExpanded
                      ? doneKids.map((item) => (
                          <ItemBlock
                            key={item.id}
                            item={item}
                            items={items}
                            depth={0}
                            hideDone={false}
                            barColor={barColor}
                            freshId={freshId}
                            onFreshClear={() => setFreshId(null)}
                            onToggleDone={markDone}
                            onOpen={(id) => openSheet(id)}
                            onFinishTitle={finishTitle}
                          />
                        ))
                      : null}
                  </div>
                ) : null}

                <button
                  type="button"
                  className="flex w-full items-center gap-1.5 px-2 py-2.5 text-[14px] font-semibold text-[color:var(--accent,#c4a574)]"
                  onClick={() => addUnder(goal.id, "task")}
                >
                  <Plus className="size-3.5" strokeWidth={2} />
                  Add item
                </button>
              </div>
            ) : null}
          </section>
        );
      })}

      {/* Was: menu “New project or item” (consciously-manifest-positive-moment-goals). */}
      <button
        type="button"
        className="flex h-12 w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-border text-[14px] font-semibold text-[color:var(--accent,#c4a574)]"
        onClick={() => addUnder(null, "goal")}
      >
        <Plus className="size-3.5" strokeWidth={2} />
        New goal
      </button>

      <TrackerSheetFrame open={Boolean(sheetItem)} onClose={closeSheet}>
        {sheetItem ? (
          <TrackerItemSheet
            item={sheetItem}
            items={items}
            parentTitle={sheetParent?.title || null}
            barColor={barColor}
            onPatch={(patch) => {
              mutate((current) => patchTrackerItem(current, sheetItem.id, patch));
              if (patch.title != null && sheetItem.sourceHealActionId) {
                saveHealStore(
                  mirrorTrackerTitleToHeal(
                    loadHealStore(),
                    sheetItem.id,
                    patch.title,
                  ),
                );
              }
              if (
                patch.status !== undefined &&
                sheetItem.sourceHealActionId
              ) {
                saveHealStore(
                  mirrorTrackerDoneToHeal(
                    loadHealStore(),
                    sheetItem.id,
                    patch.status === "done",
                  ),
                );
              }
            }}
            onAddSub={() => {
              let created = "";
              mutate((current) => {
                const result = addTrackerItem(current, {
                  lifeAreaId: dream.id,
                  parentId: sheetItem.id,
                  kind: "task",
                  title: "",
                });
                created = result.id;
                return result.store;
              });
              openSheet(created, true);
              setFreshId(created);
            }}
            onOpenSub={(id) => openSheet(id, true)}
            onDelete={() => {
              const ok = window.confirm(
                `Delete “${sheetItem.title || "Untitled"}”?`,
              );
              if (!ok) return;
              mutate((current) => deleteTrackerItem(current, sheetItem.id));
              if (sheetItem.sourceHealActionId) {
                saveHealStore(
                  mirrorTrackerDeleteToHeal(loadHealStore(), sheetItem.id),
                );
              }
              closeSheet();
            }}
            freshTitle={freshId === sheetItem.id}
          />
        ) : null}
      </TrackerSheetFrame>
    </div>
  );
}

function TrackerSheetFrame({
  open,
  onClose,
  children,
}: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const { mounted, entered } = useOverlayEnterExit(open, "bottom");
  useEffect(() => {
    if (!mounted) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [mounted, onClose]);
  if (!mounted || typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-[80]">
      <button
        type="button"
        aria-label="Close"
        className={`absolute inset-0 ${APP_OVERLAY_SCRIM_CLASS} ${
          entered ? "opacity-100" : "opacity-0"
        }`}
        onClick={onClose}
      />
      <div
        className={`absolute inset-x-0 bottom-0 z-[1] max-h-[90dvh] overflow-y-auto rounded-t-[20px] border border-border bg-card px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-2 shadow-[0_-8px_30px_rgb(15_27_45_/_0.12)] ${APP_OVERLAY_PANEL_MOTION_CLASS} ${
          entered ? "translate-y-0" : "translate-y-full"
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-center pb-3 pt-1" aria-hidden>
          <span className="h-1 w-10 rounded-full bg-border" />
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

function ItemBlock({
  item,
  items,
  depth,
  hideDone,
  barColor,
  freshId,
  onFreshClear,
  onToggleDone,
  onOpen,
  onFinishTitle,
}: {
  item: TrackerItem;
  items: TrackerItem[];
  depth: number;
  hideDone: boolean;
  barColor: string;
  freshId: string | null;
  onFreshClear: () => void;
  onToggleDone: (item: TrackerItem) => void;
  onOpen: (id: string) => void;
  onFinishTitle: (item: TrackerItem, value: string) => void;
}) {
  if (hideDone && item.status === "done") return null;
  const kids = childrenOf(items, item.id);
  const showNested = depth === 0;
  const nested = showNested
    ? kids.filter((row) => !(hideDone && row.status === "done"))
    : [];
  const deeperCount = depth >= 1 ? kids.length : 0;

  return (
    <div>
      <ItemRow
        item={item}
        indent={depth > 0}
        barColor={barColor}
        deeperCount={deeperCount}
        fresh={freshId === item.id}
        onFreshClear={onFreshClear}
        onToggleDone={() => onToggleDone(item)}
        onOpen={() => onOpen(item.id)}
        onFinishTitle={(value) => onFinishTitle(item, value)}
      />
      {nested.map((child) => (
        <ItemBlock
          key={child.id}
          item={child}
          items={items}
          depth={1}
          hideDone={hideDone}
          barColor={barColor}
          freshId={freshId}
          onFreshClear={onFreshClear}
          onToggleDone={onToggleDone}
          onOpen={onOpen}
          onFinishTitle={onFinishTitle}
        />
      ))}
    </div>
  );
}

function ItemRow({
  item,
  indent,
  barColor,
  deeperCount,
  fresh,
  onFreshClear,
  onToggleDone,
  onOpen,
  onFinishTitle,
}: {
  item: TrackerItem;
  indent: boolean;
  barColor: string;
  deeperCount: number;
  fresh: boolean;
  onFreshClear: () => void;
  onToggleDone: () => void;
  onOpen: () => void;
  onFinishTitle: (value: string) => void;
}) {
  const done = item.status === "done";
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!fresh) return;
    inputRef.current?.focus();
  }, [fresh]);

  return (
    <div
      className={`flex items-start gap-2.5 rounded-xl px-2 py-2.5 ${
        indent ? "ml-7" : ""
      }`}
    >
      <button
        type="button"
        aria-label={done ? "Mark not started" : "Mark done"}
        onClick={(e) => {
          e.stopPropagation();
          onToggleDone();
        }}
        className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-[6px] border ${
          done
            ? "border-transparent text-white"
            : "border-border bg-card text-transparent"
        }`}
        style={done ? { backgroundColor: barColor } : undefined}
      >
        <Check className="size-3" strokeWidth={2.5} />
      </button>

      <button
        type="button"
        className="min-w-0 flex-1 text-left"
        onClick={onOpen}
      >
        {fresh ? (
          <input
            ref={inputRef}
            defaultValue={item.title}
            placeholder="Item title"
            className="w-full bg-transparent text-[15px] font-medium leading-snug text-foreground outline-none"
            onClick={(e) => e.stopPropagation()}
            onBlur={(e) => {
              onFinishTitle(e.target.value);
              onFreshClear();
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                (e.target as HTMLInputElement).blur();
              }
              if (e.key === "Escape") {
                e.preventDefault();
                onFinishTitle("");
              }
            }}
          />
        ) : (
          <span
            className={`block text-[15px] font-medium leading-snug ${
              done
                ? "text-muted line-through"
                : "text-foreground"
            }`}
          >
            {item.title || "Untitled"}
          </span>
        )}
        {item.status === "doing" || item.due || deeperCount > 0 ? (
          <span className="mt-1 flex flex-wrap items-center gap-2">
            {item.status === "doing" ? (
              <span className="inline-flex h-5 items-center rounded-full bg-accent-soft px-2 text-[11px] font-semibold text-accent-link">
                Doing
              </span>
            ) : null}
            {item.due ? (
              <span className="text-[12px] text-muted">{dueShort(item.due)}</span>
            ) : null}
            {deeperCount > 0 ? (
              <span className="text-[12px] text-muted">
                {deeperCount} sub-item{deeperCount === 1 ? "" : "s"}
              </span>
            ) : null}
          </span>
        ) : null}
      </button>
    </div>
  );
}

function TrackerItemSheet({
  item,
  items,
  parentTitle,
  barColor,
  onPatch,
  onAddSub,
  onOpenSub,
  onDelete,
  freshTitle,
}: {
  item: TrackerItem;
  items: TrackerItem[];
  parentTitle: string | null;
  barColor: string;
  onPatch: (patch: Partial<TrackerItem>) => void;
  onAddSub: () => void;
  onOpenSub: (id: string) => void;
  onDelete: () => void;
  freshTitle: boolean;
}) {
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const status = statusForSheet(item);
  const subs = childrenOf(items, item.id);

  useEffect(() => {
    if (!freshTitle) return;
    titleRef.current?.focus();
  }, [freshTitle, item.id]);

  return (
    <div className="flex flex-col gap-5 px-1 pb-2">
      {parentTitle ? (
        <p className="-mt-1 text-[13px] text-muted">{parentTitle}</p>
      ) : null}

      <textarea
        ref={titleRef}
        key={`title-${item.id}`}
        defaultValue={item.title}
        rows={2}
        placeholder="Title"
        className="w-full resize-none bg-transparent font-display text-[28px] leading-tight text-foreground outline-none"
        onBlur={(e) => {
          const next = e.target.value.trim();
          if (next !== item.title) onPatch({ title: next });
        }}
      />

      <div>
        <p className="text-[11px] font-bold uppercase tracking-[1.6px] text-muted">
          Status
        </p>
        <div
          role="group"
          aria-label="Status"
          className="mt-2 grid grid-cols-3 gap-0.5 rounded-xl border border-border bg-background p-0.5"
        >
          {STATUS_SEGMENTS.map((opt) => {
            const pressed = status === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                aria-pressed={pressed}
                onClick={() => {
                  if (opt.value === "not_started") {
                    onPatch({ status: null, completedAt: null });
                  } else if (opt.value === "done") {
                    onPatch({
                      status: "done",
                      completedAt: new Date().toISOString(),
                    });
                  } else {
                    onPatch({ status: "doing", completedAt: null });
                  }
                }}
                className={`rounded-lg px-2 py-2 text-[13px] font-semibold ${
                  pressed
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {item.parentId == null ? (
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[1.6px] text-muted">
            Target (optional)
          </p>
          <input
            key={`target-${item.id}`}
            type="text"
            defaultValue={item.plan ?? ""}
            placeholder="By June"
            className="mt-2 h-11 w-full rounded-xl border border-border bg-card px-3 text-[15px] text-foreground outline-none"
            onBlur={(e) => {
              const next = e.target.value.trim();
              if (next !== (item.plan ?? "").trim()) {
                onPatch({ plan: next || null });
              }
            }}
          />
          <p className="mt-1 text-[12px] text-muted">Free text or a date</p>
          <input
            type="date"
            value={toDateInput(item.due)}
            onChange={(e) => onPatch({ due: fromDateInput(e.target.value) })}
            className="mt-2 h-11 w-full rounded-xl border border-border bg-card px-3 text-[15px] text-foreground outline-none"
          />
        </div>
      ) : (
        <>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[1.6px] text-muted">
              Due
            </p>
            <input
              type="date"
              value={toDateInput(item.due)}
              onChange={(e) => onPatch({ due: fromDateInput(e.target.value) })}
              className="mt-2 h-11 w-full rounded-xl border border-border bg-card px-3 text-[15px] text-foreground outline-none"
            />
            {!item.due ? (
              <p className="mt-1 text-[12px] text-muted">No date</p>
            ) : null}
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[1.6px] text-muted">
              Notes
            </p>
            <textarea
              key={`notes-${item.id}`}
              defaultValue={item.plan ?? ""}
              rows={4}
              placeholder="Notes"
              className="mt-2 w-full resize-none rounded-xl border border-border bg-card px-3 py-2.5 text-[16px] leading-relaxed text-foreground outline-none"
              onBlur={(e) => {
                const next = e.target.value;
                if (next !== (item.plan ?? "")) onPatch({ plan: next || null });
              }}
            />
          </div>
        </>
      )}

      {subs.length > 0 ? (
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[1.6px] text-muted">
            Sub-items
          </p>
          <ul className="mt-2 flex flex-col gap-1">
            {subs.map((sub) => (
              <li key={sub.id}>
                <button
                  type="button"
                  className="flex w-full items-center gap-2 rounded-xl px-2 py-2 text-left"
                  onClick={() => onOpenSub(sub.id)}
                >
                  <span
                    className={`grid size-4 shrink-0 place-items-center rounded-[4px] border ${
                      sub.status === "done"
                        ? "border-transparent text-white"
                        : "border-border"
                    }`}
                    style={
                      sub.status === "done"
                        ? { backgroundColor: barColor }
                        : undefined
                    }
                  >
                    {sub.status === "done" ? (
                      <Check className="size-2.5" strokeWidth={2.5} />
                    ) : null}
                  </span>
                  <span
                    className={`min-w-0 flex-1 text-[15px] ${
                      sub.status === "done"
                        ? "text-muted line-through"
                        : "text-foreground"
                    }`}
                  >
                    {sub.title || "Untitled"}
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-muted" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="flex items-center justify-between gap-3 pt-1">
        <button
          type="button"
          className="inline-flex items-center gap-1 text-[14px] font-semibold text-[color:var(--accent,#c4a574)]"
          onClick={onAddSub}
        >
          <Plus className="size-3.5" strokeWidth={2} />
          Add sub-item
        </button>
        <button
          type="button"
          className="text-[14px] font-semibold text-red-600"
          onClick={onDelete}
        >
          Delete
        </button>
      </div>
    </div>
  );
}
