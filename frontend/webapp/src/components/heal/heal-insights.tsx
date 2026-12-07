/**
 * Heal Insights mini card + full page (consciously-heal-mood-slider).
 * Chart axis / gold step line: consciously-heal-chart-orientation-v2.
 */

import { useMemo, useState } from "react";
import { SelectChevron } from "@/components/select-chevron";
import {
  availableInsightRanges,
  buildMoodHoldStrokes,
  buildMoodStepSegments,
  defaultInsightRange,
  feelingStateHistoryRows,
  formatInsightDay,
  formatStateHistoryLine,
  HEAL_INSIGHTS_RANGE_LABEL,
  insightRangeNetPhrase,
  journalBarsForItem,
  MOOD_CHART_LAYOUT,
  MOOD_EMPTY_NOTE,
  moodChartDateTicks,
  moodChartWindow,
  moodEventsForItem,
  moodHasSingleValue,
  moodSeriesForRange,
  netChangeCompact,
  netChangeLine,
  recentFeelingCheckinRows,
  recentMoodChangeRows,
  smallWinsInInsightRange,
  type HealInsightsRangeId,
  type MoodEvent,
} from "@/lib/heal-insights";
import { HEAL_SETUP_GOLD } from "@/lib/heal-setup-kinds";
import {
  latestCheckin,
  moodHoldCaption,
  qualityCheckinsForItem,
  qualityFeelingState,
  qualityLabel,
  smallWinsForItem,
  type HealItem,
  type HealQualityAnswer,
  type HealStoreV1,
  type QualityFeelingState,
} from "@/lib/heal-store";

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
  /* Was: padL 30 for rotated Mood label beside the axis. */
  const { w, padL, padR } = MOOD_CHART_LAYOUT;
  const padT = 22;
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
  // Solid 3 days after each set, then dashed (consciously-heal-simplify-checkins).
  // Was: single solid buildMoodStepSegments polyline.
  const { strokes, markers } = single
    ? {
        strokes: [] as ReturnType<typeof buildMoodHoldStrokes>["strokes"],
        markers: series.map((e) => ({
          at: Date.parse(e.at),
          mood: e.mood,
          kind: e.kind as "change" | "confirm",
        })),
      }
    : buildMoodHoldStrokes(series, Math.min(max, now));
  void buildMoodStepSegments;

  const xOf = (at: number) => padL + ((at - min) / span) * innerW;
  /* Mood 5 at top, 1 at bottom — higher is always better. */
  const yOf = (mood: number) => padT + ((5 - mood) / 4) * innerH;

  const dateTicks = moodChartDateTicks(range, min, max, now);

  /* Was: dayMarks empty stubs for every day. Now only new-user (single value).
  const dayCount = Math.max(2, Math.round(span / 86400000));
  const dayMarks = …
  */

  const dayCount = Math.max(2, Math.round(span / 86400000));
  const newUserStubs = single
    ? Array.from({ length: dayCount + 1 }, (_, i) => {
        const at = min + i * (span / dayCount);
        return {
          at,
          afterToday: at > now + 12 * 3600000,
          hasData: markers.some((m) => Math.abs(m.at - at) < 12 * 3600000),
        };
      })
    : [];

  /* Date labels live in the SVG (textAnchor) so WebKit doesn't grow
     page scroll width from absolute HTML labels (finding-again-fix). */
  const labelY = height - 6;
  const svgH = height + 14;

  return (
    <div className="relative min-w-0 max-w-full overflow-x-hidden">
      <svg
        viewBox={`0 0 ${w} ${svgH}`}
        className="w-full max-w-full"
        overflow="hidden"
        role="img"
        aria-label="Mood over time"
      >
        {/* Vertical gridlines at date ticks (consciously-heal-finding-again-fix). */}
        {dateTicks.map((tick, i) => (
          <line
            key={`vgrid-${i}`}
            x1={xOf(tick.at)}
            y1={padT}
            x2={xOf(tick.at)}
            y2={padT + innerH}
            stroke="rgb(15 27 45 / 0.12)"
            strokeWidth="1"
          />
        ))}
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
                x={padL - 4}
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
        {/* Mood label above the 1–5 axis (consciously-heal-what-helps: semibold). */}
        <text
          x={padL}
          y={12}
          textAnchor="start"
          className="fill-muted"
          style={{ fontSize: 10, fontWeight: 600 }}
        >
          Mood
        </text>
        {/* Was: rotated Mood beside the axis */}
        {/* Faint empty-day stubs — new-user only (finding-again-fix). */}
        {newUserStubs.map((d, i) =>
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
        {strokes.map((seg, si) => {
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
              strokeDasharray={seg.style === "dashed" ? "4 4" : undefined}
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
        {dateTicks.map((tick, i) => {
          const last = i === dateTicks.length - 1;
          const first = i === 0;
          return (
            <text
              key={`dlab-${i}`}
              x={xOf(tick.at)}
              y={labelY + 12}
              textAnchor={first ? "start" : last ? "end" : "middle"}
              className="fill-muted"
              style={{ fontSize: 10 }}
            >
              {tick.label}
            </text>
          );
        })}
      </svg>
      {/* Was: absolute HTML date labels under the plot — blew out page width on iOS. */}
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
const ANSWER_BAND: Record<HealQualityAnswer, string> = {
  yes: "rgb(61 139 110 / 0.72)",
  a_bit: "rgb(200 164 106 / 0.78)",
  no: "rgb(180 72 72 / 0.72)",
};

/** Was: calendar-month SmallWinsMonthRow (consciously-heal-finding-again). */
function SmallWinsRangeRow({
  store,
  item,
  range,
  onOpen,
}: {
  store: HealStoreV1;
  item: HealItem;
  range: HealInsightsRangeId;
  onOpen: () => void;
}) {
  const all = smallWinsForItem(store, item.id);
  if (!all.length) return null;
  const events = moodEventsForItem(store, item.id);
  const inRange = smallWinsInInsightRange(all, range, events);
  const phrase = insightRangeNetPhrase(range);
  const n = inRange.length;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="mt-3 flex w-full cursor-pointer items-center gap-2 text-left text-[15px] text-accent-strong"
    >
      <span className="min-w-0 flex-1">
        {n > 0 ? (
          <>
            <span className="font-semibold">{n}</span> small win
            {n === 1 ? "" : "s"} over {phrase}
          </>
        ) : (
          <>No small wins over {phrase}</>
        )}
      </span>
      <span className="inline-flex shrink-0 items-center gap-1 font-semibold">
        {n > 0 ? "See them" : "See all"}
        <SelectChevron direction="right" />
      </span>
    </button>
  );
}

/** Compact sparkline — no axes (consciously-heal-simplify-checkins). */
function MoodSparkline({
  events,
  range,
}: {
  events: MoodEvent[];
  range: HealInsightsRangeId;
}) {
  const w = 280;
  const h = 44;
  const padY = 6;
  const now = Date.now();
  const series = moodSeriesForRange(events, range, now);
  const { min, max } = moodChartWindow(range, events, now);
  const span = Math.max(1, max - min);
  const { strokes, markers } = buildMoodHoldStrokes(
    series,
    Math.min(max, now),
  );
  const xOf = (at: number) => ((at - min) / span) * w;
  const yOf = (mood: number) => padY + ((5 - mood) / 4) * (h - padY * 2);
  const startLabel = formatInsightDay(new Date(min).toISOString());

  return (
    <div className="min-w-0 max-w-full">
      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="w-full max-w-full"
        overflow="hidden"
        aria-hidden
      >
        <line
          x1={0}
          y1={h / 2}
          x2={w}
          y2={h / 2}
          stroke="rgb(15 27 45 / 0.12)"
          strokeWidth="1"
        />
        {strokes.map((seg, si) => (
          <polyline
            key={si}
            points={seg.points
              .map((p) => `${xOf(p.at)},${yOf(p.mood)}`)
              .join(" ")}
            fill="none"
            stroke={CHART_GOLD}
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
            strokeDasharray={seg.style === "dashed" ? "4 4" : undefined}
          />
        ))}
        {markers.map((m) => (
          <circle
            key={`${m.at}-${m.mood}`}
            cx={xOf(m.at)}
            cy={yOf(m.mood)}
            r={3}
            fill={CHART_GOLD}
          />
        ))}
      </svg>
      <div className="mt-0.5 flex justify-between text-[11px] text-muted">
        <span>{startLabel}</span>
        <span>Today</span>
      </div>
    </div>
  );
}

export function HealInsightsMiniCard({
  store,
  item,
  onOpen: _onOpen,
  onOpenFeelingsOverTime,
  onOpenSmallWins,
  carrying = false,
}: {
  store: HealStoreV1;
  item: HealItem;
  /** @deprecated Insights page removed — kept for call-site compat. */
  onOpen?: () => void;
  /** Opens full “How you've been doing” (was Each feeling over time). */
  onOpenFeelingsOverTime?: () => void;
  /** Opens Small wins screen (consciously-heal-finding-again). */
  onOpenSmallWins?: () => void;
  /** Carrying-it: no summary line (consciously-heal-carrying-it-v2). */
  carrying?: boolean;
}) {
  void _onOpen;
  const events = moodEventsForItem(store, item.id);
  const ranges = availableInsightRanges(events);
  const activeRange = defaultInsightRange(ranges);
  const single = moodHasSingleValue(events);
  const latest = latestCheckin(store, item.id);
  const moodValue = events.length
    ? events.filter((e) => e.kind === "change").slice(-1)[0]?.mood ?? null
    : null;
  const change = !single ? netChangeCompact(events, activeRange) : null;
  const holdCaption = moodHoldCaption(latest?.createdAt ?? null);
  /* Was: full MoodStepChart + range chips + Each feeling over time link
     (consciously-heal-chart-inline-lost-hero / edit-checkins). */
  if (!events.length && !carrying) return null;
  /* Hide until a second mood value — hero slider already shows the one.
     Was: show card with MOOD_EMPTY_NOTE ("Move the slider when something shifts…"). */
  void MOOD_EMPTY_NOTE;
  if (single || !events.length) return null;
  void onOpenSmallWins;
  // Was: SmallWinsRangeRow inside this card (consciously-heal-what-helps → own card).
  void SmallWinsRangeRow;
  void MoodSparkline;

  return (
    <section className="min-w-0 max-w-full overflow-x-hidden rounded-2xl border border-border bg-card p-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
      <h2 className="text-xs font-semibold uppercase tracking-[1.6px] text-accent-strong">
        How you&apos;ve been doing
      </h2>
      {moodValue != null ? (
        <div className="mt-4 min-w-0">
          <p className="text-[12px] text-muted">Mood now</p>
          <p className="mt-0.5 text-[22px] font-semibold leading-none text-foreground">
            {moodValue} of 5
          </p>
          {change || holdCaption ? (
            <p className="mt-2 text-left text-[14px] leading-snug">
              {change ? (
                <span
                  className={`font-semibold ${
                    change.delta > 0
                      ? "text-[rgb(61_139_110)]"
                      : change.delta < 0
                        ? "text-[rgb(180_72_72)]"
                        : "text-muted"
                  }`}
                >
                  {change.text}
                </span>
              ) : null}
              {holdCaption ? (
                <span className="text-muted">
                  {change ? ` · ${holdCaption}` : holdCaption}
                </span>
              ) : null}
            </p>
          ) : null}
        </div>
      ) : null}
      <div className="mt-3">
        {/* Light scale with 1/3/5 grid (consciously-heal-what-helps).
            Was: MoodSparkline without axis numbers. */}
        <MoodStepChart
          events={events}
          range={activeRange}
          height={88}
          compact
        />
      </div>
      {/* Was: SmallWinsRangeRow (moved to own Small wins card). */}
      {!carrying && onOpenFeelingsOverTime ? (
        <>
          <div className="mt-3 border-t border-border/70" />
          <button
            type="button"
            onClick={onOpenFeelingsOverTime}
            className="mt-3 flex w-full cursor-pointer items-center gap-2 text-left text-[15px] font-semibold text-accent-strong"
          >
            <span className="min-w-0 flex-1">See it over time</span>
            <SelectChevron direction="right" />
          </button>
        </>
      ) : null}
      {/* Was: range chips + full chart + Each feeling over time */}
    </section>
  );
}

function FeelingAnswerBand({
  points,
  range,
  events,
}: {
  points: Array<{ at: number; answer: HealQualityAnswer }>;
  range: HealInsightsRangeId;
  events: MoodEvent[];
}) {
  const now = Date.now();
  const { min, max } = moodChartWindow(range, events, now);
  const end = Math.min(max, now);
  const span = Math.max(1, end - min);
  /* Merge consecutive same-answer check-ins into one run (finding-again-fix).
  Was: one segment per check-in even when answer repeats. */
  const segs: Array<{ from: number; to: number; answer: HealQualityAnswer }> =
    [];
  let i = 0;
  while (i < points.length) {
    const start = points[i]!;
    let j = i + 1;
    while (j < points.length && points[j]!.answer === start.answer) j++;
    const to = j < points.length ? points[j]!.at : end;
    segs.push({
      from: start.at,
      to: Math.max(start.at, to),
      answer: start.answer,
    });
    i = j;
  }
  const dateTicks = moodChartDateTicks(range, min, max, now);
  const { w, padL, padR } = MOOD_CHART_LAYOUT;
  const plotLeftPct = (padL / w) * 100;
  const plotRightPct = (padR / w) * 100;

  return (
    <div className="relative mt-1.5 h-3.5 w-full max-w-full overflow-x-hidden overflow-y-visible">
      <div
        className="absolute inset-y-0 overflow-visible rounded-full bg-[rgb(15_27_45_/_0.06)]"
        style={{ left: `${plotLeftPct}%`, right: `${plotRightPct}%` }}
      >
        {dateTicks.map((tick, ti) => {
          const left = ((tick.at - min) / span) * 100;
          return (
            <span
              key={`m-${ti}`}
              className="pointer-events-none absolute top-1/2 w-px -translate-y-1/2 bg-[rgb(15_27_45_/_0.12)]"
              style={{ left: `${left}%`, height: "18px" }}
              aria-hidden
            />
          );
        })}
        {segs.map((seg, si) => {
          const left = ((seg.from - min) / span) * 100;
          const width = Math.max(0.8, ((seg.to - seg.from) / span) * 100);
          return (
            <span
              key={`s-${si}`}
              className="absolute top-0 h-full rounded-full"
              style={{
                left: `${left}%`,
                width: `${width}%`,
                backgroundColor: ANSWER_BAND[seg.answer],
              }}
              aria-hidden
            />
          );
        })}
      </div>
    </div>
  );
}

const STATE_BAND: Record<QualityFeelingState, string> = {
  back: "rgb(61 139 110 / 0.72)",
  coming_back: "rgb(200 164 106 / 0.78)",
  not_yet: "rgb(180 72 72 / 0.55)",
};

/** Feeling-state band over the same dates as the mood chart. */
function FeelingStateBand({
  changes,
  range,
  events,
  createdAt,
}: {
  changes: import("@/lib/heal-store").HealQualityStateChange[];
  range: HealInsightsRangeId;
  events: MoodEvent[];
  createdAt: string;
}) {
  const now = Date.now();
  const { min, max } = moodChartWindow(range, events, now);
  const end = Math.min(max, now);
  const span = Math.max(1, end - min);
  const chronological = changes
    .slice()
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  const seedState: QualityFeelingState =
    chronological[0]?.state ?? "not_yet";
  const seedAt = Math.min(
    Date.parse(createdAt) || min,
    chronological[0] ? Date.parse(chronological[0].createdAt) : min,
  );
  const points: Array<{ at: number; state: QualityFeelingState }> = [
    { at: Number.isFinite(seedAt) ? seedAt : min, state: seedState },
    ...chronological.map((c) => ({
      at: Date.parse(c.createdAt),
      state: c.state,
    })),
  ];
  const segs: Array<{ from: number; to: number; state: QualityFeelingState }> =
    [];
  for (let i = 0; i < points.length; i++) {
    const start = points[i]!;
    const to = i + 1 < points.length ? points[i + 1]!.at : end;
    segs.push({
      from: Math.max(min, start.at),
      to: Math.max(Math.max(min, start.at), Math.min(end, to)),
      state: start.state,
    });
  }
  const dateTicks = moodChartDateTicks(range, min, max, now);
  const { w, padL, padR } = MOOD_CHART_LAYOUT;
  const plotLeftPct = (padL / w) * 100;
  const plotRightPct = (padR / w) * 100;

  return (
    <div className="relative mt-1.5 h-3.5 w-full max-w-full overflow-x-hidden overflow-y-visible">
      <div
        className="absolute inset-y-0 overflow-visible rounded-full bg-[rgb(15_27_45_/_0.06)]"
        style={{ left: `${plotLeftPct}%`, right: `${plotRightPct}%` }}
      >
        {dateTicks.map((tick, ti) => {
          const left = ((tick.at - min) / span) * 100;
          return (
            <span
              key={`m-${ti}`}
              className="pointer-events-none absolute top-1/2 w-px -translate-y-1/2 bg-[rgb(15_27_45_/_0.18)]"
              style={{ left: `${left}%`, height: "18px" }}
              aria-hidden
            />
          );
        })}
        {segs.map((seg, si) => {
          const left = ((seg.from - min) / span) * 100;
          const width = Math.max(0.8, ((seg.to - seg.from) / span) * 100);
          return (
            <span
              key={`s-${si}`}
              className="absolute top-0 h-full rounded-full"
              style={{
                left: `${left}%`,
                width: `${width}%`,
                backgroundColor: STATE_BAND[seg.state],
              }}
              aria-hidden
            />
          );
        })}
      </div>
    </div>
  );
}

/**
 * Full “How you've been doing” screen (consciously-heal-simplify-checkins).
 * Feeling-state bands restored (consciously-heal-what-helps).
 * Was: Each feeling over time with Yes/A bit/No bands (edit-checkins).
 */
export function HealFeelingsOverTimePage({
  store,
  item,
  onOpenSmallWins: _onOpenSmallWins,
}: {
  store: HealStoreV1;
  item: HealItem;
  onOpenSmallWins?: () => void;
}) {
  void _onOpenSmallWins;
  // Was: SmallWinsRangeRow on this screen (consciously-heal-what-helps).
  const events = moodEventsForItem(store, item.id);
  const ranges = availableInsightRanges(events);
  const [range, setRange] = useState<HealInsightsRangeId>(() =>
    defaultInsightRange(ranges),
  );
  const activeRange = ranges.includes(range)
    ? range
    : defaultInsightRange(ranges);
  const line = netChangeLine(events, activeRange);
  const stateRows = feelingStateHistoryRows(store, item);
  const now = Date.now();
  const { min, max } = moodChartWindow(activeRange, events, now);
  const dateTicks = moodChartDateTicks(activeRange, min, max, now);

  return (
    <div className="mx-auto flex w-full max-w-lg flex-col gap-4">
      <section className="min-w-0 max-w-full overflow-x-hidden rounded-2xl border border-border bg-card p-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
        <h2 className="text-xs font-semibold uppercase tracking-[1.6px] text-accent-strong">
          How you&apos;ve been doing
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
            <MoodStepChart events={events} range={activeRange} height={160} />
          ) : (
            <p className="text-sm text-muted">{MOOD_EMPTY_NOTE}</p>
          )}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-4 text-[12px] text-muted">
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-0.5 w-4"
              style={{ backgroundColor: CHART_GOLD }}
              aria-hidden
            />
            Set (3 days)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-0 w-4 border-t border-dashed"
              style={{ borderColor: CHART_GOLD }}
              aria-hidden
            />
            Held
          </span>
        </div>
        <p className="mt-4 text-[14px] leading-snug text-foreground">
          {line ?? MOOD_EMPTY_NOTE}
        </p>
        {/* Was: SmallWinsRangeRow */}
      </section>

      {stateRows.length ? (
        <section className="min-w-0 max-w-full overflow-x-hidden rounded-2xl border border-border bg-card p-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
          <h2 className="text-xs font-semibold uppercase tracking-[1.6px] text-accent-strong">
            The feelings to find again
          </h2>
          <ul className="mt-4 space-y-4">
            {stateRows.map((row) => {
              const current =
                row.changes[0]?.state ??
                qualityFeelingState(store, item.id, row.qualityId);
              return (
                <li key={row.qualityId}>
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="min-w-0 truncate text-[14px] font-semibold text-foreground">
                      {row.label}
                    </p>
                    <p className="shrink-0 text-[13px] text-muted">
                      {STATE_LABEL[current]}
                    </p>
                  </div>
                  <FeelingStateBand
                    changes={row.changes}
                    range={activeRange}
                    events={events}
                    createdAt={item.createdAt}
                  />
                </li>
              );
            })}
          </ul>
          <div className="mt-3 flex justify-between text-[11px] text-muted">
            <span>
              {dateTicks[0]
                ? formatInsightDay(new Date(dateTicks[0].at).toISOString())
                : ""}
            </span>
            <span>Today</span>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-3 text-[12px] text-muted">
            {(
              [
                ["back", "Back"],
                ["coming_back", "Coming back"],
                ["not_yet", "Not yet"],
              ] as const
            ).map(([id, label]) => (
              <span key={id} className="inline-flex items-center gap-1.5">
                <span
                  className="inline-block size-2.5 rounded-full"
                  style={{ backgroundColor: STATE_BAND[id] }}
                  aria-hidden
                />
                {label}
              </span>
            ))}
          </div>
          <p className="mt-3 text-[12px] text-muted">
            From each time you changed a feeling&apos;s state.
          </p>
        </section>
      ) : null}
    </div>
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
            {item.type === "pattern"
              ? "How you'd like to meet it"
              : "The feelings to find again"}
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
