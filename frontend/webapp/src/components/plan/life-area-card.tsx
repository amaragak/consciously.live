import { Link } from "react-router-dom";
import { ChevronRight, Plus, Timer } from "lucide-react";
import {
  /* Was: lifeAreaCardGradient, lifeAreaColorCssVars — light pastels. */
  lifeAreaColorToken,
  type LifeAreaColorId,
} from "@/lib/ideate-life-area-colors";
import { lifeAreaIconComponent } from "@/lib/life-area-icons";
/* Create meditation removed from overview life-area cards — MeditateIcon unused while commented.
import { MeditateIcon } from "@/components/meditate-icon";
*/

/* Was: dark navy card chrome (consciously-lifearea-colours-heal-guides-v2).
const CARD_CLASS =
  "life-area-card group/card relative flex min-w-0 flex-col overflow-hidden rounded-2xl bg-[#1a1820] shadow-[0_2px_12px_rgb(15_27_45_/_0.06)] …";
*/

const CARD_CLASS =
  "life-area-card group/card relative flex min-w-0 flex-col overflow-hidden rounded-2xl text-foreground shadow-[0_2px_12px_rgb(15_27_45_/_0.06)] transition-[transform,box-shadow] duration-150";

const CARD_BODY_CLASS =
  "relative z-[1] flex min-w-0 flex-1 flex-col gap-3.5 p-5";

const CARD_INTERACTIVE_CLASS =
  "hover:-translate-y-px hover:shadow-[0_8px_20px_rgb(15_27_45_/_0.12)]";

const PANEL_LABEL_CLASS =
  "text-[10px] font-semibold uppercase tracking-[1.4px]";

const PILL_CLASS =
  "relative z-10 inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[rgb(15_27_45_/_0.12)] bg-white/70 font-semibold text-foreground transition-colors hover:bg-white/90";

export type LifeAreaCardGoal = {
  title: string;
  done: number;
  total: number;
  /**
   * Explicit Tracker Doing item (most recently marked). Never inferred.
   * When null, show "Choose what you're on" via `chooseHref`.
   */
  doing: { title: string; href: string } | null;
  /** Tracker tab to mark something Doing. */
  chooseHref: string;
};

type LifeAreaCardProps =
  | {
      loading: true;
      creationIndex?: number;
      colorId?: LifeAreaColorId | string | null;
    }
  | {
      loading?: false;
      href: string;
      title: string;
      snippet: string | null;
      /** Short date of the last activity, or "{n} wks quiet". */
      activity: { text: string; quiet: boolean } | null;
      /** Current goal; `null` shows the empty goal panel. */
      goal: LifeAreaCardGoal | null;
      /** Goals tab with a new goal started. */
      setGoalHref: string;
      /** Focus / Meditate for this area's current goal (goal only). */
      onFocus?: () => void;
      onMeditate?: () => void;
      creationIndex: number;
      colorId?: LifeAreaColorId | string | null;
      iconId?: string | null;
      /**
       * Mobile overview swipe cards: tighter copy, no date / Doing line,
       * plain empty goal (no dashed box).
       */
      compact?: boolean;
    };

/**
 * Life area tile on the Manifesto page. Pass `loading` to keep the same card
 * chrome while content slots pulse — layout stays aligned if card styles change.
 * The whole card opens the life area (stretched link); inner controls sit above it.
 */
