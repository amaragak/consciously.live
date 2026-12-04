/**
 * Heal Insights mini card + full page (consciously-heal-mood-slider).
 * Chart axis / gold step line: consciously-heal-chart-orientation-v2.
 */

import { useMemo, useState } from "react";
import {
  availableInsightRanges,
  buildMoodStepSegments,
  defaultInsightRange,
  feelingStateHistoryRows,
  formatInsightDay,
  formatStateHistoryLine,
  HEAL_INSIGHTS_RANGE_LABEL,
  journalBarsForItem,
  MOOD_EMPTY_NOTE,
  moodChartWindow,
  moodEventsForItem,
  moodHasSingleValue,
  moodSeriesForRange,
  netChangeLine,
  recentFeelingCheckinRows,
  recentMoodChangeRows,
  type HealInsightsRangeId,
  type MoodEvent,
} from "@/lib/heal-insights";
import { HEAL_SETUP_GOLD } from "@/lib/heal-setup-kinds";
import type { HealItem, HealStoreV1, QualityFeelingState } from "@/lib/heal-store";

const CHART_GOLD = HEAL_SETUP_GOLD;

const STATE_LABEL: Record<QualityFeelingState, string> = {
  not_yet: "Not yet",
  coming_back: "Coming back",
  back: "Back",
};

const STATE_DOT: Record<QualityFeelingState, string> = {
  not_yet: "bg-[rgb(15_27_45_/_0.28)]",
  coming_back: "bg-[#C8A46A]",
  back: "bg-[var(--success,#3d8b6e)]",
};

/* Was: rangeWindow anchored to now (first value often sat at the right). */

