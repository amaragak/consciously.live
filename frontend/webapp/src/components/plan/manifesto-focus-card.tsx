/**
 * Manifest overview Focus card — compact week row + Start
 * (consciously-manifest-order-focus-vb).
 */

import { Timer } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { FOCUS_TIMER_HREF } from "@/lib/focus-paths";
import {
  FOCUS_SESSION_HISTORY_CHANGED,
  groupFocusSessionsByDay,
  liveFocusLengthSec,
  localDayKeyFromIso,
  readFocusOutsideTicks,
  readFocusSessionHistory,
  type FocusDayGroup,
  type FocusSessionRecord,
} from "@/lib/focus-session-history";
import { useRouter } from "@/lib/spa-nav";

function startOfLocalWeek(now = new Date()): Date {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const day = d.getDay(); // 0 Sun
  const mondayOffset = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + mondayOffset);
  d.setHours(0, 0, 0, 0);
  return d;
}

function dayKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function focusWeekKeys(now = new Date()): Set<string> {
  const start = startOfLocalWeek(now);
  const keys = new Set<string>();
  for (let i = 0; i < 7; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    keys.add(dayKey(d));
  }
  return keys;
}

export function formatFocusDuration(totalSec: number): string {
  const sec = Math.max(0, Math.round(totalSec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h <= 0) return `${m}m`;
  if (m <= 0) return `${h}h`;
  return `${h}h ${m}m`;
}

function weekTotals(groups: FocusDayGroup[], keys: Set<string>) {
  let sessions = 0;
  let totalSec = 0;
  for (const g of groups) {
    if (!keys.has(g.dayKey)) continue;
    sessions += g.sessionCount;
    totalSec += g.totalSec;
  }
  return { sessions, totalSec };
}

function sessionTouchesLifeArea(
  session: FocusSessionRecord,
  lifeAreaId: string,
): boolean {
  return session.goalsDone.some((g) => g.lifeAreaId === lifeAreaId);
}

/** Week session/time for one life area (goalsDone.lifeAreaId). */
export function focusWeekTotalsForLifeArea(lifeAreaId: string): {
  sessions: number;
  totalSec: number;
} {
  const keys = focusWeekKeys();
  const sessions = readFocusSessionHistory();
  let count = 0;
  let totalSec = 0;
  for (const s of sessions) {
    if (!keys.has(localDayKeyFromIso(s.startedAt))) continue;
    if (!sessionTouchesLifeArea(s, lifeAreaId)) continue;
    count += 1;
    totalSec +=
      s.status === "ended" ? s.lengthSec : liveFocusLengthSec(s);
  }
  return { sessions: count, totalSec };
}

export function ManifestoFocusCard({
  compact: _compact = false,
}: {
  /** @deprecated Always compact row (manifest-order-focus-vb). */
  compact?: boolean;
}) {
  void _compact;
  const router = useRouter();
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const sync = () => setTick((n) => n + 1);
    window.addEventListener("focus", sync);
    window.addEventListener("storage", sync);
    window.addEventListener(FOCUS_SESSION_HISTORY_CHANGED, sync);
    return () => {
      window.removeEventListener("focus", sync);
      window.removeEventListener("storage", sync);
      window.removeEventListener(FOCUS_SESSION_HISTORY_CHANGED, sync);
    };
  }, []);

  const totals = useMemo(() => {
    void tick;
    const sessions = readFocusSessionHistory();
    const outsideTicks = readFocusOutsideTicks();
    const groups = groupFocusSessionsByDay(sessions, outsideTicks);
    return weekTotals(groups, focusWeekKeys());
  }, [tick]);

  const liveExtra = useMemo(() => {
    void tick;
    const keys = focusWeekKeys();
    let extra = 0;
    for (const s of readFocusSessionHistory()) {
      if (s.status === "ended") continue;
      if (!keys.has(localDayKeyFromIso(s.startedAt))) continue;
      extra += liveFocusLengthSec(s);
    }
    return extra;
  }, [tick]);

  const timeLabel = formatFocusDuration(totals.totalSec + liveExtra);
  const weekLine = `This week: ${totals.sessions} session${
    totals.sessions === 1 ? "" : "s"
  } · ${timeLabel}`;

  /* Was: large "Work on what you're doing" + History + Start focus session
     (full card). History remains inside Focus. */

  return (
    <div className="flex items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
      <span
        className="grid size-9 shrink-0 place-items-center rounded-full bg-accent-soft text-accent-link"
        aria-hidden
      >
        <Timer className="size-4" strokeWidth={2} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-semibold text-foreground">Focus</p>
        <p className="truncate text-[13px] text-muted">{weekLine}</p>
      </div>
      <button
        type="button"
        onClick={() => router.push(FOCUS_TIMER_HREF)}
        className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold accent-fill-gradient text-on-accent"
      >
        <Timer className="size-3.5" strokeWidth={2} aria-hidden />
        Start
      </button>
    </div>
  );
}
