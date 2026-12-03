/**
 * Carrying-it (Sensitive) item page (consciously-heal-carrying-it-v2).
 */

import { ChevronRight, Mail, MessageCircle, MessageSquare, Sparkles } from "lucide-react";
import { useState } from "react";
import {
  HEAL_EYEBROW,
  HEAL_OUTLINE,
  HEAL_PRIMARY,
  HealOverlay,
} from "@/components/heal/heal-bits";
import { HealMoodHoldSlider } from "@/components/heal/heal-feel-slider";
import {
  HealMoreSupportSheet,
  HealSupportCard,
} from "@/components/heal/heal-support-card";
import {
  HealInsightsMiniCard,
  HealInsightsPage,
} from "@/components/heal/heal-insights";
// Was: HealWhatYouSaidPage (consciously-heal-details-slider → Details).
import { itemEyebrow } from "@/lib/heal-deeper";
import { HEAL_SETUP_GOLD } from "@/lib/heal-setup-kinds";
import { unsentLetterStatusLine } from "@/components/heal/heal-exercise-views";
import {
  addHealCheckin,
  addHealLostFeeling,
  confirmHealMood,
  latestCheckin,
  loadHealStore,
  moodNeedsStillRight,
  moodSetDateLabel,
  setHealItemSensitive,
  type HealItem,
  type HealStoreV1,
} from "@/lib/heal-store";
import { Link } from "@/lib/spa-nav";

const WHY_COPY =
  "Some things are too serious to ask you to look for something to replace what you lost. So this page tracks something simpler — how you're doing with it over time — and keeps support here when you want it. If you'd rather work through it with the full Heal page, including the feelings to find again, you can switch.";
/* Was: "…puts support first, and tracks something simpler: how much hold it has on you…" */

