/**
 * Heal item page — deeper layout (consciously-heal-deeper).
 * Mobile: stacked. Desktop: left = check-in + change; right = thought + practices.
 */

import { BookOpen, MessageSquare, Sparkles } from "lucide-react";
// Was: Leaf, MoreHorizontal — Lay to rest menu (consciously-heal-let-it-rest).
import { useEffect, useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
// Was: useRef + AppTopBarTrailingPortal for Lay to rest menu.
import {
  HEAL_OUTLINE,
  HEAL_PAGE,
  HEAL_PRIMARY,
  HealRiskPill,
  useHealStore,
} from "@/components/heal/heal-bits";
import { HealInYourJournalCard } from "@/components/heal/heal-in-your-journal-card";
import { journalNewEntryHref } from "@/lib/journal-links";
import {
  // Was: main-page long sections (heal-item-page-v2 moves these behind rows).
  // HealBadDayResult,
  // HealChangeCard,
  // HealItemHeader,
  HealPracticesDone,
  // Was: HealReleasedOffer (consciously-heal-let-it-rest).
  // HealReleasedOffer,
  // HealThenAndNowCard,
  HealThemeLink,
  // Was: HealThoughtCard (What you said page).
  // HealUpdateRow,
  // HealWhatItMeantCard,
  HealWaysToFillIt,
  HealWorkOnItList,
} from "@/components/heal/heal-deeper-sections";
import { HealFeelSlider } from "@/components/heal/heal-feel-slider";
import {
  HealFindingsCheckInSheet,
  type HealFindingsCheckInMode,
} from "@/components/heal/heal-findings-check-in-sheet";
import {
  // Was: HealFeelingStateSheet (test-fixes → chip dropdown).
  HealFillItReflectSheet,
  // Was: HealFindingsCard (consciously-heal-finding-again).
  // HealFindingsCard,
  HealItemHeroCard,
  // Was: HealItemNavRows, HealOneThingNextCard (heal-item-page-v4).
  HealSomethingElseSheet,
  // Was: HealWhatYouSaidPage (consciously-heal-details-slider).
} from "@/components/heal/heal-item-page-v2";
import { HealCarryingItemView } from "@/components/heal/heal-carrying-item-view";
// Was: HealCarryingSettingsSheet (consciously-heal-details-slider → Details).
import { HealItemDetailsPage } from "@/components/heal/heal-item-details";
/* Was: Finding the feelings again UI (consciously-heal-what-helps → What helps).
import {
  HealFindingAgainAllPage,
  // HealFindingAgainCard,
  // HealFindingEntryPage (per-thing check-ins — simplify-checkins).
} from "@/components/heal/heal-finding-again";
*/
import {
  HealWhatHelpsCard,
  HealWhatHelpsThingPage,
} from "@/components/heal/heal-what-helps";
import {
  HealFeelingsOverTimePage,
  HealInsightsMiniCard,
  // Was: HealInsightsPage (consciously-heal-chart-inline-lost-hero).
  // HealInsightsPage,
} from "@/components/heal/heal-insights";
import {
  HealLetterReadPage,
  HealLettersListPage,
  HealLetItGoView,
  HealUnsentLetterView,
} from "@/components/heal/heal-exercise-views";
import {
  HealHardDayLetterView,
  HealHardDayOfferCard,
} from "@/components/heal/heal-hard-day-letter";
import {
  HealHowFarYouveComeView,
  HealLetItRestFlow,
} from "@/components/heal/heal-let-it-rest";
/* Was: HealRestingItemView — resting/archived items are not openable;
   they live on /heal/rested. */
import { HealNewThoughtChat } from "@/components/heal/heal-new-thought-chat";
import { HealNextStepsCard } from "@/components/heal/heal-next-steps-card";
import {
  HealSmallWinsAllPage,
  HealSmallWinsCard,
} from "@/components/heal/heal-small-wins-card";
import { HealPracticeChatView } from "@/components/heal/heal-practice-chat";
import { HealPracticeDialog } from "@/components/heal/heal-practices";
import { BottomSheet } from "@/components/plan/raise-ceiling-panel";
import { setAppMobileSubpage } from "@/lib/app-mobile-subpage";
import {
  buildHealChangeSnapshot,
  HEAL_GUIDED_PRACTICES,
  journalLinesForReleased,
  latestCheckinScore,
  // Was: shouldOfferReleased (consciously-heal-let-it-rest — never suggest rest).
  // shouldOfferReleased,
  // Was: thoughtIsEmpty (What you said empty gate).
  type HealGuidedPracticeId,
  type HealPracticeRun,
} from "@/lib/heal-deeper";
import {
  hardDayLetterForItem,
  shouldShowHardDayLetterOffer,
} from "@/lib/heal-hard-day-letter";
import { checkinMoodPoint } from "@/lib/heal-insights";
import {
  isArchivedHealItem,
  isRestingHealItem,
} from "@/lib/heal-let-it-rest";
import { completeNextStepWithNote } from "@/lib/heal-next-steps";
import { healTalkChatHref } from "@/lib/assistant-chat-launch";
import { rememberCreateOpenOrigin } from "@/lib/create-open-origin";
import { healItemHref } from "@/lib/entity-href";
import {
  addHealCheckin,
  addHealFillItIdea,
  addHealQualityCheckin,
  confirmHealMood,
  currentView,
  deleteHealEntry,
  entriesForItem,
  formatHealDate,
  healActionDisplayText,
  healItemById,
  helpThingById,
  loadHealStore,
  patchHealFillItIdea,
  patchHealItem,
  setHealItemSensitive,
  setHealItemStatus,
  setHealQualityFeelingState,
  // Was: resolveThoughtField + setHealThoughtBehind (What you said / own-words toggle).
  staysHeavy,
  type HealAction,
  type HealFillItIdea,
  type HealItem,
  type HealStoreV1,
} from "@/lib/heal-store";
import {
  loadJournalStore,
  newJournalEntry,
  saveJournalStore,
} from "@/lib/journal-storage";
import { newJournalLink } from "@/lib/journal-links";
import { Navigate } from "react-router-dom";
import { useRouter } from "@/lib/spa-nav";

/* Was: thoughtIsEmptyLocal for What you said empty → update.
function thoughtIsEmptyLocal(item: HealItem): boolean {
  return thoughtIsEmpty(item.thoughtBehind);
}
*/

type Mode =
  | { kind: "item" }
  | {
      kind: "practice";
      id: HealGuidedPracticeId | "find_thought";
      autoListen?: boolean;
    }
  | { kind: "write15" }
  | { kind: "update" }
  | { kind: "practice_read"; run: HealPracticeRun }
  | { kind: "released" }
  // | { kind: "said" } // Was: What you said
  | { kind: "details" }
  | { kind: "insights" }
  | { kind: "ways" }
  | { kind: "steps" }
  | { kind: "practices" }
  | { kind: "letters" }
  | { kind: "letter_read"; entryId: string }
  | { kind: "letter_write"; entryId?: string }
  | { kind: "let_it_rest" }
  | { kind: "how_far" }
  | { kind: "small_wins" }
  | { kind: "feelings_over_time" }
  | { kind: "help_thing"; thingId: string }
  | {
      kind: "finding_all";
      scrollToGroup?: "worked" | "to_try" | "didnt_work";
      /** @deprecated finding-again-fix — use scrollToGroup. */
      scrollToDidntWork?: boolean;
    }
  | { kind: "finding_entry"; entryId: string };

export function HealItemDeeperView({ itemId }: { itemId: string }) {
  const [store, setStore] = useHealStore();
  const item = healItemById(store, itemId);
  const [mode, setMode] = useState<Mode>({ kind: "item" });
  const [feel, setFeel] = useState<number | null>(null);
  // Was: mobileMenu + Lay to rest (consciously-heal-let-it-rest → Details only).
  // const [mobileMenu, setMobileMenu] = useState(false);
  // const mobileMenuBtn = useRef<HTMLButtonElement>(null);
  // const [mobileMenuPos, setMobileMenuPos] = useState({ top: 0, right: 0 });
  // const [restOpen, setRestOpen] = useState(false);
  const [triedIdea, setTriedIdea] = useState<HealFillItIdea | null>(null);
  const [checkInMode, setCheckInMode] =
    useState<HealFindingsCheckInMode>("check_in");
  // Was: qualityAnswers + triedNote (preselected No) — heal-check-in-sheet.
  const [somethingElse, setSomethingElse] = useState(false);
  const [reflectOpen, setReflectOpen] = useState(false);
  const [reflectText, setReflectText] = useState("");
  const [reflectKind, setReflectKind] = useState<"already" | "to_try">(
    "already",
  );
  /* Was: feelingEdit + feelingDraft for HealFeelingStateSheet (test-fixes). */
  const [didOpenStep, setDidOpenStep] = useState<HealAction | null>(null);
  const [stepFeel, setStepFeel] = useState(7);
  const [stepNote, setStepNote] = useState("");
  // Was: carryingSettingsOpen + HealCarryingSettingsSheet
  const router = useRouter();
  useEffect(() => {
    if (!item) return;
    const latest = latestCheckinScore(store, item.id);
    setFeel(latest?.score ?? null);
  }, [item?.id, store]);

  useEffect(() => {
    if (!item) return;
    /* Was: status === "released" → mode released look-back.
       Released / let-it-rest / archived all use Resting item chrome now. */
    if (
      (isRestingHealItem(item) || isArchivedHealItem(item)) &&
      mode.kind === "item"
    ) {
      return;
    }
  }, [item?.id, item?.status, item?.archivedAt, mode.kind]);

  // useLayoutEffect so sun/back + title swap in the same paint as the page.
  useLayoutEffect(() => {
    if (!item) {
      setAppMobileSubpage(null);
      return;
    }
    /* Was: Insights subpage (consciously-heal-chart-inline-lost-hero → inline chart).
    if (mode.kind === "insights") {
      setAppMobileSubpage({
        parent: item.title,
        title: "Insights",
        onBack: () => setMode({ kind: "item" }),
      });
      return () => setAppMobileSubpage(null);
    }
    */
    if (mode.kind === "let_it_rest") {
      setAppMobileSubpage({
        parent: item.title,
        title: "Let it rest",
        onBack: () => setMode({ kind: "details" }),
      });
      return () => setAppMobileSubpage(null);
    }
    if (mode.kind === "how_far") {
      setAppMobileSubpage({
        parent: item.title,
        title: "Let it rest",
        onBack: () => setMode({ kind: "item" }),
      });
      return () => setAppMobileSubpage(null);
    }
    if (mode.kind === "small_wins") {
      setAppMobileSubpage({
        parent: item.title,
        title: "Small wins",
        onBack: () => setMode({ kind: "item" }),
      });
      return () => setAppMobileSubpage(null);
    }
    if (mode.kind === "practice") {
      const def =
        mode.id === "find_thought"
          ? null
          : HEAL_GUIDED_PRACTICES.find((p) => p.id === mode.id);
      setAppMobileSubpage({
        parent: item.title,
        title:
          mode.id === "find_thought"
            ? "Find the thought"
            : mode.id === "then_and_now" && item.type === "pattern"
              ? "Before it starts"
              : (def?.name ?? "Exercise"),
        onBack: () => setMode({ kind: "item" }),
      });
      return () => setAppMobileSubpage(null);
    }
    if (mode.kind === "details") {
      setAppMobileSubpage({
        parent: item.title,
        /* Was: title "Details" (consciously-heal-hero-colour-edit). */
        title: "Edit",
        onBack: () => setMode({ kind: "item" }),
      });
      return () => setAppMobileSubpage(null);
    }
    if (mode.kind === "feelings_over_time") {
      // Full mood screen (simplify-checkins). Was: "Each feeling over time".
      setAppMobileSubpage({
        parent: item.title,
        title: "How you've been doing",
        onBack: () => setMode({ kind: "item" }),
      });
      return () => setAppMobileSubpage(null);
    }
    if (mode.kind === "help_thing") {
      const thing = helpThingById(store, mode.thingId);
      setAppMobileSubpage({
        parent: item.title,
        title: thing?.text?.trim() || "What helps",
        onBack: () => setMode({ kind: "item" }),
      });
      return () => setAppMobileSubpage(null);
    }
    if (mode.kind === "finding_all") {
      setAppMobileSubpage({
        parent: item.title,
        title:
          item.type === "pattern"
            ? "Meeting it differently"
            : "Finding the feelings again",
        onBack: () => setMode({ kind: "item" }),
      });
      return () => setAppMobileSubpage(null);
    }
    if (mode.kind === "finding_entry") {
      const entry = (store.findingEntries ?? []).find(
        (e) => e.id === mode.entryId,
      );
      setAppMobileSubpage({
        parent: item.title,
        title: entry?.text?.trim() || "Entry",
        onBack: () => setMode({ kind: "finding_all" }),
      });
      return () => setAppMobileSubpage(null);
    }
    if (mode.kind === "letters") {
      setAppMobileSubpage({
        parent: item.title,
        title: "Unsent letters",
        onBack: () => setMode({ kind: "item" }),
      });
      return () => setAppMobileSubpage(null);
    }
    if (mode.kind === "letter_read") {
      setAppMobileSubpage({
        parent: item.title,
        title: "Unsent letter",
        onBack: () => setMode({ kind: "letters" }),
      });
      return () => setAppMobileSubpage(null);
    }
    if (mode.kind === "letter_write") {
      setAppMobileSubpage({
        parent: item.title,
        title: "Unsent letter",
        onBack: () =>
          setMode(
            mode.entryId ? { kind: "letter_read", entryId: mode.entryId } : { kind: "letters" },
          ),
      });
      return () => setAppMobileSubpage(null);
    }
    if (mode.kind === "update") {
      setAppMobileSubpage({
        parent: item.title,
        title: "Update",
        onBack: () => setMode({ kind: "item" }),
      });
      return () => setAppMobileSubpage(null);
    }
    /* Was: mode.kind === "said" → "What you said" */
    setAppMobileSubpage(null);
    return () => setAppMobileSubpage(null);
  }, [item?.id, item?.title, mode, store.findingEntries]);

  /* Was: saveThoughtDraft + toggleOwnWords for HealWhatYouSaidPage. */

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
    let next = addHealCheckin(loadHealStore(), item!.id, score, null);
    if (
      checkinMoodPoint(score) > 2 &&
      item!.hardDayLetterNotNowAt
    ) {
      next = patchHealItem(next, item!.id, { hardDayLetterNotNowAt: null });
    }
    commit(next);
  }

  function confirmMood() {
    commit(confirmHealMood(loadHealStore(), item!.id));
  }

  if (mode.kind === "letters") {
    return (
      <div className={HEAL_PAGE}>
        <HealLettersListPage
          store={store}
          item={item}
          onStore={commit}
          onWriteNew={() => setMode({ kind: "letter_write" })}
          onOpenLetter={(entryId) => setMode({ kind: "letter_read", entryId })}
        />
      </div>
    );
  }

  if (mode.kind === "letter_read") {
    const letter = entriesForItem(store, item.id).find(
      (e) => e.id === mode.entryId && e.kind === "letter",
    );
    if (!letter) {
      return (
        <div className={HEAL_PAGE}>
          <p className="text-sm text-muted">This letter isn&apos;t here anymore.</p>
          <button
            type="button"
            className="mt-3 cursor-pointer text-[13px] font-semibold text-accent-strong"
            onClick={() => setMode({ kind: "letters" })}
          >
            Back to letters
          </button>
        </div>
      );
    }
    return (
      <div className={HEAL_PAGE}>
        <HealLetterReadPage
          letter={letter}
          onEdit={() =>
            setMode({ kind: "letter_write", entryId: letter.id })
          }
          onDelete={() => {
            if (!window.confirm("Delete this letter?")) return;
            commit(deleteHealEntry(loadHealStore(), letter.id));
            setMode({ kind: "letters" });
          }}
        />
      </div>
    );
  }

  if (mode.kind === "letter_write") {
    return (
      <HealUnsentLetterView
        item={item}
        store={store}
        onStore={commit}
        editEntryId={mode.entryId ?? null}
        onClose={() => setMode({ kind: "letters" })}
      />
    );
  }

  if (mode.kind === "practice") {
    if (mode.id === "unsent_letter") {
      return (
        <HealUnsentLetterView
          item={item}
          store={store}
          onStore={commit}
          onClose={() => setMode({ kind: "item" })}
        />
      );
    }
    if (mode.id === "hard_day_letter") {
      return (
        <HealHardDayLetterView
          item={item}
          store={store}
          onStore={commit}
          onClose={() => setMode({ kind: "item" })}
          autoListen={mode.autoListen === true}
        />
      );
    }
    if (mode.id === "let_it_go") {
      return (
        <HealLetItGoView
          item={item}
          store={store}
          onStore={commit}
          onClose={() => setMode({ kind: "item" })}
        />
      );
    }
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

  /* Was: HealInsightsPage tap-through (consciously-heal-chart-inline-lost-hero).
  if (mode.kind === "insights" && !item.sensitive) {
    return (
      <div className={HEAL_PAGE}>
        <HealInsightsPage
          store={store}
          item={item}
          onBack={() => setMode({ kind: "item" })}
        />
      </div>
    );
  }
  */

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

  /* Was: mode.kind === "released" || status === "released" → HealReleasedLookBack.
     Soft-archive uses Resting item view with Unarchive instead. */

  if (mode.kind === "let_it_rest") {
    return (
      <HealLetItRestFlow
        store={store}
        item={item}
        onStore={commit}
        onCancel={() => setMode({ kind: "details" })}
        onRested={() => router.push("/heal/rested")}
      />
    );
  }

  if (mode.kind === "how_far") {
    return (
      <HealHowFarYouveComeView
        store={store}
        item={item}
        readOnly
        onBack={() => setMode({ kind: "item" })}
      />
    );
  }

  if (mode.kind === "small_wins") {
    return (
      <div className={HEAL_PAGE}>
        <HealSmallWinsAllPage store={store} item={item} onStore={commit} />
      </div>
    );
  }

  if (mode.kind === "feelings_over_time") {
    return (
      <div className={HEAL_PAGE}>
        <HealFeelingsOverTimePage
          store={store}
          item={item}
          onOpenSmallWins={() => setMode({ kind: "small_wins" })}
        />
      </div>
    );
  }

  if (mode.kind === "help_thing") {
    return (
      <div className={HEAL_PAGE}>
        <HealWhatHelpsThingPage
          store={store}
          item={item}
          thingId={mode.thingId}
          onStore={commit}
        />
      </div>
    );
  }

  /* Was: Finding the feelings again full list (consciously-heal-what-helps).
  if (mode.kind === "finding_all") {
    return (
      <div className={HEAL_PAGE}>
        <HealFindingAgainAllPage
          store={store}
          item={item}
          onStore={commit}
          scrollToGroup={
            mode.scrollToDidntWork
              ? "didnt_work"
              : (mode.scrollToGroup ?? "to_try")
          }
        />
      </div>
    );
  }
  */

  /* Was: per-thing check-in / finding_entry (consciously-heal-what-helps).
  if (mode.kind === "finding_entry") {
    return (
      <div className={HEAL_PAGE}>
        <HealFindingAgainAllPage
          store={store}
          item={item}
          onStore={commit}
          initialEditId={mode.entryId}
        />
      </div>
    );
  }
  */

  if (mode.kind === "details") {
    return (
      <div className={HEAL_PAGE}>
        <HealItemDetailsPage
          item={item}
          store={store}
          onStore={commit}
          onBack={() => setMode({ kind: "item" })}
          onLetItRest={
            isRestingHealItem(item) || isArchivedHealItem(item)
              ? undefined
              : () => setMode({ kind: "let_it_rest" })
          }
        />
      </div>
    );
  }

  /* Was: HealRestingItemView for resting/archived — not openable; redirect. */
  if (
    (isRestingHealItem(item) || isArchivedHealItem(item)) &&
    mode.kind === "item"
  ) {
    return <Navigate to="/heal/rested" replace />;
  }

  /* Was: mode.kind === "said" → HealWhatYouSaidPage */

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
            setCheckInMode(
              idea.kind === "to_try" ? "tried" : "check_in",
            );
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
            onOpenLetters={() => setMode({ kind: "letters" })}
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

  // Was: offerReleased = shouldOfferReleased (consciously-heal-let-it-rest — never suggest).
  // const offerReleased = shouldOfferReleased(store, item);
  const heavy = staysHeavy(store, item.id);
  const hardDayLetter = hardDayLetterForItem(store, item.id);
  const showHardDayOffer =
    hardDayLetter != null &&
    shouldShowHardDayLetterOffer(store, item, feel);

  if (item.sensitive && mode.kind === "item") {
    /* Was: HEAL_PAGE wrapper around inset carrying hero
       (consciously-heal-item-hero-fullbleed → carrying owns full-bleed + cream). */
    return (
      <div className="w-full min-w-0">
        <HealCarryingItemView
          store={store}
          item={item}
          score={feel}
          onStore={(next) => {
            commit(next);
            const latest = latestCheckinScore(next, item.id);
            setFeel(latest?.score ?? null);
          }}
          onOpenTalk={() => {
            // Was: stash + push /chat (hub sun flash) — seed thread + nested URL
            // so back + Chat / New chat paints with the page.
            router.push(healTalkChatHref(item.id));
          }}
          onOpenPractice={(id) => {
            if (!item.aiEnabled) {
              commit(
                patchHealItem(loadHealStore(), item.id, { aiEnabled: true }),
              );
            }
            setMode({ kind: "practice", id });
          }}
          onOpenLetters={() => setMode({ kind: "letters" })}
          onOpenDetails={() => setMode({ kind: "details" })}
          onSwitchToFull={() => {
            // Stay on item after leaving carrying — not Update setup chat.
            setMode({ kind: "item" });
          }}
          onOpenSmallWins={() => setMode({ kind: "small_wins" })}
          hardDayOffer={
            showHardDayOffer && hardDayLetter
              ? {
                  letter: hardDayLetter,
                  onListen: () =>
                    setMode({
                      kind: "practice",
                      id: "hard_day_letter",
                      autoListen: true,
                    }),
                  onRead: () =>
                    setMode({ kind: "practice", id: "hard_day_letter" }),
                  onNotNow: () =>
                    commit(
                      patchHealItem(loadHealStore(), item.id, {
                        hardDayLetterNotNowAt: new Date().toISOString(),
                      }),
                    ),
                }
              : null
          }
        />
        {/* Was: onOpenInsights / insightsOpen → HealInsightsPage
            (consciously-heal-chart-inline-lost-hero). */}
        {/* Was: HealCarryingSettingsSheet */}
      </div>
    );
  }

  return (
    <div className="w-full min-w-0">
      {/* Was: AppTopBarTrailingPortal More → Lay to rest
          (consciously-heal-let-it-rest → Details only). */}

      {/* Was: hero inset inside HEAL_PAGE left column
          (consciously-heal-item-hero-fullbleed → full-bleed above cream sheet). */}
      <HealItemHeroCard
        store={store}
        item={item}
        score={feel}
        onCheckIn={saveFeel}
        onConfirmMood={confirmMood}
        onSetFeelingState={(quality, state) => {
          commit(
            setHealQualityFeelingState(
              loadHealStore(),
              item.id,
              quality.id,
              state,
            ),
          );
        }}
        onOpenDetails={() => setMode({ kind: "details" })}
        onColorChange={(colorId) => {
          commit(patchHealItem(loadHealStore(), item.id, { colorId }));
        }}
      />

      {/* Cream sheet below the hero (consciously-heal-item-hero-fullbleed).
          Was: absolute top-full h-[100vh] cream extender — expanded scrollHeight.
          Was: min-h-[100dvh] — dead cream gap on short item pages. */}
      <div className="relative flex w-full flex-col bg-background">
        <div className={`${HEAL_PAGE} relative z-[1]`}>
      {item.riskAt ? (
        <div className="mb-3 flex justify-end">
          <HealRiskPill show />
        </div>
      ) : null}

      {/* Was: HealReleasedOffer (consciously-heal-let-it-rest — never suggest rest).
      {offerReleased ? (
        <div className="mb-4">
          <HealReleasedOffer … />
        </div>
      ) : null}
      */}

      {/* min-w-0: grid items default min-width:auto and will blow past the
          viewport when a child (chart / long labels) has a large min-content. */}
      <div className="grid min-w-0 items-start gap-5 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-4">
          {/* Quick actions under hero (consciously-heal-journal-steps). */}
          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              className={`${HEAL_PRIMARY} h-12 w-full text-[15px]`}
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
              Create a meditation
            </button>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                className={`${HEAL_OUTLINE} h-12 w-full text-[14px]`}
                onClick={() => {
                  // Was: stash + push /chat (hub sun flash).
                  router.push(healTalkChatHref(item.id));
                }}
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
                className={`${HEAL_OUTLINE} h-12 w-full text-[14px]`}
                onClick={() =>
                  router.push(
                    journalNewEntryHref({
                      targetType: "heal_item",
                      targetId: item.id,
                      label: item.title,
                    }),
                  )
                }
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
          {showHardDayOffer && hardDayLetter ? (
            <HealHardDayOfferCard
              letter={hardDayLetter}
              onListen={() =>
                setMode({
                  kind: "practice",
                  id: "hard_day_letter",
                  autoListen: true,
                })
              }
              onRead={() =>
                setMode({ kind: "practice", id: "hard_day_letter" })
              }
              onNotNow={() =>
                commit(
                  patchHealItem(loadHealStore(), item.id, {
                    hardDayLetterNotNowAt: new Date().toISOString(),
                  }),
                )
              }
            />
          ) : null}
          {/* Was: HealFindingsCard (consciously-heal-finding-again → unified list below).
          <HealFindingsCard … />
          */}
          {item.switchedFromSensitive ? (
            <button
              type="button"
              className="w-full cursor-pointer rounded-2xl border border-border bg-card px-4 py-3.5 text-left text-[14px] font-semibold text-muted shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]"
              onClick={() =>
                commit(
                  setHealItemSensitive(loadHealStore(), item.id, true, {
                    fromUserSwitch: true,
                  }),
                )
              }
            >
              Switch back to the sensitive page
            </button>
          ) : null}
          {/* Was: HealOneThingNextCard (heal-item-page-v4). */}
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          {/* Page order: Exercises → How you've been doing → What helps →
              Small wins → Journal (consciously-heal-what-helps). */}
          <HealWorkOnItList
            store={store}
            item={item}
            onOpenLetters={() => setMode({ kind: "letters" })}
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
          <HealInsightsMiniCard
            store={store}
            item={item}
            onOpenFeelingsOverTime={() =>
              setMode({ kind: "feelings_over_time" })
            }
            onOpenSmallWins={() => setMode({ kind: "small_wins" })}
          />
          <HealWhatHelpsCard
            store={store}
            item={item}
            onStore={commit}
            onOpenThing={(thingId) => setMode({ kind: "help_thing", thingId })}
          />
          {/* Was: HealFindingAgainCard (consciously-heal-what-helps).
          <HealFindingAgainCard
            store={store}
            item={item}
            onStore={commit}
            onOpenGroup={(group) =>
              setMode({ kind: "finding_all", scrollToGroup: group })
            }
          />
          */}
          <HealSmallWinsCard
            store={store}
            item={item}
            onStore={commit}
            onOpenAll={() => setMode({ kind: "small_wins" })}
          />
          {/* Was: HealNextStepsCard (finding-again).
          <HealNextStepsCard store={store} item={item} onStore={commit} />
          */}
          <HealInYourJournalCard item={item} />
          {/* Was: HealMeditationLite under Next steps (consciously-heal-journal-steps → hero CTAs).
          <HealMeditationLite
            onCreate={() => {
              rememberCreateOpenOrigin({
                label: item.title.trim() || "Heal",
                href: healItemHref(item),
              });
              router.push(
                `/meditate/create?step=shape&fromHeal=${encodeURIComponent(item.urlSlug || item.id)}`,
              );
            }}
          />
          */}
          {/* Was: What you said card → Details in hero (consciously-heal-details-slider).
          <button … setMode(said|update) … What you said … />
          */}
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
          {/* Was: Lay to rest desktop button (consciously-heal-let-it-rest → Details).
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
          */}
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

      {/* Was: RestDialog (consciously-heal-let-it-rest → Let it rest flow).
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
      */}

      <HealSomethingElseSheet
        open={somethingElse}
        onClose={() => setSomethingElse(false)}
        onWays={() => setMode({ kind: "ways" })}
        onSteps={() => setMode({ kind: "steps" })}
        onPractice={() => setMode({ kind: "practices" })}
        onDetails={() => setMode({ kind: "details" })}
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

      {/* Was: HealFeelingStateSheet bottom sheet + Save (test-fixes → chip dropdown). */}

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

      {/* Was: "How was it?" BottomSheet with preselected No + sky segments (heal-check-in-sheet). */}
      <HealFindingsCheckInSheet
        open={!!triedIdea}
        item={item}
        idea={triedIdea}
        mode={checkInMode}
        onClose={() => setTriedIdea(null)}
        onSave={({ answers, note }) => {
          if (!triedIdea) return;
          let next = addHealQualityCheckin(loadHealStore(), {
            itemId: item.id,
            ideaId: triedIdea.id,
            answers,
            note,
          });
          if (triedIdea.kind === "to_try") {
            next = patchHealFillItIdea(next, item.id, triedIdea.id, {
              kind: "already",
            });
          }
          const trimmed = note.trim();
          if (trimmed) {
            const ideaText =
              item.useOwnWords && triedIdea.textOwn?.trim()
                ? triedIdea.textOwn
                : triedIdea.text;
            const entry = newJournalEntry({
              title: ideaText.slice(0, 80),
              contentHtml: `<p>${trimmed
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
      />
        </div>
      </div>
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
        <span className="block text-[11px] font-semibold uppercase tracking-[1.6px] text-accent-strong">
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
            What you tell yourself about it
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
