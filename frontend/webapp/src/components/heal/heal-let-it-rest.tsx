/**
 * Let it rest flow + resting page (consciously-heal-let-it-rest).
 */

import { ChevronRight, Info, Sparkles } from "lucide-react";
import { useState } from "react";
import { CreateFlowFooterBar } from "@/components/create-flow-footer-bar";
import {
  HEAL_EYEBROW,
  HEAL_OUTLINE,
  HEAL_PAGE,
  HEAL_PRIMARY,
} from "@/components/heal/heal-bits";
import { MoodStepChart } from "@/components/heal/heal-insights";
import { HealInYourJournalCard } from "@/components/heal/heal-in-your-journal-card";
import { PRIMARY_ACCENT_FILL_STYLE } from "@/components/primary-create-button";
import { rememberCreateOpenOrigin } from "@/lib/create-open-origin";
import { healItemHref } from "@/lib/entity-href";
import { moodEventsForItem } from "@/lib/heal-insights";
import {
  FEELING_STATE_SHORT,
  hasHowFarData,
  howFarFeelingRows,
  howFarMoodSpan,
  howFarQuotes,
  howFarSummaryLine,
  itemStartedAt,
  restingCameUpAgain,
} from "@/lib/heal-let-it-rest";
import {
  healItemHeroBase,
  healItemHeroGradient,
} from "@/lib/heal-item-colors";
/* Was: healItemPaisleyUrl (consciously-heal-item-hero-flat → flat gradient). */
import { HEAL_SETUP_GOLD } from "@/lib/heal-setup-kinds";
import {
  formatHealDate,
  formatHealMonth,
  loadHealStore,
  patchHealItem,
  setHealItemStatus,
  smallWinsForItem,
  type HealItem,
  type HealStoreV1,
} from "@/lib/heal-store";
import { SelectChevron } from "@/components/select-chevron";
import { Link, useRouter } from "@/lib/spa-nav";

function BackNextControls({
  onBack,
  onNext,
  nextLabel,
  nextDisabled,
}: {
  onBack: () => void;
  onNext: () => void;
  nextLabel: string;
  nextDisabled?: boolean;
}) {
  return (
    <div className="flex h-full w-full items-center gap-1">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex h-11 shrink-0 cursor-pointer items-center gap-0.5 rounded-full px-2.5 text-[15px] font-semibold text-foreground"
      >
        <svg
          viewBox="0 0 24 24"
          className="h-4 w-4"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden
        >
          <path d="M15 18l-6-6 6-6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        Back
      </button>
      <button
        type="button"
        disabled={nextDisabled}
        onClick={onNext}
        style={PRIMARY_ACCENT_FILL_STYLE}
        className="inline-flex h-11 min-w-0 flex-1 cursor-pointer items-center justify-center rounded-full border-transparent px-3 text-[15px] font-semibold accent-fill-gradient text-on-accent disabled:cursor-not-allowed disabled:opacity-40"
      >
        {nextLabel}
      </button>
    </div>
  );
}

/** Soft translucent Details pill for dark heroes.
 * Was: hero "Details" pill — replaced by colour swatch + Edit pencil
 * (consciously-heal-hero-colour-edit).
 */