export function LifeAreaCard(props: LifeAreaCardProps) {
  const colorId =
    props.colorId ??
    (typeof props.creationIndex === "number"
      ? (["mist", "sage", "blush", "lavender", "clay", "teal", "butter", "stone"][
          ((props.creationIndex % 8) + 8) % 8
        ] as LifeAreaColorId)
      : "mist");
  const token = lifeAreaColorToken(colorId);
  /* Was: lifeAreaCardGradient + lifeAreaColorCssVars pastel fill. */
  const cardChrome = `${CARD_CLASS} border border-border bg-card`;

  if (props.loading) {
    return (
      <div className={`${cardChrome} min-h-[220px]`} aria-hidden>
        {/* Was: navy-paisley-plate on pastel gradient. */}
        <div className={CARD_BODY_CLASS}>
          <div className="h-7 w-[60%] animate-pulse rounded-sm bg-[rgb(15_27_45_/_0.08)]" />
          <div className="h-3.5 w-full animate-pulse rounded-sm bg-[rgb(15_27_45_/_0.06)]" />
          <div className="h-3.5 w-[85%] animate-pulse rounded-sm bg-[rgb(15_27_45_/_0.06)]" />
          <div className="mt-auto h-16 w-full animate-pulse rounded-xl bg-[rgb(15_27_45_/_0.06)]" />
        </div>
      </div>
    );
  }

  const {
    href,
    title,
    snippet,
    activity,
    goal,
    setGoalHref,
    onFocus,
    // onMeditate — Create meditation button commented out on overview cards.
    compact = false,
    iconId,
  } = props;
  const Icon = lifeAreaIconComponent(iconId);
  const name = title.trim() || "Untitled";
  const pct =
    goal && goal.total > 0
      ? Math.min(100, Math.round((goal.done / goal.total) * 100))
      : 0;

  return (
    <div className={`${cardChrome} ${CARD_INTERACTIVE_CLASS}`}>
      {/* Was: navy-paisley-plate on pastel gradient. */}
      <div
        className={
          compact
            ? "relative z-[1] flex min-w-0 flex-1 flex-col gap-3 p-4"
            : CARD_BODY_CLASS
        }
      >
      <div className="flex flex-col gap-2">
        <div className="flex items-start justify-between gap-2.5">
          <span
            className="mt-0.5 inline-flex size-10 shrink-0 items-center justify-center rounded-full text-white"
            style={{ backgroundColor: token.deep }}
            aria-hidden
          >
            <Icon className="size-4" strokeWidth={2} />
          </span>
          <h3
            className={`min-w-0 flex-1 font-display font-normal leading-[1.15] text-foreground ${
              compact ? "text-[22px]" : "text-[26px]"
            }`}
          >
            <Link
              to={href}
              className="rounded-sm after:absolute after:inset-0 after:rounded-2xl after:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground/60 focus-visible:after:outline-2"
            >
              {name}
            </Link>
          </h3>
          {!compact && activity ? (
            <span
              className={`shrink-0 whitespace-nowrap text-xs ${
                activity.quiet ? "font-semibold" : ""
              }`}
              style={{ color: token.deep }}
            >
              {activity.text}
            </span>
          ) : null}
        </div>
        <p
          className={`text-sm leading-[1.5] text-[rgb(28_25_23_/_0.72)] ${
            compact ? "line-clamp-2" : "line-clamp-3"
          } ${snippet ? "" : "italic"}`}
        >
          {snippet ?? "Nothing written yet"}
        </p>
      </div>

      {goal ? (
        <>
          <div
            className={`flex flex-col gap-[7px] ${
              compact
                ? "gap-1.5"
                : "rounded-xl bg-white/45 px-3.5 py-3"
            }`}
          >
            {/* Was: Current goal (consciously-manifest-positive-moment-goals → Doing). */}
            <span className={PANEL_LABEL_CLASS} style={{ color: token.deep }}>
              {goal.doing ? "Doing" : "Goal"}
            </span>
            <span className="text-sm font-semibold leading-[1.35] text-foreground">
              {(goal.doing?.title || goal.title).trim() || "Untitled"}
            </span>
            {goal.total > 0 ? (
              <span className="flex items-center gap-2">
                <span
                  className="h-[5px] flex-1 overflow-hidden rounded-[3px] bg-[rgb(15_27_45_/_0.12)]"
                  role="progressbar"
                  aria-label="Steps done"
                  aria-valuemin={0}
                  aria-valuemax={goal.total}
                  aria-valuenow={goal.done}
                >
                  <span
                    className="block h-full rounded-[3px]"
                    style={{
                      width: `${pct}%`,
                      background: token.deep,
                    }}
                  />
                </span>
                <span
                  className="shrink-0 text-xs"
                  style={{ color: token.deep }}
                >
                  {goal.done} of {goal.total}
                </span>
              </span>
            ) : null}
            {!compact ? (
              goal.doing ? (
                <Link
                  to={goal.doing.href}
                  className="relative z-10 flex min-w-0 items-center gap-0.5 overflow-hidden whitespace-nowrap text-[13px] font-semibold hover:underline"
                  style={{ color: token.deep }}
                >
                  <span className="min-w-0 truncate">
                    Doing: {goal.doing.title.trim() || "Untitled"}
                  </span>
                  <ChevronRight
                    aria-hidden
                    className="size-4 shrink-0"
                    strokeWidth={1.8}
                  />
                </Link>
              ) : (
                <p
                  className="relative z-10 text-[13px]"
                  style={{ color: token.deep }}
                >
                  Nothing in Doing. Pick something from the Tracker.
                </p>
              )
            ) : null}
          </div>

          <div className="mt-auto flex flex-wrap items-center gap-1.5">
            {goal.doing && onFocus ? (
              <button
                type="button"
                onClick={onFocus}
                className={`${PILL_CLASS} h-[30px] px-[11px] text-xs`}
              >
                <Timer aria-hidden className="size-[13px]" strokeWidth={1.75} />
                Focus
              </button>
            ) : null}
            {/* Create meditation removed from overview life-area cards
                (consciously-focus-into-manifest-chat-coach).
            <button
              type="button"
              onClick={onMeditate}
              className={`${PILL_CLASS} h-[30px] px-[11px] text-xs`}
            >
              <MeditateIcon size={13} />
              Meditate
            </button>
            */}
          </div>
        </>
      ) : compact ? (
        <div className="mt-auto flex flex-col items-start gap-2">
          <span className="text-[14px]" style={{ color: token.deep }}>
            No goals yet
          </span>
          <Link
            to={setGoalHref}
            className={`${PILL_CLASS} h-8 px-[13px] text-[13px]`}
          >
            <Plus aria-hidden className="size-[13px]" strokeWidth={2} />
            New goal
          </Link>
        </div>
      ) : (
        <div className="flex flex-1 flex-col items-start gap-2 rounded-xl border-[1.5px] border-dashed border-[rgb(15_27_45_/_0.18)] bg-white/35 px-3.5 py-3">
          {/* Was: Current goal empty panel. */}
          <span className={PANEL_LABEL_CLASS} style={{ color: token.deep }}>
            Tracker
          </span>
          <span
            className="text-[13px] leading-[1.45]"
            style={{ color: token.deep }}
          >
            Nothing set yet. What would move {name} forward?
          </span>
          <Link
            to={setGoalHref}
            className={`${PILL_CLASS} mt-auto h-8 px-[13px] text-[13px]`}
          >
            <Plus aria-hidden className="size-[13px]" strokeWidth={2} />
            New goal
          </Link>
        </div>
      )}
      </div>
    </div>
  );
}
