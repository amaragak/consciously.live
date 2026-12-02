/**
 * Heal item page — deeper layout (consciously-heal-deeper).
 * Mobile: stacked. Desktop: left = check-in + change; right = thought + practices.
 */

import { Leaf, MoreHorizontal } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AppTopBarTrailingPortal } from "@/components/app-primary-tabs";
import {
  HEAL_OUTLINE,
  HEAL_PAGE,
  HEAL_PRIMARY,
  HealRiskPill,
  useHealStore,
} from "@/components/heal/heal-bits";
import {
  HealBadDayResult,
  HealChangeCard,
  HealItemHeader,
  HealReleasedOffer,
  HealThemeLink,
  HealThoughtCard,
  HealWorkOnItList,
} from "@/components/heal/heal-deeper-sections";
import { HealFeelSlider } from "@/components/heal/heal-feel-slider";
import { HealPracticeChatView } from "@/components/heal/heal-practice-chat";
import { HealPracticeDialog } from "@/components/heal/heal-practices";
import {
  buildHealChangeSnapshot,
  isBadDayScore,
  journalLinesForReleased,
  latestCheckinScore,
  shouldOfferReleased,
  type HealGuidedPracticeId,
} from "@/lib/heal-deeper";
import { healItemHref } from "@/lib/entity-href";
import {
  addHealCheckin,
  currentView,
  healItemById,
  loadHealStore,
  patchHealItem,
  setHealItemStatus,
  setHealThoughtBehind,
  staysHeavy,
  type HealItem,
  type HealStoreV1,
} from "@/lib/heal-store";
import { useRouter } from "@/lib/spa-nav";

type Mode =
  | { kind: "item" }
  | { kind: "practice"; id: HealGuidedPracticeId | "find_thought" }
  | { kind: "write15" }
  | { kind: "released" };