export function MoodStepChart({
  events,
  range,
  height = 120,
  compact = false,
}: {
  events: MoodEvent[];
  range: HealInsightsRangeId;
  height?: number;
  /** Mini card: gridlines + ticks at 1, 3, 5 only. */
  compact?: boolean;
}) {
  const w = 280;
  const padL = 30;
  const padR = 8;
  const padT = 10;
  const padB = 22;
  const innerW = w - padL - padR;
  const innerH = height - padT - padB;
  /* Was: carryingEnds rotated “Overwhelmed / Less hold” instead of Mood. */
  const tickValues = compact ? [5, 3, 1] : [5, 4, 3, 2, 1];
  const now = Date.now();
  const single = moodHasSingleValue(events);
  const series = moodSeriesForRange(events, range, now);
  const { min, max } = moodChartWindow(range, events, now);
  const span = Math.max(1, max - min);
  // Line only with 2+ values total; held value still plots markers + hold.
  const { segments, markers } = single
    ? {
        segments: [] as ReturnType<typeof buildMoodStepSegments>["segments"],
        markers: series.map((e) => ({
          at: Date.parse(e.at),
          mood: e.mood,
          kind: e.kind,
        })),
      }
    : buildMoodStepSegments(series, Math.min(max, now));

  const xOf = (at: number) => padL + ((at - min) / span) * innerW;
  /* Mood 5 at top, 1 at bottom — higher is always better. */
  const yOf = (mood: number) => padT + ((5 - mood) / 4) * innerH;

  const dayCount = Math.max(2, Math.round(span / 86400000));
  const dayMarks = Array.from({ length: dayCount + 1 }, (_, i) => {
    const at = min + i * (span / dayCount);
    const afterToday = at > now + 12 * 3600000;
    const hasData = markers.some(
      (m) => Math.abs(m.at - at) < 12 * 3600000,
    );
    return { at, hasData, afterToday };
  });

  const weekTicks =
    range === "week"
      ? Array.from({ length: 7 }, (_, i) => {
          const d = new Date(min + (i + 0.5) * (span / 7));
          return d.toLocaleDateString(undefined, { weekday: "short" }).slice(0, 3);
        })
      : null;

  const startLabel = series[0] ? formatInsightDay(series[0].at) : "";
  const endLabel = formatInsightDay(new Date(Math.min(max, now)).toISOString());

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${w} ${height}`}
        className="w-full"
        role="img"
        aria-label="Mood over time"
      >
        {tickValues.map((v) => {
          const y = yOf(v);
          return (
            <g key={v}>
              <line
                x1={padL}
                y1={y}
                x2={w - padR}
                y2={y}
                stroke="rgb(15 27 45 / 0.12)"
                strokeWidth="1"
              />
              <text
                x={padL - 6}
                y={y + 3}
                textAnchor="end"
                className="fill-muted"
                style={{ fontSize: 10 }}
              >
                {v}
              </text>
            </g>
          );
        })}
        <text
          x={10}
          y={height / 2}
          textAnchor="middle"
          className="fill-muted"
          style={{ fontSize: 10 }}
          transform={`rotate(-75 10 ${height / 2})`}
        >
          Mood
        </text>
        {/* Faint empty-day stubs (incl. days after today on new-user windows). */}
        {dayMarks.map((d, i) =>
          d.hasData ? null : (
            <circle
              key={`empty-${i}`}
              cx={xOf(d.at)}
              cy={padT + innerH + 4}
              r={1.6}
              fill={
                d.afterToday
                  ? "rgb(15 27 45 / 0.08)"
                  : "rgb(15 27 45 / 0.14)"
              }
            />
          ),
        )}
        {segments.map((seg, si) => {
          const pts = seg.points
            .map((p) => `${xOf(p.at)},${yOf(p.mood)}`)
            .join(" ");
          return (
            <polyline
              key={`seg-${si}`}
              points={pts}
              fill="none"
              stroke={CHART_GOLD}
              strokeWidth="2"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          );
        })}
        {markers
          .filter((m) => m.kind === "change")
          .map((m) => (
            <circle
              key={`${m.kind}-${m.at}-${m.mood}`}
              cx={xOf(m.at)}
              cy={yOf(m.mood)}
              r={3.5}
              fill={CHART_GOLD}
              stroke={CHART_GOLD}
              strokeWidth={0}
            />
          ))}
        {/* Was: hollow Confirmed dots (kind === "confirm"). */}
      </svg>
      {weekTicks ? (
        <div className="mt-0.5 flex justify-between px-1 text-[10px] text-muted">
          {weekTicks.map((t, i) => (
            <span key={`${t}-${i}`}>{t}</span>
          ))}
        </div>
      ) : startLabel || endLabel ? (
        <div className="mt-0.5 flex justify-between px-1 text-[11px] text-muted">
          <span>{startLabel}</span>
          <span>{endLabel}</span>
        </div>
      ) : null}
    </div>
  );
}

/* Was: Changed / Confirmed legend (mood-slider). One dot kind only now
   (consciously-heal-no-stale-journal-links-v2).
function MoodLegend() {
  return (
    <div className="mt-2 flex items-center gap-4 text-[12px] text-muted">
      <span className="inline-flex items-center gap-1.5">
        <span className="size-2.5 rounded-full" style={{ backgroundColor: CHART_GOLD }} />
        Changed
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span
          className="size-2.5 rounded-full border-[1.5px] bg-transparent"
          style={{ borderColor: CHART_GOLD }}
        />
        Confirmed
      </span>
    </div>
  );
}
*/

/**
 * Full mood chart on the item page (consciously-heal-chart-inline-lost-hero).
 * Was: compact tap-through Insights mini card → HealInsightsPage.
 */
export function HealInsightsMiniCard({
  store,
  item,
  onOpen: _onOpen,
  carrying = false,
}: {
  store: HealStoreV1;
  item: HealItem;
  /** @deprecated Insights page removed — kept for call-site compat. */
  onOpen?: () => void;
  /** Carrying-it: no summary line (consciously-heal-carrying-it-v2). */
  carrying?: boolean;
}) {
  void _onOpen;
  const events = moodEventsForItem(store, item.id);
  const ranges = availableInsightRanges(events);
  const [range, setRange] = useState<HealInsightsRangeId>(() =>
    defaultInsightRange(ranges),
  );
  const activeRange = ranges.includes(range)
    ? range
    : defaultInsightRange(ranges);
  const line = netChangeLine(events, activeRange);
  if (!events.length && !carrying) return null;

  return (
    <section className="rounded-2xl border border-border bg-card p-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
      <h2 className="text-xs font-semibold uppercase tracking-[1.6px] text-accent-strong">
        How you&apos;ve been doing
        {/* Was: "Insights" / "Last 3 months ›" tap-through */}
      </h2>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {ranges.map((id) => {
          const on = id === activeRange;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setRange(id)}
              className={`cursor-pointer rounded-full px-3 py-1.5 text-[13px] font-semibold ${
                on
                  ? "bg-[#1E232E] text-[#F3EDE2]"
                  : "bg-[rgb(15_27_45_/_0.06)] text-foreground"
              }`}
            >
              {HEAL_INSIGHTS_RANGE_LABEL[id]}
            </button>
          );
        })}
      </div>
      <div className="mt-4">
        {events.length ? (
          <>
            <MoodStepChart
              events={events}
              range={activeRange}
              height={160}
            />
            {/* Was: <MoodLegend /> */}
            {!carrying ? (
              <p className="mt-3 text-[14px] leading-snug text-foreground">
                {line ?? MOOD_EMPTY_NOTE}
              </p>
            ) : null}
          </>
        ) : (
          <p className="text-sm text-muted">{MOOD_EMPTY_NOTE}</p>
        )}
      </div>
    </section>
  );
}

export function HealInsightsPage({
  store,
  item,
  onBack,
  carrying = false,
}: {
  store: HealStoreV1;
  item: HealItem;
  onBack: () => void;
  carrying?: boolean;
}) {
  const events = moodEventsForItem(store, item.id);
  const ranges = availableInsightRanges(events);
  const [range, setRange] = useState<HealInsightsRangeId>(() =>
    defaultInsightRange(ranges),
  );
  const activeRange = ranges.includes(range)
    ? range
    : defaultInsightRange(ranges);

  const line = netChangeLine(events, activeRange);
  const feelingRows = feelingStateHistoryRows(store, item);
  const journalBars = journalBarsForItem(item);
  const maxJ = Math.max(1, ...journalBars.map((b) => b.count), 1);
  const recent = useMemo(
    () => recentMoodChangeRows(store, item),
    [store, item],
  );
  const feelingCheckins = useMemo(
    () => recentFeelingCheckinRows(store, item),
    [store, item],
  );

  return (
    <div className="mx-auto flex w-full max-w-lg flex-col gap-5">
      <button
        type="button"
        className="hidden cursor-pointer text-[13px] font-semibold text-accent-strong lg:inline-flex"
        onClick={onBack}
      >
        ← {item.title}
      </button>
      <h1 className="hidden font-display text-[28px] leading-tight lg:block">
        Insights
      </h1>

      <section className="rounded-2xl border border-border bg-card p-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
        <h2 className="text-xs font-semibold uppercase tracking-[1.6px] text-accent-strong">
          {carrying ? "How you've been doing" : "Mood"}
          {/* Was (carrying): "How heavy it's been" */}
        </h2>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {ranges.map((id) => {
            const on = id === activeRange;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setRange(id)}
                className={`cursor-pointer rounded-full px-3 py-1.5 text-[13px] font-semibold ${
                  on
                    ? "bg-[#1E232E] text-[#F3EDE2]"
                    : "bg-[rgb(15_27_45_/_0.06)] text-foreground"
                }`}
              >
                {HEAL_INSIGHTS_RANGE_LABEL[id]}
              </button>
            );
          })}
        </div>
        <div className="mt-4">
          {events.length ? (
            <>
              <MoodStepChart
                events={events}
                range={activeRange}
                height={160}
              />
              {/* Was: <MoodLegend /> */}
              {!carrying ? (
                <p className="mt-3 text-[14px] leading-snug text-foreground">
                  {line ?? MOOD_EMPTY_NOTE}
                </p>
              ) : null}
            </>
          ) : (
            <p className="text-sm text-muted">{MOOD_EMPTY_NOTE}</p>
          )}
        </div>
      </section>

      {!carrying && feelingRows.some((r) => r.changes.length) ? (
        <section className="rounded-2xl border border-border bg-card p-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
          <h2 className="text-xs font-semibold uppercase tracking-[1.6px] text-accent-strong">
            The feelings to find again
          </h2>
          <ul className="mt-3 space-y-4">
            {feelingRows.map((row) => {
              const lines = formatStateHistoryLine(row.changes);
              if (!lines.length) return null;
              return (
                <li key={row.qualityId}>
                  <p className="text-[15px] font-medium text-foreground">
                    {row.label}
                  </p>
                  <ul className="mt-1.5 space-y-1">
                    {lines.map((lineRow, i) => (
                      <li
                        key={`${row.qualityId}-${i}-${lineRow.date}`}
                        className="flex flex-wrap items-center gap-1.5 text-[13px]"
                      >
                        {lineRow.from ? (
                          <>
                            <StatePill state={lineRow.from} />
                            <span className="text-muted" aria-hidden>
                              →
                            </span>
                          </>
                        ) : null}
                        <StatePill state={lineRow.to} />
                        <span className="text-muted">
                          {lineRow.from
                            ? lineRow.date
                            : `since ${lineRow.date}`}
                        </span>
                      </li>
                    ))}
                  </ul>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {journalBars.length ? (
        <section className="rounded-2xl border border-border bg-card p-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
          <h2 className="text-xs font-semibold uppercase tracking-[1.6px] text-accent-strong">
            In your journal
          </h2>
          <div className="mt-3 flex items-end gap-2">
            {journalBars.map((b) => (
              <div
                key={b.key}
                className="flex min-w-0 flex-1 flex-col items-center gap-1"
              >
                <div
                  className="w-full rounded-sm bg-[#1E232E]/70"
                  style={{ height: `${Math.max(4, (b.count / maxJ) * 40)}px` }}
                  title={`${b.count}`}
                />
                <span className="text-[10px] text-muted">{b.label}</span>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {recent.length ? (
        <section className="rounded-2xl border border-border bg-card p-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
          <h2 className="text-xs font-semibold uppercase tracking-[1.6px] text-accent-strong">
            Recent changes
          </h2>
          <ul className="mt-3 space-y-3">
            {recent.map((r) => (
              <li key={r.id} className="text-[14px] leading-snug">
                <p className="text-foreground">
                  <span className="text-muted">{r.date}</span>
                  {" · "}
                  {r.line}
                  {r.kind === "confirm" ? (
                    <span className="text-muted"> · Confirmed</span>
                  ) : null}
                </p>
                {r.note?.trim() ? (
                  <p className="mt-0.5 text-[13px] text-muted">{r.note}</p>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {feelingCheckins.length ? (
        <section className="rounded-2xl border border-border bg-card p-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
          <h2 className="text-xs font-semibold uppercase tracking-[1.6px] text-accent-strong">
            Findings check-ins
          </h2>
          <ul className="mt-3 space-y-4">
            {feelingCheckins.map((r) => (
              <li key={r.id} className="text-[14px] leading-snug">
                <p className="text-muted">{r.date}</p>
                {r.entry ? (
                  <p className="mt-0.5 text-foreground">
                    In {entryPhraseLower(r.entry)}
                  </p>
                ) : null}
                {r.lines.length ? (
                  <ul className="mt-1 space-y-0.5">
                    {r.lines.map((line) => (
                      <li key={`${r.id}-${line}`} className="text-foreground">
                        {line}
                      </li>
                    ))}
                  </ul>
                ) : null}
                {r.note?.trim() ? (
                  <p className="mt-1 text-[13px] text-muted">{r.note}</p>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function entryPhraseLower(raw: string): string {
  const t = raw.trim().replace(/\.$/, "");
  if (!t) return t;
  return t.charAt(0).toLowerCase() + t.slice(1);
}

function StatePill({ state }: { state: QualityFeelingState }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-2 py-0.5 text-[12px] font-medium text-foreground">
      <span
        className={`size-1.5 rounded-full ${STATE_DOT[state]}`}
        aria-hidden
      />
      {STATE_LABEL[state]}
    </span>
  );
}