export function HealHeroDetailsPill({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border border-[rgb(243_237_226_/_0.28)] bg-[rgb(243_237_226_/_0.12)] px-2.5 py-1 text-[12px] font-semibold text-[#F3EDE2]"
    >
      <Info className="size-3.5" strokeWidth={2} aria-hidden />
      {/* Was: Details */}
      Edit
    </button>
  );
}

export function HealHowFarYouveComeView({
  store,
  item,
  readOnly = false,
  onBack,
  onNext,
}: {
  store: HealStoreV1;
  item: HealItem;
  readOnly?: boolean;
  onBack: () => void;
  onNext?: () => void;
}) {
  const quotes = howFarQuotes(item);
  const events = moodEventsForItem(store, item.id);
  const span = howFarMoodSpan(store, item.id);
  const feelings = item.sensitive ? [] : howFarFeelingRows(store, item);
  const winsCount = smallWinsForItem(store, item.id).length;
  const lost = item.sensitive ? item.lostFeelings ?? [] : [];
  const started = formatHealDate(itemStartedAt(item)) || "";

  return (
    <div className={`${HEAL_PAGE} ${readOnly ? "pb-8" : "pb-28"}`}>
      <h1 className="font-display text-[28px] leading-tight text-foreground">
        How far you&apos;ve come
      </h1>
      <p className="mt-2 text-[15px] text-muted">
        {item.title}
        {started ? `, since ${started}` : ""}
      </p>

      {quotes ? (
        <section className="mt-5 rounded-2xl border border-border bg-card p-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
          <h2 className={HEAL_EYEBROW}>In your words</h2>
          <div className="mt-3">
            <p className="text-[12px] text-muted">
              {quotes.early.label}
              {quotes.early.date ? ` · ${quotes.early.date}` : ""}
            </p>
            <p className="mt-1 font-display text-[17px] leading-snug text-foreground">
              &ldquo;{quotes.early.text}&rdquo;
            </p>
          </div>
          <div className="mt-4 border-t border-border pt-4">
            <p className="text-[12px] text-muted">
              {quotes.recent.label}
              {quotes.recent.date ? ` · ${quotes.recent.date}` : ""}
            </p>
            <p className="mt-1 font-display text-[17px] leading-snug text-foreground">
              &ldquo;{quotes.recent.text}&rdquo;
            </p>
          </div>
        </section>
      ) : null}

      {events.length ? (
        <section className="mt-4 rounded-2xl border border-border bg-card p-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
          <h2 className={HEAL_EYEBROW}>How you&apos;ve been doing</h2>
          <div className="mt-3">
            <MoodStepChart events={events} range="all" height={160} />
          </div>
          {span ? (
            <p className="mt-3 text-[14px] text-foreground">
              From {span.first} to {span.current} since you started.
            </p>
          ) : null}
        </section>
      ) : null}

      {lost.length ? (
        <section className="mt-4 rounded-2xl border border-border bg-card p-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
          <h2 className={HEAL_EYEBROW}>What you&apos;ve lost</h2>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {lost.map((row) => (
              <span
                key={row.id}
                className="rounded-full border border-border bg-background px-2.5 py-1 text-[12px] font-medium text-foreground"
              >
                {row.text}
              </span>
            ))}
          </div>
        </section>
      ) : null}

      {!item.sensitive && (feelings.length || winsCount > 0) ? (
        <section className="mt-4 rounded-2xl border border-border bg-card px-5 py-4 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
          <h2 className={`${HEAL_EYEBROW} mb-1`}>
            {item.type === "pattern"
              ? "How you'd like to meet it"
              : "The feelings to find again"}
          </h2>
          <ul>
            {feelings.map((row) => (
              <li
                key={row.id}
                className="flex items-baseline justify-between gap-3 border-b border-border py-3 last:border-b-0"
              >
                <span className="min-w-0 text-[15px] text-foreground">
                  {row.label}
                </span>
                <span className="shrink-0 text-[14px] text-muted">
                  {FEELING_STATE_SHORT[row.from]} →{" "}
                  <span className="font-semibold text-foreground">
                    {FEELING_STATE_SHORT[row.to]}
                  </span>
                </span>
              </li>
            ))}
            {/* Was: "<n> next steps done out there" (consciously-heal-small-wins-seed). */}
            {winsCount > 0 ? (
              <li className="border-b border-border py-3 text-[15px] text-foreground last:border-b-0">
                {winsCount} small win{winsCount === 1 ? "" : "s"}
              </li>
            ) : null}
          </ul>
        </section>
      ) : null}

      {!readOnly && onNext ? (
        <CreateFlowFooterBar mobileFloating className="!pt-0 !pb-0">
          <BackNextControls onBack={onBack} onNext={onNext} nextLabel="Next" />
        </CreateFlowFooterBar>
      ) : (
        <button
          type="button"
          className={`${HEAL_OUTLINE} mt-6 w-full`}
          onClick={onBack}
        >
          Back
        </button>
      )}
    </div>
  );
}

export function HealLettingItRestView({
  item,
  onBack,
  onConfirm,
}: {
  item: HealItem;
  onBack: () => void;
  onConfirm: (restLine: string) => void;
}) {
  const router = useRouter();
  const [line, setLine] = useState(item.restLine?.trim() || "");

  return (
    <div className={`${HEAL_PAGE} pb-28`}>
      <h1 className="font-display text-[28px] leading-tight text-foreground">
        Letting it rest
      </h1>
      <p className="mt-2 text-[15px] leading-snug text-muted">
        It moves to Resting. Your journal entries, letters and meditations stay,
        and you can reopen it any time.
      </p>

      <section className="mt-5 rounded-2xl border border-border bg-card p-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
        <p className="text-[15px] leading-snug text-foreground">
          Made from this item: where you started, where you are now, and what
          you&apos;re carrying forward.
        </p>
        <button
          type="button"
          className={`${HEAL_PRIMARY} mt-4 h-12 w-full text-[15px]`}
          onClick={() => {
            rememberCreateOpenOrigin({
              label: item.title.trim() || "Heal",
              href: healItemHref(item),
            });
            router.push(
              `/meditate/create?step=shape&fromHeal=${encodeURIComponent(item.urlSlug || item.id)}`,
            );
          }}
        >
          <Sparkles aria-hidden className="size-4 shrink-0" strokeWidth={1.75} />
          Create it
        </button>
        <p className="mt-2 text-center text-[12px] text-muted">Optional</p>
      </section>

      <section className="mt-4 rounded-2xl border border-border bg-card p-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
        <p className="text-[13px] text-muted">
          Optional. Shown on the item while it rests.
        </p>
        <input
          value={line}
          onChange={(e) => setLine(e.target.value)}
          placeholder="What you'd want to remember about this"
          className="mt-3 w-full rounded-xl border border-border bg-background px-3 py-2.5 text-[15px] outline-none"
        />
      </section>

      <CreateFlowFooterBar mobileFloating className="!pt-0 !pb-0">
        <BackNextControls
          onBack={onBack}
          onNext={() => onConfirm(line.trim())}
          nextLabel="Let it rest"
        />
      </CreateFlowFooterBar>
    </div>
  );
}

export function HealLetItRestFlow({
  store,
  item,
  onStore,
  onCancel,
  onRested,
}: {
  store: HealStoreV1;
  item: HealItem;
  onStore: (next: HealStoreV1) => void;
  onCancel: () => void;
  onRested: () => void;
}) {
  const showHowFar = hasHowFarData(store, item);
  const [step, setStep] = useState<"how_far" | "letting">(
    showHowFar ? "how_far" : "letting",
  );

  if (step === "how_far") {
    return (
      <HealHowFarYouveComeView
        store={store}
        item={item}
        onBack={onCancel}
        onNext={() => setStep("letting")}
      />
    );
  }

  return (
    <HealLettingItRestView
      item={item}
      onBack={() => {
        if (showHowFar) setStep("how_far");
        else onCancel();
      }}
      onConfirm={(restLine) => {
        let next = loadHealStore();
        next = patchHealItem(next, item.id, {
          restLine: restLine || null,
        });
        next = setHealItemStatus(next, item.id, "at_peace");
        onStore(next);
        onRested();
      }}
    />
  );
}

export function HealRestingItemView({
  store,
  item,
  onReopen,
  onOpenHowFar,
}: {
  store: HealStoreV1;
  item: HealItem;
  onReopen: () => void;
  onOpenHowFar: () => void;
}) {
  const showHowFar = hasHowFarData(store, item);
  const summary = howFarSummaryLine(store, item);
  const since = formatHealMonth(item.restedAt)?.toUpperCase() || "";

  return (
    <div className="mx-auto flex w-full max-w-lg flex-col gap-4">
      <section
        className="relative overflow-hidden rounded-[18px] p-5 text-[#F3EDE2] shadow-[0_8px_30px_rgb(15_27_45_/_0.16)]"
        style={{
          backgroundColor: healItemHeroBase(item.colorId),
          backgroundImage: healItemHeroGradient(item.colorId),
        }}
      >
        {/* Was: navy-paisley-plate + healItemPaisleyUrl
            (consciously-heal-item-hero-flat → flat colour gradient). */}
        <div className="relative">
          <div className="flex items-start justify-between gap-2">
            <p
              className="min-w-0 flex-1 text-[11px] font-semibold uppercase tracking-[1.6px]"
              style={{ color: HEAL_SETUP_GOLD }}
            >
              Resolved{since ? ` since ${since}` : ""}
            </p>
            <button
              type="button"
              className="shrink-0 cursor-pointer text-[12px] font-semibold text-[rgb(243_237_226_/_0.85)]"
              onClick={onReopen}
            >
              Reopen
            </button>
          </div>
          <h1 className="mt-1.5 font-display text-[26px] leading-[1.1] lg:text-[32px]">
            {item.title}
          </h1>
          {item.restLine?.trim() ? (
            <p className="mt-4 font-display text-[17px] leading-snug text-[rgb(243_237_226_/_0.92)]">
              &ldquo;{item.restLine.trim()}&rdquo;
            </p>
          ) : null}
        </div>
      </section>

      {showHowFar ? (
        <button
          type="button"
          onClick={onOpenHowFar}
          className="flex w-full cursor-pointer items-center gap-3 rounded-2xl border border-border bg-card px-4 py-4 text-left shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]"
        >
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-semibold text-foreground">
              How far you&apos;ve come
            </span>
            {summary ? (
              <span className="mt-0.5 block text-[13px] text-muted">
                {summary}
              </span>
            ) : null}
          </span>
          <ChevronRight
            className="size-4 shrink-0 text-muted"
            strokeWidth={1.85}
            aria-hidden
          />
        </button>
      ) : null}

      <HealInYourJournalCard item={item} />
    </div>
  );
}

export function HealRestingOverviewCard({
  items,
  archivedCount = 0,
  onReopen,
}: {
  items: HealItem[];
  /** Soft-archived count — card still opens when only archived remain. */
  archivedCount?: number;
  onReopen: (itemId: string) => void;
}) {
  if (!items.length && archivedCount === 0) return null;
  return (
    <section
      data-dash-reveal
      className="mt-[18px] rounded-2xl border border-border bg-card px-4 py-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)] sm:mt-8"
    >
      <Link
        href="/heal/rested"
        className="flex cursor-pointer items-baseline justify-between gap-2 px-1"
      >
        <h2 className="text-xs font-semibold uppercase tracking-[1.6px] text-accent-strong">
          Resting
        </h2>
        <span className="flex items-center gap-1.5 text-[13px] text-muted">
          {items.length}
          <SelectChevron direction="right" className="!h-2.5 !w-2.5" />
        </span>
      </Link>
      {items.length > 0 ? (
        <ul className="mt-2">
          {items.map((item) => (
            <li key={item.id}>
              <div className="flex items-center gap-3 border-b border-border py-3.5 last:border-b-0">
                {/* Not openable while resting — open the Resting list or Reopen. */}
                <div className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold text-foreground">
                    {item.title}
                  </span>
                  <span className="mt-0.5 block text-[13px] text-muted">
                    Resting since {formatHealDate(item.restedAt) || "—"}
                  </span>
                  {restingCameUpAgain(item) ? (
                    <span className="mt-0.5 block text-[13px] font-medium text-accent-strong">
                      Came up again lately
                    </span>
                  ) : null}
                </div>
                <button
                  type="button"
                  className={`${HEAL_OUTLINE} !h-8 shrink-0 !px-3 !text-[13px]`}
                  onClick={() => onReopen(item.id)}
                >
                  Reopen
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 px-1 text-[13px] text-muted">
          {archivedCount === 1
            ? "1 archived item"
            : `${archivedCount} archived items`}
          . Open Resting to manage them.
        </p>
      )}
    </section>
  );
}