export function HealItemDeeperView({ itemId }: { itemId: string }) {
  const [store, setStore] = useHealStore();
  const item = healItemById(store, itemId);
  const [mode, setMode] = useState<Mode>({ kind: "item" });
  const [feel, setFeel] = useState<number | null>(null);
  const [mobileMenu, setMobileMenu] = useState(false);
  const mobileMenuBtn = useRef<HTMLButtonElement>(null);
  const [mobileMenuPos, setMobileMenuPos] = useState({ top: 0, right: 0 });
  const [restOpen, setRestOpen] = useState(false);
  const router = useRouter();
  const feelTimer = useRef<number | null>(null);

  useEffect(() => {
    if (!item) return;
    const latest = latestCheckinScore(store, item.id);
    setFeel(latest?.score ?? 7);
  }, [item?.id]);

  useEffect(() => {
    if (!item || item.status !== "released") return;
    setMode({ kind: "released" });
  }, [item?.id, item?.status]);

  if (!item) {
    return (
      <div className={HEAL_PAGE}>
        <p className="text-sm text-muted">This isn&apos;t here anymore.</p>
      </div>
    );
  }

  function commit(next: HealStoreV1) {
    setStore(next);
  }

  function saveFeel(score: number) {
    setFeel(score);
    const next = addHealCheckin(loadHealStore(), item!.id, score, null);
    commit(next);
  }

  if (mode.kind === "practice") {
    return (
      <HealPracticeChatView
        item={item}
        practiceId={mode.id}
        store={store}
        onStore={commit}
        onClose={() => setMode({ kind: "item" })}
      />
    );
  }

  if (mode.kind === "released" || item.status === "released") {
    return (
      <HealReleasedLookBack
        store={store}
        item={item}
        onReopen={() => {
          commit(setHealItemStatus(loadHealStore(), item.id, "active"));
          setMode({ kind: "item" });
        }}
        onBack={() => router.push("/heal")}
      />
    );
  }

  const latest = latestCheckinScore(store, item.id);
  const showBadResult =
    isBadDayScore(feel ?? latest?.score) && Boolean(item.lastPracticeResult?.trim());
  const offerReleased = shouldOfferReleased(store, item);
  const heavy = staysHeavy(store, item.id);

  return (
    <div className={HEAL_PAGE}>
      <AppTopBarTrailingPortal>
        <button
          ref={mobileMenuBtn}
          type="button"
          aria-label="More"
          aria-expanded={mobileMenu}
          className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full text-nav-foreground lg:hidden"
          onClick={() => {
            const rect = mobileMenuBtn.current?.getBoundingClientRect();
            if (rect) {
              setMobileMenuPos({
                top: rect.bottom + 6,
                right: Math.max(8, window.innerWidth - rect.right),
              });
            }
            setMobileMenu((open) => !open);
          }}
        >
          <MoreHorizontal className="size-5" aria-hidden />
        </button>
      </AppTopBarTrailingPortal>
      {mobileMenu
        ? createPortal(
            <>
              <button
                type="button"
                aria-label="Close menu"
                className="fixed inset-0 z-[140] cursor-default"
                onClick={() => setMobileMenu(false)}
              />
              <div
                className="fixed z-[141] w-52 overflow-hidden rounded-xl border border-border bg-card py-1 shadow-lg"
                style={{ top: mobileMenuPos.top, right: mobileMenuPos.right }}
              >
                <button
                  type="button"
                  className="flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left text-sm font-semibold"
                  onClick={() => {
                    setMobileMenu(false);
                    setRestOpen(true);
                  }}
                >
                  <Leaf className="size-3.5" aria-hidden />
                  Lay to rest
                </button>
              </div>
            </>,
            document.body,
          )
        : null}

      {item.riskAt ? (
        <div className="mb-3 flex justify-end">
          <HealRiskPill show />
        </div>
      ) : null}

      {offerReleased ? (
        <div className="mb-4">
          <HealReleasedOffer
            onMark={() => {
              commit(setHealItemStatus(loadHealStore(), item.id, "released"));
              setMode({ kind: "released" });
            }}
            onDismiss={() =>
              commit(
                patchHealItem(loadHealStore(), item.id, {
                  releasedOfferDismissedAt: new Date().toISOString(),
                }),
              )
            }
          />
        </div>
      ) : null}

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <div className="flex flex-col gap-4">
          <HealItemHeader item={item} />
          <HealFeelSlider
            score={feel}
            onChange={(score) => {
              setFeel(score);
              if (feelTimer.current != null) window.clearTimeout(feelTimer.current);
              feelTimer.current = window.setTimeout(() => saveFeel(score), 450);
            }}
          />
          {showBadResult && item.lastPracticeResult ? (
            <HealBadDayResult text={item.lastPracticeResult} />
          ) : null}
          <HealChangeCard store={store} item={item} />
        </div>

        <div className="flex flex-col gap-4">
          <HealThoughtCard
            item={item}
            onFind={() => setMode({ kind: "practice", id: "find_thought" })}
            onSave={(draft) =>
              commit(setHealThoughtBehind(loadHealStore(), item.id, draft))
            }
          />
          <HealWorkOnItList
            store={store}
            item={item}
            onOpen={(id) => {
              if (id === "write15") {
                setMode({ kind: "write15" });
                return;
              }
              if (!item.aiEnabled) {
                commit(patchHealItem(loadHealStore(), item.id, { aiEnabled: true }));
              }
              setMode({ kind: "practice", id });
            }}
          />
          <HealThemeLink store={store} item={item} onStore={commit} />
          <HealMeditationLite
            item={item}
            onCreate={() =>
              router.push(
                `/meditate/create?step=shape&fromHeal=${encodeURIComponent(item.urlSlug || item.id)}`,
              )
            }
          />
          {heavy ? (
            <section className="rounded-2xl border border-heal-border bg-heal-tint p-4">
              <p className="text-sm text-foreground">
                This has stayed heavy for a while. Talking to someone can help when writing
                isn&apos;t enough.
              </p>
              <a href="/heal/support" className={`${HEAL_OUTLINE} mt-3 inline-flex`}>
                Need to talk to someone?
              </a>
            </section>
          ) : null}
          <div className="hidden lg:block">
            <button
              type="button"
              className={`${HEAL_OUTLINE} gap-1.5`}
              onClick={() => setRestOpen(true)}
            >
              <Leaf className="size-3.5" aria-hidden />
              Lay to rest
            </button>
          </div>
        </div>
      </div>

      {mode.kind === "write15" ? (
        <HealPracticeDialog
          item={item}
          practice="write15"
          store={store}
          onClose={() => setMode({ kind: "item" })}
          onStore={commit}
        />
      ) : null}

      {restOpen ? (
        <RestDialog
          item={item}
          onClose={() => setRestOpen(false)}
          onConfirm={() => {
            commit(setHealItemStatus(loadHealStore(), item.id, "at_peace"));
            setRestOpen(false);
            router.push("/heal");
          }}
        />
      ) : null}
    </div>
  );
}

