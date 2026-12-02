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
  // Was: main-page long sections (heal-item-page-v2 moves these behind rows).
  // HealBadDayResult,
  // HealChangeCard,
  // HealItemHeader,
  HealPracticesDone,
  HealReleasedOffer,
  // HealThenAndNowCard,
  HealThemeLink,
  HealThoughtCard,
  // HealUpdateRow,
  // HealWhatItMeantCard,
  HealWaysToFillIt,
  HealWorkOnItList,
} from "@/components/heal/heal-deeper-sections";
import { HealFeelSlider } from "@/components/heal/heal-feel-slider";
import {
  HealFillItReflectSheet,
  HealItemHeroCard,
  // Was: HealItemNavRows, HealOneThingNextCard (heal-item-page-v4).
  HealSomethingElseSheet,
  HealWhatYouSaidPage,
} from "@/components/heal/heal-item-page-v2";
import { HealNewThoughtChat } from "@/components/heal/heal-new-thought-chat";
import { HealNextStepsCard } from "@/components/heal/heal-next-steps-card";
import { HealPracticeChatView } from "@/components/heal/heal-practice-chat";
import { HealPracticeDialog } from "@/components/heal/heal-practices";
import { BottomSheet } from "@/components/plan/raise-ceiling-panel";
import {
  buildHealChangeSnapshot,
  HEAL_GUIDED_PRACTICES,
  journalLinesForReleased,
  latestCheckinScore,
  shouldOfferReleased,
  thoughtIsEmpty,
  type HealGuidedPracticeId,
  type HealPracticeRun,
} from "@/lib/heal-deeper";
import { completeNextStepWithNote } from "@/lib/heal-next-steps";
import { healItemHref } from "@/lib/entity-href";
import {
  addHealCheckin,
  addHealFillItIdea,
  addHealQualityCheckin,
  currentView,
  formatHealDate,
  healActionDisplayText,
  healItemById,
  loadHealStore,
  patchHealItem,
  qualityLabel,
  resolveThoughtField,
  setHealItemStatus,
  setHealThoughtBehind,
  staysHeavy,
  type HealAction,
  type HealFillItIdea,
  type HealItem,
  type HealQualityAnswer,
  type HealStoreV1,
} from "@/lib/heal-store";
import {
  loadJournalStore,
  newJournalEntry,
  saveJournalStore,
} from "@/lib/journal-storage";
import { newJournalLink } from "@/lib/journal-links";
import { useRouter } from "@/lib/spa-nav";

function thoughtIsEmptyLocal(item: HealItem): boolean {
  return thoughtIsEmpty(item.thoughtBehind);
}

type Mode =
  | { kind: "item" }
  | { kind: "practice"; id: HealGuidedPracticeId | "find_thought" }
  | { kind: "write15" }
  | { kind: "update" }
  | { kind: "practice_read"; run: HealPracticeRun }
  | { kind: "released" }
  | { kind: "said" }
  | { kind: "ways" }
  | { kind: "steps" }
  | { kind: "practices" };

