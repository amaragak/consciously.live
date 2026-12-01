/**
 * Manifest overview Focus card — week totals + History / Start session.
 */

import { Timer } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  FOCUS_HISTORY_HREF,
  FOCUS_TIMER_HREF,
} from "@/lib/focus-paths";
import {
  FOCUS_SESSION_HISTORY_CHANGED,
  groupFocusSessionsByDay,
  liveFocusLengthSec,
  localDayKeyFromIso,
  readFocusOutsideTicks,
  readFocusSessionHistory,
  type FocusDayGroup,
} from "@/lib/focus-session-history";
import { Link, useRouter } from "@/lib/spa-nav";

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

function weekKeys(now = new Date()): Set<string> {
  const start = startOfLocalWeek(now);
  const keys = new Set<string>();
  for (let i = 0; i < 7; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    keys.add(dayKey(d));
  }
  return keys;
}

function formatDuration(totalSec: number): string {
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
  let steps = 0;
  for (const g of groups) {
    if (!keys.has(g.dayKey)) continue;
    sessions += g.sessionCount;
    totalSec += g.totalSec;
    steps += g.goalsDone;
  }
  return { sessions, totalSec, steps };
}

export function ManifestoFocusCard({ compact = false }: { compact?: boolean }) {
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
    return weekTotals(groups, weekKeys());
  }, [tick]);

  const liveExtra = useMemo(() => {
    void tick;
    const keys = weekKeys();
    let extra = 0;
    for (const s of readFocusSessionHistory()) {
      if (s.status === "ended") continue;
      if (!keys.has(localDayKeyFromIso(s.startedAt))) continue;
      extra += liveFocusLengthSec(s);
    }
    return extra;
  }, [tick]);

  const timeLabel = formatDuration(totals.totalSec + liveExtra);
  const weekLine = `This week: ${totals.sessions} session${
    totals.sessions === 1 ? "" : "s"
  } · ${timeLabel} · ${totals.steps} step${totals.steps === 1 ? "" : "s"} ticked off`;

  return (
    <div
      className={`flex flex-col gap-3 rounded-2xl border border-border bg-card shadow-[0_2px_10px_rgb(15_27_45_/_0.04)] ${
        compact ? "px-4 py-3.5" : "px-[18px] py-4 sm:flex-row sm:items-center sm:gap-4"
      }`}
    >
      <div className="min-w-0 flex-1">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[1.4px] text-accent-link">
          <Timer className="size-[13px]" strokeWidth={2} aria-hidden />
          Focus
        </span>
        <p
          className={`mt-1 font-display leading-tight text-foreground ${
            compact ? "text-[17px]" : "text-[19px]"
          }`}
        >
          Work on what you&apos;re doing
        </p>
        <p className="mt-1 text-[13px] text-muted">{weekLine}</p>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <Link
          href={FOCUS_HISTORY_HREF}
          className="inline-flex h-9 cursor-pointer items-center rounded-full border border-border bg-card px-3.5 text-sm font-semibold text-foreground"
        >
          History
        </Link>
        <button
          type="button"
          onClick={() => router.push(FOCUS_TIMER_HREF)}
          className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold accent-fill-gradient text-on-accent"
        >
          <Timer className="size-3.5" strokeWidth={2} aria-hidden />
          Start focus session
        </button>
      </div>
    </div>
  );
}