function HealMeditationLite({
  item,
  onCreate,
}: {
  item: HealItem;
  onCreate: () => void;
}) {
  return (
    <section className="rounded-2xl border border-border bg-card p-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
      <h2 className="text-xs font-semibold uppercase tracking-[1.6px] text-heal-accent">
        Meditation
      </h2>
      <div className="mt-3 flex items-center justify-between gap-3">
        <p className="text-sm text-foreground">Create a meditation from how you see this now.</p>
        <button type="button" className={HEAL_OUTLINE} onClick={onCreate}>
          Create meditation
        </button>
      </div>
      <p className="mt-2 text-[12px] text-muted">
        Opens Shape with {item.title} attached.
      </p>
    </section>
  );
}

function RestDialog({
  item,
  onClose,
  onConfirm,
}: {
  item: HealItem;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return createPortal(
    <div className="fixed inset-0 z-[150] flex items-end justify-center sm:items-center sm:p-6">
      <button
        type="button"
        aria-label="Close"
        className="absolute inset-0 bg-[color-mix(in_srgb,var(--foreground)_55%,transparent)]"
        onClick={onClose}
      />
      <div className="relative w-full max-w-md rounded-t-[22px] border border-border bg-card p-5 shadow-xl sm:rounded-2xl">
        <h2 className="font-display text-[20px]">Lay {item.title} to rest?</h2>
        <p className="mt-2 text-sm text-muted">
          It moves to Laid to rest. You can reopen it any time.
        </p>
        <div className="mt-4 flex gap-2">
          <button type="button" className={HEAL_PRIMARY} onClick={onConfirm}>
            Lay to rest
          </button>
          <button type="button" className={HEAL_OUTLINE} onClick={onClose}>
            Cancel
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function HealReleasedLookBack({
  store,
  item,
  onReopen,
  onBack,
}: {
  store: HealStoreV1;
  item: HealItem;
  onReopen: () => void;
  onBack: () => void;
}) {
  const change = buildHealChangeSnapshot(store, item);
  const lines = journalLinesForReleased(item);
  const good = currentView(store, item.id, "good");
  const thought = item.thoughtBehind?.thought;
  const nowSee = item.lastPracticeResult || good?.text || "";

  return (
    <div className={HEAL_PAGE}>
      <p className="text-[11px] font-semibold uppercase tracking-[1.6px] text-heal-accent">
        Released
      </p>
      <h1 className="mt-1 font-display text-[28px] leading-tight">{item.title}</h1>

      {thought ? (
        <section className="mt-5 rounded-2xl border border-border bg-card p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[1.2px] text-muted">
            The old thought
          </p>
          <p className="mt-2 font-display text-[18px] italic">&ldquo;{thought}&rdquo;</p>
        </section>
      ) : null}

      {nowSee ? (
        <section className="mt-4 rounded-2xl border border-border bg-card p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[1.2px] text-muted">
            How you see it now
          </p>
          <p className="mt-2 font-display text-[18px] italic">&ldquo;{nowSee}&rdquo;</p>
        </section>
      ) : null}

      {change ? (
        <section className="mt-4 rounded-2xl border border-border bg-card p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[1.2px] text-muted">
            How it changed
          </p>
          <p className="mt-2 font-display text-[18px] leading-snug">{change.sentence}</p>
        </section>
      ) : null}

      {lines.length ? (
        <section className="mt-4 rounded-2xl border border-border bg-card p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[1.2px] text-muted">
            From your journal
          </p>
          <ul className="mt-3 space-y-3">
            {lines.map((line) => (
              <li key={line} className="font-display text-[16px] italic leading-snug">
                &ldquo;{line}&rdquo;
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="mt-6 flex flex-wrap gap-2">
        <button type="button" className={HEAL_PRIMARY} onClick={onReopen}>
          Reopen
        </button>
        <button type="button" className={HEAL_OUTLINE} onClick={onBack}>
          Back to Heal
        </button>
        <a className={`${HEAL_OUTLINE}`} href={healItemHref(item)}>
          Item page
        </a>
      </div>
    </div>
  );
}
