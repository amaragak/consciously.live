/**
 * Carrying-it (Sensitive) item page (consciously-heal-carrying-it-v2).
 * Chart inline + lost chips in hero (consciously-heal-chart-inline-lost-hero).
 */

import {
  BookOpen,
  ChevronRight,
  Mail,
  MessageCircle,
  MessageSquare,
  Sparkles,
} from "lucide-react";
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
import { HealInsightsMiniCard } from "@/components/heal/heal-insights";
import { HealInYourJournalCard } from "@/components/heal/heal-in-your-journal-card";
import {
  HealHardDayLetterIcon,
  HealHardDayOfferCard,
} from "@/components/heal/heal-hard-day-letter";
// Was: HealHeroDetailsPill (consciously-heal-hero-colour-edit → colour + Edit).
// import { HealHeroDetailsPill } from "@/components/heal/heal-let-it-rest";
import { HealHeroColourEditButtons } from "@/components/heal/heal-hero-colour-edit";
import {
  HealItemHeroCreamSheet,
  HealItemHeroFullBleed,
} from "@/components/heal/heal-item-hero-fullbleed";
import type { LifeAreaColorId } from "@/lib/ideate-life-area-colors";
import { HealSmallWinsCard } from "@/components/heal/heal-small-wins-card";
/* Was: healItemHeroBase / healItemHeroGradient on inset section
   (consciously-heal-item-hero-fullbleed → shared shell).
   Was: healItemPaisleyUrl (consciously-heal-item-hero-flat → flat gradient). */