export function HealItemDeeperView({ itemId }: { itemId: string }) {
  const [store, setStore] = useHealStore();
  const item = healItemById(store, itemId);
  const [mode, setMode] = useState<Mode>({ kind: "item" });
  const [feel, setFeel] = useState<number | null>(null);
  const [mobileMenu, setMobileMenu] = useState(false);
  const mobileMenuBtn = useRef<HTMLButtonElement>(null);
  const [mobileMenuPos, setMobileMenuPos] = useState({ top: 0, right: 0 });
  const [restOpen, setRestOpen] = useState(false);
  const [triedIdea, setTriedIdea] = useState<HealFillItIdea | null>(null);
  const [qualityAnswers, setQualityAnswers] = useState<
    Record<string, HealQualityAnswer>
  >({});
  const [triedNote, setTriedNote] = useState("");
  const [somethingElse, setSomethingElse] = useState(false);
  const [reflectOpen, setReflectOpen] = useState(false);
  const [reflectText, setReflectText] = useState("");
  const [reflectKind, setReflectKind] = useState<"already" | "to_try">(
    "already",
  );
  const [didOpenStep, setDidOpenStep] = useState<HealAction | null>(null);
  const [stepFeel, setStepFeel] = useState(7);
  const [stepNote, setStepNote] = useState("");
  const router = useRouter();
  const [savedFeelFlash, setSavedFeelFlash] = useState(false);

  useEffect(() => {
    if (!item) return;
    const latest = latestCheckinScore(store, item.id);
    setFeel(latest?.score ?? null);
  }, [item?.id]);

  useEffect(() => {
    if (!item || item.status !== "released") return;
    setMode({ kind: "released" });
  }, [item?.id, item?.status]);

  function saveThoughtDraft(draft: {
    thought: string;
    whatHappened: string;
    broughtUpBy: string;
    whereYouFeelIt: string;
    stopsYouFrom: string;
    whoYouWereThen: string;
    whatYouDidntKnow: string;
    whatYouMiss: string;
    whatYouDont: string;
    whatYouWantToKeep: string;
    whereBeliefFrom: string;
  }) {
    if (!item) return;
    const prev = item.thoughtBehind;
    const wording = { ...(prev?.wording ?? {}) };
    const sync = (
      key:
        | "thought"
        | "whatHappened"
        | "broughtUpBy"
        | "whereYouFeelIt"
        | "stopsYouFrom"
        | "whoYouWereThen"
        | "whatYouDidntKnow"
        | "whatYouMiss"
        | "whatYouDont"
        | "whatYouWantToKeep"
        | "whereBeliefFrom",
      value: string,
    ) => {
      // Manual edits show in both modes (heal-item-page-v4).
      wording[key] = { tidy: value, own: value };
    };
    sync("thought", draft.thought);
    sync("whatHappened", draft.whatHappened);
    sync("broughtUpBy", draft.broughtUpBy);
    sync("whereYouFeelIt", draft.whereYouFeelIt);
    sync("stopsYouFrom", draft.stopsYouFrom);
    sync("whoYouWereThen", draft.whoYouWereThen);
    sync("whatYouDidntKnow", draft.whatYouDidntKnow);
    sync("whatYouMiss", draft.whatYouMiss);
    sync("whatYouDont", draft.whatYouDont);
    sync("whatYouWantToKeep", draft.whatYouWantToKeep);
    sync("whereBeliefFrom", draft.whereBeliefFrom);
    commit(
      setHealThoughtBehind(loadHealStore(), item.id, {
        ...draft,
        wording,
      }),
    );
  }

  function toggleOwnWords(next: boolean) {
    if (!item) return;
    const tb = item.thoughtBehind;
    if (!tb) {
      commit(patchHealItem(loadHealStore(), item.id, { useOwnWords: next }));
      return;
    }
    let storeNext = patchHealItem(loadHealStore(), item.id, {
      useOwnWords: next,
    });
    storeNext = setHealThoughtBehind(storeNext, item.id, {
      thought: resolveThoughtField(tb, "thought", next) || tb.thought,
      whatHappened: resolveThoughtField(tb, "whatHappened", next),
      broughtUpBy: resolveThoughtField(tb, "broughtUpBy", next),
      whereYouFeelIt: resolveThoughtField(tb, "whereYouFeelIt", next),
      stopsYouFrom: resolveThoughtField(tb, "stopsYouFrom", next),
      whoYouWereThen: resolveThoughtField(tb, "whoYouWereThen", next),
      whatYouDidntKnow: resolveThoughtField(tb, "whatYouDidntKnow", next),
      whatYouMiss: resolveThoughtField(tb, "whatYouMiss", next),
      whatYouDont: resolveThoughtField(tb, "whatYouDont", next),
      whatYouWantToKeep: resolveThoughtField(tb, "whatYouWantToKeep", next),
      whereBeliefFrom: resolveThoughtField(tb, "whereBeliefFrom", next),
      wording: tb.wording,
    });
    commit(storeNext);
  }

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
    setSavedFeelFlash(true);
    window.setTimeout(() => setSavedFeelFlash(false), 1800);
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

  if (mode.kind === "update") {
    return (
      <HealNewThoughtChat
        updateItemId={item.id}
        onClose={() => setMode({ kind: "item" })}
        onCreated={() => {
          commit(loadHealStore());
          setMode({ kind: "item" });
        }}
      />
    );
  }

  if (mode.kind === "practice_read") {
    return (
      <PracticeReadOnly
        item={item}
        run={mode.run}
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

  if (mode.kind === "said") {
    return (
      <div className={HEAL_PAGE}>
        <HealWhatYouSaidPage
          item={item}
          onBack={() => setMode({ kind: "item" })}
          onUpdate={() => setMode({ kind: "update" })}
          onSave={saveThoughtDraft}
          onToggleOwnWords={toggleOwnWords}
        />
      </div>
    );
  }

  if (mode.kind === "ways") {
    return (
      <div className={HEAL_PAGE}>
        <button
          type="button"
          className="mb-4 cursor-pointer text-[13px] font-semibold text-heal-accent"
          onClick={() => setMode({ kind: "item" })}
        >
          ← Back
        </button>
        <HealWaysToFillIt
          store={store}
          item={item}
          onStore={commit}
          onTried={(idea) => {
            const init: Record<string, HealQualityAnswer> = {};
            for (const q of item.qualities) init[q.id] = "no";
            setQualityAnswers(init);
            setTriedNote("");
            setTriedIdea(idea);
          }}
          onAdd={() => {
            setReflectText("");
            setReflectKind("already");
            setReflectOpen(true);
          }}
        />
        <HealFillItReflectSheet
          open={reflectOpen}
          qualityLabelText=""
          value={reflectText}
          onChange={setReflectText}
          kind={reflectKind}
          onKindChange={setReflectKind}
          onClose={() => {
            setReflectOpen(false);
            setReflectText("");
          }}
          onSave={() => {
            const text = reflectText.trim();
            if (!text) return;
            commit(
              addHealFillItIdea(
                loadHealStore(),
                item.id,
                text,
                text,
                [],
                reflectKind,
              ),
            );
            setReflectOpen(false);
            setReflectText("");
          }}
        />
      </div>
    );
  }

  if (mode.kind === "steps") {
    return (
      <div className={HEAL_PAGE}>
        <button
          type="button"
          className="mb-4 cursor-pointer text-[13px] font-semibold text-heal-accent"
          onClick={() => setMode({ kind: "item" })}
        >
          ← Back
        </button>
        <HealNextStepsCard store={store} item={item} onStore={commit} />
      </div>
    );
  }

  if (mode.kind === "practices") {
    return (
      <div className={HEAL_PAGE}>
        <button
          type="button"
          className="mb-4 cursor-pointer text-[13px] font-semibold text-heal-accent"
          onClick={() => setMode({ kind: "item" })}
        >
          ← Back
        </button>
        <div className="flex flex-col gap-4">
          <HealWorkOnItList
            store={store}
            item={item}
            onOpen={(id) => {
              if (id === "write15") {
                setMode({ kind: "write15" });
                return;
              }
              if (!item.aiEnabled) {
                commit(
                  patchHealItem(loadHealStore(), item.id, { aiEnabled: true }),
                );
              }
              setMode({ kind: "practice", id });
            }}
          />
          <HealPracticesDone
            store={store}
            item={item}
            onOpen={(run) => setMode({ kind: "practice_read", run })}
          />
          <HealThemeLink store={store} item={item} onStore={commit} />
        </div>
      </div>
    );
  }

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
          <HealItemHeroCard
            store={store}
            item={item}
            score={feel}
            onCheckIn={saveFeel}
            onTried={(idea) => {
              const init: Record<string, HealQualityAnswer> = {};
              for (const q of item.qualities) init[q.id] = "no";
              setQualityAnswers(init);
              setTriedNote("");
              setTriedIdea(idea);
            }}
            onHowsItBeen={(idea) => {
              const init: Record<string, HealQualityAnswer> = {};
              for (const q of item.qualities) init[q.id] = "no";
              setQualityAnswers(init);
              setTriedNote("");
              setTriedIdea(idea);
            }}
            onAddFinding={() => {
              setReflectText("");
              setReflectKind("already");
              setReflectOpen(true);
            }}
          />
          {savedFeelFlash ? null : null}
          {/* Was: HealOneThingNextCard (heal-item-page-v4). */}
        </div>

        <div className="flex flex-col gap-4">
          <HealWorkOnItList
            store={store}
            item={item}
            onOpen={(id) => {
              if (id === "write15") {
                setMode({ kind: "write15" });
                return;
              }
              if (!item.aiEnabled) {
                commit(
                  patchHealItem(loadHealStore(), item.id, { aiEnabled: true }),
                );
              }
              setMode({ kind: "practice", id });
            }}
          />
          <HealNextStepsCard store={store} item={item} onStore={commit} />
          <HealMeditationLite
            onCreate={() =>
              router.push(
                `/meditate/create?step=shape&fromHeal=${encodeURIComponent(item.urlSlug || item.id)}`,
              )
            }
          />
          <button
            type="button"
            className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3.5 text-left shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]"
            onClick={() =>
              setMode(
                thoughtIsEmptyLocal(item)
                  ? { kind: "update" }
                  : { kind: "said" },
              )
            }
          >
            <span className="min-w-0">
              <span className="block text-[11px] font-semibold uppercase tracking-[1.6px] text-[#C8A46A]">
                What you said
              </span>
              <span className="mt-1 block whitespace-pre-wrap break-words text-[15px] leading-snug text-foreground">
                &ldquo;
                {resolveThoughtField(
                  item.thoughtBehind,
                  "thought",
                  item.useOwnWords,
                ) || "Add the thought behind it"}
                &rdquo;
              </span>
            </span>
            <span className="text-muted" aria-hidden>
              ›
            </span>
          </button>
          {/* Was: HealItemNavRows / Ways to fill it standalone (heal-item-page-v4). */}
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

      <HealSomethingElseSheet
        open={somethingElse}
        onClose={() => setSomethingElse(false)}
        onWays={() => setMode({ kind: "ways" })}
        onSteps={() => setMode({ kind: "steps" })}
        onPractice={() => setMode({ kind: "practices" })}
        onSaid={() =>
          setMode(
            thoughtIsEmptyLocal(item) ? { kind: "update" } : { kind: "said" },
          )
        }
      />

      <HealFillItReflectSheet
        open={reflectOpen}
        qualityLabelText=""
        value={reflectText}
        onChange={setReflectText}
        kind={reflectKind}
        onKindChange={setReflectKind}
        onClose={() => {
          setReflectOpen(false);
          setReflectText("");
        }}
        onSave={() => {
          const text = reflectText.trim();
          if (!text) return;
          commit(
            addHealFillItIdea(
              loadHealStore(),
              item.id,
              text,
              text,
              [],
              reflectKind,
            ),
          );
          setReflectOpen(false);
          setReflectText("");
        }}
      />

      <BottomSheet
        open={!!didOpenStep}
        onClose={() => setDidOpenStep(null)}
        title="How did it go?"
        top={120}
        footer={
          <div className="flex flex-col gap-2">
            <button
              type="button"
              className={HEAL_PRIMARY}
              onClick={() => {
                if (!didOpenStep) return;
                commit(
                  completeNextStepWithNote({
                    actionId: didOpenStep.id,
                    score: stepFeel,
                    note: stepNote,
                    item,
                  }),
                );
                setDidOpenStep(null);
              }}
            >
              Save
            </button>
          </div>
        }
      >
        {didOpenStep ? (
          <div className="flex flex-col gap-4 px-1 pb-2">
            <p className="whitespace-pre-wrap break-words text-[15px] text-foreground">
              {healActionDisplayText(didOpenStep, item.useOwnWords)}
            </p>
            <HealFeelSlider
              score={stepFeel}
              onChange={setStepFeel}
              title="How you feel now"
              dark={false}
            />
            <textarea
              value={stepNote}
              onChange={(e) => setStepNote(e.target.value)}
              rows={3}
              placeholder="Anything worth remembering? (optional)"
              className="w-full resize-none rounded-xl border border-border bg-background px-3 py-2 text-[15px] outline-none focus:border-heal-accent"
            />
          </div>
        ) : null}
      </BottomSheet>

      <BottomSheet
        open={!!triedIdea}
        onClose={() => setTriedIdea(null)}
        title="How was it?"
        top={100}
        footer={
          <button
            type="button"
            className={HEAL_PRIMARY}
            onClick={() => {
              if (!triedIdea) return;
              let next = addHealQualityCheckin(loadHealStore(), {
                itemId: item.id,
                ideaId: triedIdea.id,
                answers: qualityAnswers,
                note: triedNote,
              });
              const note = triedNote.trim();
              if (note) {
                const ideaText =
                  item.useOwnWords && triedIdea.textOwn?.trim()
                    ? triedIdea.textOwn
                    : triedIdea.text;
                const entry = newJournalEntry({
                  title: ideaText.slice(0, 80),
                  contentHtml: `<p>${note
                    .replace(/&/g, "&amp;")
                    .replace(/</g, "&lt;")
                    .replace(/>/g, "&gt;")}</p>`,
                });
                entry.links = [
                  newJournalLink({
                    entryId: entry.id,
                    targetType: "heal_item",
                    targetId: item.id,
                    label: item.title,
                  }),
                ];
                const j = loadJournalStore();
                saveJournalStore({
                  ...j,
                  entries: [entry, ...j.entries],
                });
                next = patchHealItem(next, item.id, {
                  journalEntryIds: [
                    entry.id,
                    ...item.journalEntryIds.filter((id) => id !== entry.id),
                  ],
                });
              }
              commit(next);
              setTriedIdea(null);
            }}
          >
            Save
          </button>
        }
      >
        {triedIdea ? (
          <div className="flex flex-col gap-4 px-1 pb-2">
            <p className="text-[15px] text-foreground">
              After:{" "}
              {(item.useOwnWords && triedIdea.textOwn?.trim()
                ? triedIdea.textOwn
                : triedIdea.text
              ).replace(/\.$/, "")}
              . Did you feel any of these?
            </p>
            {item.qualities.length ? (
              <ul className="space-y-3">
                {item.qualities.map((q) => (
                  <li
                    key={q.id}
                    className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <span className="text-[15px] text-foreground">
                      {qualityLabel(item, q)}
                    </span>
                    <div className="flex overflow-hidden rounded-full border border-border">
                      {(
                        [
                          ["no", "No"],
                          ["a_bit", "A bit"],
                          ["yes", "Yes"],
                        ] as const
                      ).map(([value, label]) => {
                        const on = qualityAnswers[q.id] === value;
                        return (
                          <button
                            key={value}
                            type="button"
                            className={`min-w-[4.5rem] cursor-pointer px-3 py-1.5 text-[13px] font-medium ${
                              on
                                ? "bg-sky-500 text-white"
                                : "bg-background text-muted"
                            }`}
                            onClick={() =>
                              setQualityAnswers((prev) => ({
                                ...prev,
                                [q.id]: value,
                              }))
                            }
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">
                No qualities on this item yet.
              </p>
            )}
            <label className="block">
              <span className="text-[13px] text-muted">
                What was it like? (optional)
              </span>
              <textarea
                value={triedNote}
                onChange={(e) => setTriedNote(e.target.value)}
                rows={3}
                className="mt-1.5 w-full resize-none rounded-xl border border-border bg-background px-3 py-2 text-[15px] outline-none focus:border-heal-accent"
              />
            </label>
          </div>
        ) : null}
      </BottomSheet>
    </div>
  );
}

function PracticeReadOnly({
  item,
  run,
  onClose,
}: {
  item: HealItem;
  run: HealPracticeRun;
  onClose: () => void;
}) {
  const def = HEAL_GUIDED_PRACTICES.find((p) => p.id === run.practiceId);
  const title = def?.name || run.resultLabel || "Practice";
  const day = formatHealDate(run.completedAt) || "";
  return (
    <div className={HEAL_PAGE}>
      <p className="text-[11px] font-semibold uppercase tracking-[1.6px] text-muted">
        {title}
        {day ? ` · ${day}` : ""}
      </p>
      <h1 className="mt-2 font-display text-[26px] leading-tight">
        Saved with {item.title}
      </h1>
      {run.resultText ? (
        <section className="mt-5 rounded-2xl border border-border bg-card p-5">
          <p className="font-display text-[18px] italic leading-snug">
            &ldquo;{run.resultText}&rdquo;
          </p>
        </section>
      ) : null}
      {run.messages.length ? (
        <ul className="mt-5 space-y-3">
          {run.messages.map((m, i) => (
            <li
              key={`${m.role}-${i}`}
              className={`rounded-2xl px-4 py-3 text-[15px] leading-snug ${
                m.role === "user"
                  ? "ml-6 bg-heal-tint text-foreground"
                  : "mr-6 border border-border bg-card text-foreground"
              }`}
            >
              {m.text}
            </li>
          ))}
        </ul>
      ) : null}
      <button type="button" className={`${HEAL_OUTLINE} mt-6`} onClick={onClose}>
        Back to {item.title}
      </button>
    </div>
  );
}

function HealMeditationLite({ onCreate }: { onCreate: () => void }) {
  return (
    <button
      type="button"
      onClick={onCreate}
      className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3.5 text-left shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]"
    >
      <span className="min-w-0">
        <span className="block text-[11px] font-semibold uppercase tracking-[1.6px] text-[#C8A46A]">
          Create meditation
        </span>
        <span className="mt-1 block text-[15px] text-foreground">
          Made from this item
        </span>
      </span>
      <span className="text-muted" aria-hidden>
        ›
      </span>
    </button>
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
  const oldThought =
    item.thoughtBehind?.history?.thought?.[
      (item.thoughtBehind.history.thought?.length ?? 0) - 1
    ]?.text || null;
  const nowSee =
    item.thenAndNowText || item.lastPracticeResult || good?.text || "";

  return (
    <div className={HEAL_PAGE}>
      <p
        className="text-[11px] font-semibold uppercase tracking-[1.6px]"
        style={{ color: "#C8A46A" }}
      >
        Resolved
      </p>
      <h1 className="mt-1 font-display text-[28px] leading-tight">{item.title}</h1>

      {oldThought || thought ? (
        <section className="mt-5 rounded-2xl border border-border bg-card p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[1.2px] text-muted">
            Thought behind it
          </p>
          {oldThought ? (
            <p className="mt-2 font-display text-[16px] italic text-muted line-through">
              &ldquo;{oldThought}&rdquo;
            </p>
          ) : null}
          {thought ? (
            <p className="mt-2 font-display text-[18px] italic">
              &ldquo;{thought}&rdquo;
            </p>
          ) : null}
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