export function HealCarryingItemView({
  store,
  item,
  score,
  onStore,
  onOpenTalk,
  onOpenPractice,
  onOpenLetters,
  onOpenInsights,
  onOpenDetails,
  onSwitchToFull,
  insightsOpen,
  onBackFromSub,
}: {
  store: HealStoreV1;
  item: HealItem;
  score: number | null;
  onStore: (next: HealStoreV1) => void;
  onOpenTalk: () => void;
  onOpenPractice: (id: "friend" | "unsent_letter") => void;
  onOpenLetters?: () => void;
  onOpenInsights: () => void;
  onOpenDetails: () => void;
  /** Switch to full Heal page and open the short feelings-to-find chat. */
  onSwitchToFull: () => void;
  insightsOpen: boolean;
  onBackFromSub: () => void;
}) {
  const [moreSupport, setMoreSupport] = useState(false);
  const [addLostOpen, setAddLostOpen] = useState(false);
  const [lostDraft, setLostDraft] = useState("");
  const lastChangeAt = latestCheckin(store, item.id)?.createdAt ?? null;
  const setDate = moodSetDateLabel(lastChangeAt);
  const stillRight = moodNeedsStillRight(store, item.id);

  if (insightsOpen) {
    return (
      <HealInsightsPage
        store={store}
        item={item}
        onBack={onBackFromSub}
        carrying
      />
    );
  }
  /* Was: saidOpen → HealWhatYouSaidPage */

  function saveFeel(nextScore: number) {
    onStore(addHealCheckin(loadHealStore(), item.id, nextScore, null));
  }

  return (
    <div className="mx-auto flex w-full max-w-lg flex-col gap-4">
      <section
        className="relative overflow-hidden rounded-[18px] p-5 text-[#F3EDE2] shadow-[0_8px_30px_rgb(15_27_45_/_0.16)]"
        style={{ backgroundColor: "#1E232E" }}
      >
        <div className="navy-paisley-plate" aria-hidden />
        <div className="relative">
          <div className="flex items-start justify-between gap-2">
            <p
              className="text-[11px] font-semibold uppercase tracking-[1.6px]"
              style={{ color: HEAL_SETUP_GOLD }}
            >
              {itemEyebrow(item)}
            </p>
            <button
              type="button"
              className="cursor-pointer text-[12px] font-semibold text-[rgb(243_237_226_/_0.7)]"
              onClick={onOpenDetails}
            >
              Details
            </button>
            {/* Was: Settings → HealCarryingSettingsSheet */}
          </div>
          <h1 className="mt-1.5 font-display text-[26px] leading-[1.1] lg:text-[32px]">
            {item.title}
          </h1>
          <div className="mt-5 border-t border-[rgb(243_237_226_/_0.15)] pt-4">
            <HealMoodHoldSlider
              score={score}
              setDateLabel={setDate}
              showStillRight={stillRight}
              onCommit={saveFeel}
              onConfirmStillRight={() =>
                onStore(confirmHealMood(loadHealStore(), item.id))
              }
              sensitive
              dark
            />
          </div>
        </div>
      </section>

      {/* Was: row cards for Create / Talk (heal-right-now-fix-v2).
      Now: mist primary + outline secondary under the hero (heal-carrying-actions-v2).
      */}
      <div className="flex flex-col gap-2.5">
        <Link
          href={`/meditate/create?step=shape&fromHeal=${encodeURIComponent(item.urlSlug || item.id)}`}
          className={`${HEAL_PRIMARY} h-12 w-full text-[15px]`}
        >
          <Sparkles aria-hidden className="size-4 shrink-0" strokeWidth={1.75} />
          Create a meditation
        </Link>
        <button
          type="button"
          onClick={onOpenTalk}
          className={`${HEAL_OUTLINE} h-12 w-full text-[15px]`}
        >
          <MessageSquare
            aria-hidden
            className="size-4 shrink-0"
            strokeWidth={1.75}
          />
          Talk it through
        </button>
      </div>

      <section className="rounded-2xl border border-border bg-card p-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
        <div className="flex items-center justify-between gap-2">
          <h2 className={HEAL_EYEBROW}>What you&apos;ve lost</h2>
          <button
            type="button"
            className="cursor-pointer text-[13px] font-semibold text-accent-strong"
            onClick={() => {
              setLostDraft("");
              setAddLostOpen(true);
            }}
          >
            + Add
          </button>
        </div>
        {(item.lostFeelings ?? []).length ? (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {(item.lostFeelings ?? []).map((row) => (
              <span
                key={row.id}
                className="rounded-full border border-border bg-background px-2.5 py-1 text-[12px] font-medium text-foreground"
              >
                {row.text}
              </span>
            ))}
          </div>
        ) : null}
        <p className="mt-3 text-[13px] text-muted">
          In your own words. Named when you&apos;re ready, never asked for.
        </p>
      </section>

      <section className="rounded-2xl border border-border bg-card px-4 py-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
        <h2 className={`${HEAL_EYEBROW} px-1`}>Exercises</h2>
        {/* consciously-heal-exercise-rows: mist icon · title · muted · chevron · hairline */}
        <ul className="mt-1">
          <li>
            <button
              type="button"
              className="flex w-full cursor-pointer items-center gap-3 border-b border-border py-3.5 text-left"
              onClick={() => onOpenPractice("friend")}
            >
              <span
                className="grid size-9 shrink-0 place-items-center rounded-full bg-accent-soft text-foreground"
                aria-hidden
              >
                <MessageCircle className="size-[15px]" strokeWidth={1.85} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold text-foreground">
                  If a friend were carrying this
                </span>
                <span className="mt-0.5 block text-[13px] text-muted">
                  A guided chat · about 5 min
                </span>
              </span>
              <ChevronRight
                className="size-4 shrink-0 text-muted"
                strokeWidth={1.85}
                aria-hidden
              />
            </button>
          </li>
          <li>
            <button
              type="button"
              className="flex w-full cursor-pointer items-center gap-3 py-3.5 text-left"
              onClick={() => {
                const status = unsentLetterStatusLine(store, item.id);
                if (status !== "Private, never sent" && onOpenLetters) {
                  onOpenLetters();
                  return;
                }
                onOpenPractice("unsent_letter");
              }}
            >
              <span
                className="grid size-9 shrink-0 place-items-center rounded-full bg-accent-soft text-foreground"
                aria-hidden
              >
                <Mail className="size-[15px]" strokeWidth={1.85} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold text-foreground">
                  Unsent letter
                </span>
                <span className="mt-0.5 block text-[13px] text-muted">
                  {unsentLetterStatusLine(store, item.id)}
                </span>
              </span>
              <ChevronRight
                className="size-4 shrink-0 text-muted"
                strokeWidth={1.85}
                aria-hidden
              />
            </button>
          </li>
        </ul>
      </section>

      <HealInsightsMiniCard
        store={store}
        item={item}
        onOpen={onOpenInsights}
        carrying
      />

      {/* Was: What you said row (heal-details-slider → Details).
      Order was Insights → What you said → Support → Why (heal-support-bottom-v2).
      Now: Insights → Support → Why. */}

      <HealSupportCard item={item} onMore={() => setMoreSupport(true)} />

      <section className="rounded-2xl border border-border bg-card p-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
        <h2 className={HEAL_EYEBROW}>Why this page is different</h2>
        <p className="mt-3 text-[15px] leading-snug text-foreground">{WHY_COPY}</p>
        <button
          type="button"
          className={`${HEAL_OUTLINE} mt-4 w-full`}
          onClick={() => {
            onStore(
              setHealItemSensitive(loadHealStore(), item.id, false, {
                fromUserSwitch: true,
              }),
            );
            onSwitchToFull();
          }}
        >
          Use the full Heal page
        </button>
        <p className="mt-2 text-center text-[12px] text-muted">
          You can switch back at any time.
        </p>
      </section>

      <HealMoreSupportSheet
        item={item}
        open={moreSupport}
        onClose={() => setMoreSupport(false)}
      />

      {addLostOpen ? (
        <HealOverlay title="What you've lost" onClose={() => setAddLostOpen(false)}>
          <div className="px-5 py-5">
            <h2 className="font-display text-[22px]">What you&apos;ve lost</h2>
            <p className="mt-2 text-[14px] text-muted">
              In your own words. Named when you&apos;re ready.
            </p>
            <input
              value={lostDraft}
              onChange={(e) => setLostDraft(e.target.value)}
              placeholder="e.g. feeling safe"
              className="mt-4 w-full rounded-xl border border-border bg-background px-3 py-2.5 text-[15px] outline-none"
            />
            <button
              type="button"
              className={`${HEAL_PRIMARY} mt-4 w-full`}
              disabled={!lostDraft.trim()}
              onClick={() => {
                onStore(addHealLostFeeling(loadHealStore(), item.id, lostDraft));
                setAddLostOpen(false);
              }}
            >
              Save
            </button>
          </div>
        </HealOverlay>
      ) : null}
    </div>
  );
}