// Was: HealInsightsPage (consciously-heal-chart-inline-lost-hero).
// Was: HealWhatYouSaidPage (consciously-heal-details-slider → Details).
import { itemEyebrow } from "@/lib/heal-deeper";
import { HEAL_SETUP_GOLD } from "@/lib/heal-setup-kinds";
import { unsentLetterStatusLine } from "@/components/heal/heal-exercise-views";
import { hardDayLetterStatusLine } from "@/lib/heal-hard-day-letter";
import { checkinMoodPoint } from "@/lib/heal-insights";
import { journalNewEntryHref } from "@/lib/journal-links";
import {
  addHealCheckin,
  addHealLostFeeling,
  confirmHealMood,
  latestCheckin,
  loadHealStore,
  moodNeedsStillRight,
  moodSetDateLabel,
  patchHealItem,
  setHealItemSensitive,
  type HealEntry,
  type HealItem,
  type HealStoreV1,
} from "@/lib/heal-store";
import { Link, useRouter } from "@/lib/spa-nav";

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
  onOpenDetails,
  onSwitchToFull,
  hardDayOffer = null,
  onOpenSmallWins,
}: {
  store: HealStoreV1;
  item: HealItem;
  score: number | null;
  onStore: (next: HealStoreV1) => void;
  onOpenTalk: () => void;
  onOpenPractice: (
    id: "friend" | "unsent_letter" | "hard_day_letter",
  ) => void;
  onOpenLetters?: () => void;
  onOpenDetails: () => void;
  /** Switch to full Heal page and open the short feelings-to-find chat. */
  onSwitchToFull: () => void;
  hardDayOffer?: {
    letter: HealEntry;
    onListen: () => void;
    onRead: () => void;
    onNotNow: () => void;
  } | null;
  onOpenSmallWins?: () => void;
}) {
  const router = useRouter();
  const [moreSupport, setMoreSupport] = useState(false);
  const [addLostOpen, setAddLostOpen] = useState(false);
  const [lostDraft, setLostDraft] = useState("");
  const lastChangeAt = latestCheckin(store, item.id)?.createdAt ?? null;
  const setDate = moodSetDateLabel(lastChangeAt);
  const stillRight = moodNeedsStillRight(store, item.id);
  const lost = item.lostFeelings ?? [];

  /* Was: insightsOpen → HealInsightsPage (chart is inline now). */
  /* Was: saidOpen → HealWhatYouSaidPage */

  function saveFeel(nextScore: number) {
    let next = addHealCheckin(loadHealStore(), item.id, nextScore, null);
    if (checkinMoodPoint(nextScore) > 2 && item.hardDayLetterNotNowAt) {
      next = patchHealItem(next, item.id, { hardDayLetterNotNowAt: null });
    }
    onStore(next);
  }

  function openAddLost() {
    setLostDraft("");
    setAddLostOpen(true);
  }

  return (
    <div className="w-full min-w-0">
      {/* Was: inset rounded-[18px] hero inside max-w-lg
          (consciously-heal-item-hero-fullbleed → shared full-bleed shell). */}
      <HealItemHeroFullBleed
        colorId={item.colorId}
        contentClassName="max-w-lg"
        eyebrow={
          <div className="flex items-center justify-between gap-2">
            <p
              className="min-w-0 flex-1 text-[11px] font-semibold uppercase tracking-[1.6px]"
              style={{ color: HEAL_SETUP_GOLD }}
            >
              {itemEyebrow(item)}
            </p>
            {/* Was: HealHeroDetailsPill (consciously-heal-hero-colour-edit). */}
            <HealHeroColourEditButtons
              item={item}
              onEdit={onOpenDetails}
              onColorChange={(colorId: LifeAreaColorId) =>
                onStore(patchHealItem(loadHealStore(), item.id, { colorId }))
              }
            />
            {/* Was: Settings → HealCarryingSettingsSheet */}
          </div>
        }
        title={item.title}
      >
        {/* Was: <h1 className="mt-1.5 font-display …">{item.title}</h1> here —
            the shell now owns the sticky name. */}

        {/* What you've lost — header + chips as separate last-moment fade rows. */}
        <div className="mt-5">
          <p className="text-[13px] text-[rgb(243_237_226_/_0.7)]">
            What you&apos;ve lost
          </p>
        </div>
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {lost.map((row) => (
            <span
              key={row.id}
              className="rounded-full border border-[rgb(243_237_226_/_0.18)] bg-[rgb(243_237_226_/_0.12)] px-2.5 py-1 text-[12px] font-medium text-[rgb(243_237_226_/_0.92)]"
            >
              {row.text}
            </span>
          ))}
          <button
            type="button"
            onClick={openAddLost}
            className="cursor-pointer rounded-full border border-dashed border-[rgb(243_237_226_/_0.35)] bg-transparent px-2.5 py-1 text-[12px] font-medium text-[rgb(243_237_226_/_0.75)]"
          >
            + Add
          </button>
        </div>

        {/* Was: one wrapper around the whole slider (faded as a tall slab). */}
        <HealMoodHoldSlider
          score={score}
          setDateLabel={setDate}
          lastSetAt={lastChangeAt}
          showStillRight={stillRight}
          onCommit={saveFeel}
          onConfirmStillRight={() =>
            onStore(confirmHealMood(loadHealStore(), item.id))
          }
          item={item}
          sensitive
          dark
          fadeRows
          fadeRowClassName="mt-5 border-t border-[rgb(243_237_226_/_0.15)] pt-4"
        />
      </HealItemHeroFullBleed>

      <HealItemHeroCreamSheet contentClassName="max-w-lg">
      {/* Was: stacked Create + Talk full-width (heal-carrying-actions-v2).
      Now: Create + Talk | Journal side-by-side (consciously-heal-journal-steps). */}
      <div className="flex flex-col gap-2.5">
        <Link
          href={`/meditate/create?step=shape&fromHeal=${encodeURIComponent(item.urlSlug || item.id)}`}
          className={`${HEAL_PRIMARY} h-12 w-full text-[15px]`}
        >
          <Sparkles aria-hidden className="size-4 shrink-0" strokeWidth={1.75} />
          Create a meditation
        </Link>
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onOpenTalk}
            className={`${HEAL_OUTLINE} h-12 w-full text-[14px]`}
          >
            <MessageSquare
              aria-hidden
              className="size-4 shrink-0"
              strokeWidth={1.75}
            />
            Talk it through
          </button>
          <button
            type="button"
            onClick={() =>
              router.push(
                journalNewEntryHref({
                  targetType: "heal_item",
                  targetId: item.id,
                  label: item.title,
                }),
              )
            }
            className={`${HEAL_OUTLINE} h-12 w-full text-[14px]`}
          >
            <BookOpen
              aria-hidden
              className="size-4 shrink-0"
              strokeWidth={1.75}
            />
            Journal entry
          </button>
        </div>
      </div>

      {hardDayOffer ? (
        <HealHardDayOfferCard
          letter={hardDayOffer.letter}
          onListen={hardDayOffer.onListen}
          onRead={hardDayOffer.onRead}
          onNotNow={hardDayOffer.onNotNow}
        />
      ) : null}

      {/* Was: separate "What you've lost" card (moved into hero).
      <section className="rounded-2xl border border-border bg-card p-5 …">
        … chips + + Add …
      </section>
      */}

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
              className="flex w-full cursor-pointer items-center gap-3 border-b border-border py-3.5 text-left"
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
          <li>
            <button
              type="button"
              className="flex w-full cursor-pointer items-center gap-3 py-3.5 text-left"
              onClick={() => onOpenPractice("hard_day_letter")}
            >
              <span
                className="grid size-9 shrink-0 place-items-center rounded-full bg-accent-soft text-foreground"
                aria-hidden
              >
                <HealHardDayLetterIcon />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold text-foreground">
                  A letter for a hard day
                </span>
                <span className="mt-0.5 block text-[13px] text-muted">
                  {hardDayLetterStatusLine(store, item.id)}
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

      <HealSmallWinsCard
        store={store}
        item={item}
        onStore={onStore}
        onOpenAll={() => onOpenSmallWins?.()}
      />

      <HealInsightsMiniCard store={store} item={item} carrying />

      <HealInYourJournalCard item={item} />

      {/* Was: What you said row (heal-details-slider → Details).
      Order was Insights → What you said → Support → Why (heal-support-bottom-v2).
      Now: How you've been doing → In your journal → Support → Why. */}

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
                setLostDraft("");
              }}
            >
              Save
            </button>
          </div>
        </HealOverlay>
      ) : null}
      </HealItemHeroCreamSheet>
    </div>
  );
}
