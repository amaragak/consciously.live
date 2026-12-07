/**
 * Heal › New / Update: ramble-first setup chat → confirm card
 * (heal-name-it-chat-v3 + setup-update-v4).
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { Pencil } from "lucide-react";
import { ChatThread } from "@/components/chat-thread";
import {
  HEAL_PRIMARY,
} from "@/components/heal/heal-bits";
import { HealItemColourRow } from "@/components/heal/heal-item-colour-row";
import { HealMoodSliderCard } from "@/components/heal/heal-mood-slider-card";
import { HealSetupChoice } from "@/components/heal/heal-setup-choice";
import {
  HealSetupForm,
  type HealSetupFormAnswers,
} from "@/components/heal/heal-setup-form";
import { HealSupportPreviewCard } from "@/components/heal/heal-support-card";
import { nextHealItemColorId } from "@/lib/heal-item-colors";
import type { LifeAreaColorId } from "@/lib/ideate-life-area-colors";
import {
  healPracticeChat,
  healSetupForm,
  type HealFindThoughtCard,
  type HealFindThoughtCoverage,
  type HealFindThoughtCoverageDetail,
  type HealPageSensitivity,
} from "@/lib/heal-ai";
import { pushAppToast } from "@/lib/app-toast";
// Was: post-setup AI next-steps screen (heal-after-setup removes it).
// import { healSuggestNextSteps } from "@/lib/heal-ai";
// import { saveNextStepsForItem } from "@/lib/heal-next-steps";
import {
  healJournalContext,
  listOpenHealJournalThemes,
} from "@/lib/heal-deeper";
import { HEAL_CARRYING_TYPES, healTypeLabel } from "@/lib/heal-copy";
import {
  HEAL_SETUP_GOLD,
  healTypeFromSetupKind,
  piecesForSetupKind,
  HEAL_SETUP_KIND_CHIPS,
  setupKindFromChip,
  setupKindFromHealType,
  setupKindLabel,
  type HealSetupKind,
  type HealSetupPieceKey,
} from "@/lib/heal-setup-kinds";
import {
  addHealFillItIdea,
  // Was: addHealFindingEntry / findingEntriesForItem (consciously-heal-what-helps).
  // addHealFindingEntry,
  addHealHelpThing,
  createHealItem,
  // findingEntriesForItem,
  formatHealDate,
  helpThingsForItem,
  loadHealStore,
  newHealId,
  patchHealItem,
  qualityLabel,
  saveHealStore,
  parseRoughlyWhenToIso,
  setHealItemQualities,
  setHealThoughtBehind,
  type HealItem,
  type HealPieceHistoryEntry,
  type HealQuality,
  type HealStoreV1,
  type HealThoughtBehind,
  type HealThoughtFieldKey,
  type HealType,
  type HealWordingPair,
} from "@/lib/heal-store";
import { healItemHref } from "@/lib/entity-href";
import { useRouter } from "@/lib/spa-nav";
import { useComposerDockBottom } from "@/hooks/use-composer-dock-bottom";
import { useAssistantTypewriter } from "@/hooks/use-assistant-typewriter";

type Msg = { role: "user" | "assistant"; text: string };

const STATIC_CHIPS = [
  "A break-up",
  "A loss",
  "A pattern",
  "Self-doubt",
  "A regret",
  "Money worry",
] as const;

/** Closing after Looks right on a clearly calmer (Carrying it) setup. */
const CALMER_PAGE_CLOSING =
  "Done. I've set this up as a calmer page: support close by, something for hard moments, and a place to talk when you want to. Nothing on it asks you to replace what you've lost.\n\nIf you'd ever rather have the full Heal page, you can switch from the page itself.";

/** Final step when the AI cannot tell which page fits (consciously-heal-your-page). */
const YOUR_PAGE_ASK =
  "**One last thing: how should this page work for you?** You can switch any time.";

type CardDraft = {
  name: string;
  thought: string;
  whatHappened: string;
  whenItHits: string;
  stopsYouFrom: string;
  whereYouFeelIt: string;
  whoYouWereThen: string;
  whatYouDidntKnow: string;
  whatYouMiss: string;
  whatYouDont: string;
  whatYouWantToKeep: string;
  whereBeliefFrom: string;
  whatItMeant: string;
  /** Named feeling qualities (regret / loss). */
  qualities: string[];
  /** First fill-it idea (regret / loss). */
  fillItIdea: string;
  /** Places already in life → Worked findings (test-fixes). */
  workedFindings: Array<{ text: string; feelings: string[] }>;
  /** Roughly when it happened. */
  roughlyWhen: string;
  /** Pattern custom slider ends. */
  sliderLeft: string;
  sliderRight: string;
  sliderMids: [string, string, string] | null;
  sensitive?: boolean;
  carryingKind?: string;
  /** Hero colour (consciously-heal-item-colours-v2). */
  colorId: LifeAreaColorId;
};

const EMPTY_COVERAGE: HealFindThoughtCoverage = {
  whatHappened: false,
  howYouFeel: false,
  whenItHits: false,
  whatItStops: false,
};

function emptyCard(seed = ""): CardDraft {
  return {
    name: seed.slice(0, 80),
    thought: "",
    whatHappened: "",
    whenItHits: "",
    stopsYouFrom: "",
    whereYouFeelIt: "",
    whoYouWereThen: "",
    whatYouDidntKnow: "",
    whatYouMiss: "",
    whatYouDont: "",
    whatYouWantToKeep: "",
    whereBeliefFrom: "",
    whatItMeant: "",
    qualities: [],
    fillItIdea: "",
    workedFindings: [],
    roughlyWhen: "",
    sliderLeft: "",
    sliderRight: "",
    sliderMids: null,
    sensitive: false,
    carryingKind: "",
    colorId: nextHealItemColorId(loadHealStore().items),
  };
}

function fromApiCard(card: HealFindThoughtCard, fallbackName: string): CardDraft {
  return {
    name: card.name.trim() || fallbackName.slice(0, 80) || "Something I'm carrying",
    thought: card.thought.trim(),
    whatHappened: "",
    whenItHits: card.whenItHits.trim(),
    stopsYouFrom: card.stopsYouFrom.trim(),
    whereYouFeelIt: card.whereYouFeelIt.trim(),
    whoYouWereThen: card.whoYouWereThen.trim(),
    whatYouDidntKnow: card.whatYouDidntKnow.trim(),
    whatYouMiss: card.whatYouMiss.trim(),
    whatYouDont: card.whatYouDont.trim(),
    whatYouWantToKeep: card.whatYouWantToKeep.trim(),
    whereBeliefFrom: card.whereBeliefFrom.trim(),
    whatItMeant: (card.whatItMeant ?? "").trim(),
    qualities: Array.isArray(card.qualities)
      ? card.qualities.map((q) => q.trim()).filter(Boolean).slice(0, 4)
      : [],
    fillItIdea: (card.fillItIdea ?? "").trim(),
    workedFindings: Array.isArray(card.workedFindings)
      ? card.workedFindings
          .map((row) => ({
            text: (row.text ?? "").trim(),
            feelings: (row.feelings ?? [])
              .map((f) => f.trim())
              .filter(Boolean),
          }))
          .filter((row) => row.text)
      : [],
    roughlyWhen: (card.roughlyWhen ?? "").trim(),
    sliderLeft: (card.sliderLeft ?? "").trim(),
    sliderRight: (card.sliderRight ?? "").trim(),
    sliderMids:
      Array.isArray(card.sliderMids) && card.sliderMids.length === 3
        ? [
            card.sliderMids[0]!.trim(),
            card.sliderMids[1]!.trim(),
            card.sliderMids[2]!.trim(),
          ]
        : null,
    sensitive: card.sensitive === true,
    carryingKind: (card.carryingKind ?? "").trim(),
    colorId: nextHealItemColorId(loadHealStore().items),
  };
}

function applyWorkedFindingsFromDraft(
  store: HealStoreV1,
  itemId: string,
  draft: CardDraft,
  setupAt: string,
): HealStoreV1 {
  const item = store.items.find((i) => i.id === itemId);
  if (!item) return store;
  const rows =
    draft.workedFindings.length > 0
      ? draft.workedFindings
      : draft.fillItIdea.trim()
        ? [{ text: draft.fillItIdea.trim(), feelings: [] as string[] }]
        : [];
  if (!rows.length) return store;
  let next = store;
  // What helps big things (consciously-heal-what-helps).
  // Was: addHealFindingEntry status worked (Finding the feelings again).
  const existingThings = helpThingsForItem(next, itemId);
  const existingNorm = new Set(
    existingThings.map((e) => e.text.trim().toLowerCase()),
  );
  for (const row of rows) {
    const text = row.text.trim();
    if (!text || existingNorm.has(text.toLowerCase())) continue;
    existingNorm.add(text.toLowerCase());
    const feelingIds = row.feelings
      .map((name) => {
        const n = name.trim().toLowerCase();
        return item.qualities.find(
          (q) => qualityLabel(item, q).trim().toLowerCase() === n,
        )?.id;
      })
      .filter((id): id is string => Boolean(id));
    next = addHealHelpThing(next, itemId, {
      text,
      feelingIds,
      createdAt: setupAt,
    });
    /* Was:
    next = addHealFindingEntry(next, itemId, {
      text,
      status: "worked",
      feelingIds,
      createdAt: setupAt,
    });
    */
  }
  return next;
}

/** Fill empty card fields from coverage extracts so no answered piece is lost. */
function applyCoverageExtracts(
  draft: CardDraft,
  detail: HealFindThoughtCoverageDetail | null,
): CardDraft {
  if (!detail) return draft;
  const next = { ...draft };
  const fill = (key: keyof CardDraft, extract: string | undefined) => {
    const t = (extract ?? "").trim();
    if (!t || t.toLowerCase() === "skipped") return;
    if (!String(next[key] ?? "").trim()) {
      (next as Record<string, unknown>)[key] = t;
    }
  };
  fill("whatHappened", detail.whatHappened?.extract);
  fill("whenItHits", detail.whenItHits?.extract);
  fill("stopsYouFrom", detail.whatItStops?.extract);
  fill("whoYouWereThen", detail.whoYouWereThen?.extract);
  fill("whatYouDidntKnow", detail.whatYouDidntKnow?.extract);
  fill("whatYouMiss", detail.whatYouMiss?.extract);
  fill("whatYouDont", detail.whatYouDont?.extract);
  fill("whatYouWantToKeep", detail.whatYouWantToKeep?.extract);
  fill("whereBeliefFrom", detail.whereBeliefFrom?.extract);
  fill("whatItMeant", detail.whatItMeant?.extract);
  fill("fillItIdea", detail.aWayToFillIt?.extract);
  return next;
}

function fromThoughtBehind(
  item: HealItem,
  tb: HealThoughtBehind,
): CardDraft {
  return {
    name: item.title,
    thought: tb.thought,
    whatHappened: tb.whatHappened ?? "",
    whenItHits: tb.broughtUpBy,
    stopsYouFrom: tb.stopsYouFrom,
    whereYouFeelIt: tb.whereYouFeelIt,
    whoYouWereThen: tb.whoYouWereThen,
    whatYouDidntKnow: tb.whatYouDidntKnow,
    whatYouMiss: tb.whatYouMiss,
    whatYouDont: tb.whatYouDont,
    whatYouWantToKeep: tb.whatYouWantToKeep,
    whereBeliefFrom: tb.whereBeliefFrom,
    whatItMeant: item.whatItMeantText ?? "",
    qualities: item.qualities.map((q) =>
      item.useOwnWords && q.labelOwn ? q.labelOwn : q.label,
    ),
    fillItIdea: item.fillItIdeas?.[0]
      ? item.useOwnWords && item.fillItIdeas[0].textOwn
        ? item.fillItIdeas[0].textOwn
        : item.fillItIdeas[0].text
      : "",
    workedFindings: [],
    roughlyWhen: item.sinceApprox ?? "",
    sliderLeft: item.checkInLeft ?? "",
    sliderRight: item.checkInRight ?? "",
    sliderMids: item.checkInMids ?? null,
    colorId: item.colorId ?? nextHealItemColorId(loadHealStore().items),
  };
}

function mergeCoverage(
  prior: HealFindThoughtCoverage,
  next: HealFindThoughtCoverage | null,
): HealFindThoughtCoverage {
  if (!next) return prior;
  const out: HealFindThoughtCoverage = { ...prior };
  for (const [k, v] of Object.entries(next)) {
    if (v) (out as Record<string, boolean>)[k] = true;
  }
  return out;
}

function coverageForKind(
  kind: HealSetupKind,
  filled = false,
): HealFindThoughtCoverage {
  const out: HealFindThoughtCoverage = { ...EMPTY_COVERAGE };
  for (const p of piecesForSetupKind(kind)) {
    (out as Record<string, boolean>)[p.key] = filled;
  }
  return out;
}

const FIELD_HISTORY_KEY: Partial<Record<keyof CardDraft, string>> = {
  thought: "thought",
  whatHappened: "whatHappened",
  whenItHits: "broughtUpBy",
  stopsYouFrom: "stopsYouFrom",
  whereYouFeelIt: "whereYouFeelIt",
  whoYouWereThen: "whoYouWereThen",
  whatYouDidntKnow: "whatYouDidntKnow",
  whatYouMiss: "whatYouMiss",
  whatYouDont: "whatYouDont",
  whatYouWantToKeep: "whatYouWantToKeep",
  whereBeliefFrom: "whereBeliefFrom",
};

const PIECE_TO_CARD: Partial<Record<HealSetupPieceKey, keyof CardDraft>> = {
  whatHappened: "whatHappened",
  whenItHits: "whenItHits",
  whatItStops: "stopsYouFrom",
  whoYouWereThen: "whoYouWereThen",
  whatYouDidntKnow: "whatYouDidntKnow",
  whatYouMiss: "whatYouMiss",
  whatYouDont: "whatYouDont",
  whatYouWantToKeep: "whatYouWantToKeep",
  whereBeliefFrom: "whereBeliefFrom",
};

export function HealNewThoughtChat({
  seedText = "",
  journalThemeKey = null,
  updateItemId = null,
  initialSensitive = false,
  initialCarryingKind = null,
  initialJournalIds = [],
  onClose: _onClose,
  onCreated,
}: {
  seedText?: string;
  journalThemeKey?: string | null;
  /** When set, reopen setup for this item (Update). */
  updateItemId?: string | null;
  /** Prefill from Chat Set it up (consciously-chat-context-scope). */
  initialSensitive?: boolean;
  initialCarryingKind?: string | null;
  initialJournalIds?: string[];
  onClose: () => void;
  onCreated: () => void;
}) {
  void _onClose;
  /** New items choose chat vs form first (setup-choice-form). Update → chat. */
  const [setupPath, setSetupPath] = useState<"choice" | "chat" | "form">(() =>
    updateItemId ? "chat" : initialSensitive ? "chat" : "choice",
  );
  const [formBusy, setFormBusy] = useState(false);
  const router = useRouter();
  const updateItem = useMemo(() => {
    if (!updateItemId) return null;
    return loadHealStore().items.find((i) => i.id === updateItemId) ?? null;
  }, [updateItemId]);
  /** Existing item being set up or revised (Find / Update). */
  const isUpdate = Boolean(updateItem);
  const isReopen = Boolean(updateItem?.thoughtBehind?.thought);
  const chatPrefillJournalIdsRef = useRef(
    (initialJournalIds ?? []).filter(Boolean),
  );

  const [messages, setMessages] = useState<Msg[]>(() =>
    isReopen && updateItem?.setupMessages?.length
      ? updateItem.setupMessages.map((m) => ({ role: m.role, text: m.text }))
      : [],
  );
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [tidyDraft, setTidyDraft] = useState<CardDraft | null>(() =>
    isReopen && updateItem?.thoughtBehind
      ? fromThoughtBehind(updateItem, updateItem.thoughtBehind)
      : null,
  );
  const [ownDraft, setOwnDraft] = useState<CardDraft | null>(() =>
    isReopen && updateItem?.thoughtBehind
      ? fromThoughtBehind(updateItem, updateItem.thoughtBehind)
      : null,
  );
  const [useOwnWords, setUseOwnWords] = useState(
    () => updateItem?.useOwnWords === true,
  );
  const draft = useOwnWords ? ownDraft : tidyDraft;
  const setDraft = (next: CardDraft | null) => {
    if (useOwnWords) setOwnDraft(next);
    else setTidyDraft(next);
  };
  const [done, setDone] = useState(false);
  /** Carrying-it path: no checklist; support once; Talk now / Just keep a space. */
  const [carryingActive, setCarryingActive] = useState(
    () => updateItem?.sensitive === true || initialSensitive === true,
  );
  const [carryingKind, setCarryingKind] = useState<HealType>(() => {
    const fromChat = (initialCarryingKind ?? "").trim().toLowerCase();
    if (
      fromChat === "assault" ||
      fromChat === "abuse" ||
      fromChat === "loss" ||
      fromChat === "illness"
    ) {
      return fromChat;
    }
    return updateItem?.type === "assault" ||
      updateItem?.type === "abuse" ||
      updateItem?.type === "loss" ||
      updateItem?.type === "illness"
      ? updateItem.type
      : "assault";
  });
  const [showCarryingOffer, setShowCarryingOffer] = useState(false);
  const [supportShown, setSupportShown] = useState(false);
  const [openPageHref, setOpenPageHref] = useState<string | null>(null);
  /** Three-way page decision from the AI. */
  const [pageSensitivity, setPageSensitivity] =
    useState<HealPageSensitivity | null>(null);
  /** Unsure path: waiting for calmer vs full choice. */
  const [awaitingPageChoice, setAwaitingPageChoice] = useState(false);
  const [setupKind, setSetupKind] = useState<HealSetupKind>(() =>
    updateItem
      ? setupKindFromHealType(updateItem.type)
      : "other",
  );
  const [coverage, setCoverage] = useState<HealFindThoughtCoverage>(() =>
    isReopen ? coverageForKind(setupKindFromHealType(updateItem!.type), true) : EMPTY_COVERAGE,
  );
  const [coverageDetail, setCoverageDetail] =
    useState<HealFindThoughtCoverageDetail | null>(null);
  const [pieceHistory, setPieceHistory] = useState<
    Record<string, HealPieceHistoryEntry[]>
  >(() => updateItem?.thoughtBehind?.history ?? {});
  const [callError, setCallError] = useState(false);
  // Was: post-setup AI next-steps screen state (heal-after-setup).
  // const [stepsPhase, setStepsPhase] = useState(false);
  // const [stepTidy, setStepTidy] = useState<string[]>([]);
  // const [stepOwn, setStepOwn] = useState<string[]>([]);
  // const [stepsBusy, setStepsBusy] = useState(false);
  const pendingRetry = useRef<{
    text: string;
    chipTheme: string | null;
    asChip: boolean;
  } | null>(null);
  const seeded = useRef(false);
  const updateOpened = useRef(false);
  const scroller = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLDivElement | null>(null);
  const [composerH, setComposerH] = useState(56);
  const dockBottom = useComposerDockBottom(true);
  const typewriter = useAssistantTypewriter();
  const themeChips = listOpenHealJournalThemes().slice(0, 2);
  const chips = [
    ...STATIC_CHIPS.map((label) => ({ label, themeKey: null as string | null })),
    ...themeChips.map((t) => ({ label: t.name, themeKey: t.key })),
  ];
  const [themeKey, setThemeKey] = useState<string | null>(
    journalThemeKey ?? updateItem?.journalThemeKey ?? null,
  );
  const provisionalTitle =
    draft?.name ||
    messages.find((m) => m.role === "user")?.text.trim().slice(0, 80) ||
    updateItem?.title ||
    "New";
  const pieces = piecesForSetupKind(setupKind);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [messages, busy, done, draft, callError, awaitingPageChoice, openPageHref]);

  useEffect(() => {
    const el = composerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const sync = () => setComposerH(el.getBoundingClientRect().height);
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, [done]);

  useEffect(() => {
    if (seeded.current) return;
    if (setupPath !== "chat") return;
    const seed = seedText.trim();
    if (!seed || isUpdate) return;
    seeded.current = true;
    void send(seed, null, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setupPath]);

  useEffect(() => {
    if (!isReopen || updateOpened.current || !updateItem) return;
    updateOpened.current = true;
    void openUpdate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function typeAssistant(history: Msg[], text: string): Promise<Msg[]> {
    setBusy(false);
    await typewriter.reveal(text, (visible) => {
      setMessages([...history, { role: "assistant", text: visible }]);
    });
    const next = [...history, { role: "assistant" as const, text }];
    setMessages(next);
    return next;
  }

  async function callFindThought(params: {
    history: Msg[];
    title: string;
    trimmed: string;
    asChip: boolean;
    chipTheme: string | null;
    prior: HealFindThoughtCoverage;
    kind: HealSetupKind;
    opening?: boolean;
  }) {
    return healPracticeChat({
      type: healTypeFromSetupKind(params.kind),
      title: params.title,
      practiceId: "find_thought",
      stepIndex: 0,
      stepLabel: "",
      stepCount: 1,
      thought: draft?.thought || updateItem?.thoughtBehind?.thought || "",
      thoughtRows: "",
      journal: healJournalContext({
        id: updateItem?.id ?? "new",
        journalThemeKey: params.chipTheme ?? themeKey,
      } as HealItem),
      messages: params.history,
      userText: params.trimmed,
      chip: params.asChip,
      priorCoverage: params.prior,
      setupKind: params.kind,
      updateMode: isReopen,
      priorCard: draft ?? (updateItem?.thoughtBehind?.thought
        ? fromThoughtBehind(updateItem, updateItem.thoughtBehind)
        : null),
      opening: params.opening,
    });
  }

  async function openUpdate() {
    if (!updateItem) return;
    setBusy(true);
    setCallError(false);
    const prior = coverageForKind(setupKind, true);
    const title = updateItem.title;
    let result = await callFindThought({
      history: messages,
      title,
      trimmed: "",
      asChip: false,
      chipTheme: null,
      prior,
      kind: setupKind,
      opening: true,
    });
    if (!result) {
      result = await callFindThought({
        history: messages,
        title,
        trimmed: "",
        asChip: false,
        chipTheme: null,
        prior,
        kind: setupKind,
        opening: true,
      });
    }
    if (!result) {
      setBusy(false);
      setCallError(true);
      return;
    }
    await typeAssistant(messages, result.reply);
  }

  async function send(
    text: string,
    chipTheme: string | null = null,
    asChip = false,
    opts?: { resumeHistory?: Msg[] },
  ) {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    if (chipTheme) setThemeKey(chipTheme);

    let nextKind = setupKind;
    if (asChip) {
      nextKind = setupKindFromChip(trimmed);
      setSetupKind(nextKind);
      setCoverage(coverageForKind(nextKind, false));
    }

    const history =
      opts?.resumeHistory ??
      [...messages, { role: "user" as const, text: trimmed }];
    if (!opts?.resumeHistory) {
      setMessages(history);
      setInput("");
    }
    setBusy(true);
    setCallError(false);
    pendingRetry.current = { text: trimmed, chipTheme, asChip };

    const title =
      draft?.name ||
      history.find((m) => m.role === "user")?.text.slice(0, 80) ||
      "New";
    const prior = asChip ? coverageForKind(nextKind, false) : coverage;

    let result = await callFindThought({
      history,
      title,
      trimmed,
      asChip,
      chipTheme,
      prior,
      kind: nextKind,
    });
    if (!result) {
      result = await callFindThought({
        history,
        title,
        trimmed,
        asChip,
        chipTheme,
        prior,
        kind: nextKind,
      });
    }

    if (!result) {
      setBusy(false);
      setCallError(true);
      return;
    }

    pendingRetry.current = null;
    const nextPageSens: HealPageSensitivity =
      pageSensitivity === "sensitive"
        ? "sensitive"
        : result.pageSensitivity === "sensitive" ||
            result.pageSensitivity === "not_sensitive" ||
            result.pageSensitivity === "unsure"
          ? result.pageSensitivity
          : result.sensitive === true || result.card?.sensitive === true
            ? "sensitive"
            : "not_sensitive";
    setPageSensitivity(nextPageSens);
    // Only enter the mid-chat Carrying path when clearly sensitive.
    const turnSensitive = nextPageSens === "sensitive" || carryingActive;
    if (turnSensitive) {
      setCarryingActive(true);
      const kindRaw = (
        result.carryingKind ||
        result.card?.carryingKind ||
        ""
      ).toLowerCase();
      if (
        kindRaw === "assault" ||
        kindRaw === "abuse" ||
        kindRaw === "loss" ||
        kindRaw === "illness"
      ) {
        setCarryingKind(kindRaw);
      }
      if (!supportShown) setSupportShown(true);
      if (!result.done && !showCarryingOffer) setShowCarryingOffer(true);
    }
    if (
      result.inferredKind &&
      (result.inferredKind === "regret" ||
        result.inferredKind === "breakup" ||
        result.inferredKind === "loss" ||
        result.inferredKind === "self_doubt" ||
        result.inferredKind === "worry")
    ) {
      nextKind = result.inferredKind;
      setSetupKind(nextKind);
    }
    // Was: inferredKind === "other" → setup other. Kindless stays empty (heal-kinds-chip).
    const nextCoverage = turnSensitive
      ? {
          whatHappened: true,
          howYouFeel: true,
          whenItHits: true,
          whatItStops: true,
        }
      : mergeCoverage(prior, result.coverage);
    setCoverage(nextCoverage);
    if (result.coverageDetail) {
      setCoverageDetail((prev) => {
        const next: HealFindThoughtCoverageDetail = { ...(prev ?? {}) };
        for (const [k, v] of Object.entries(result.coverageDetail!)) {
          if (!v) continue;
          const key = k as keyof HealFindThoughtCoverageDetail;
          const priorRow = next[key];
          next[key] = {
            covered: Boolean(v.covered || priorRow?.covered),
            extract:
              v.extract?.trim() ||
              (v.covered ? priorRow?.extract ?? "" : priorRow?.extract ?? ""),
          };
        }
        return next;
      });
    }

    await typeAssistant(history, result.reply);

    if (result.done && result.card) {
      const detailMerged = (() => {
        const next: HealFindThoughtCoverageDetail = {
          ...(coverageDetail ?? {}),
        };
        if (result.coverageDetail) {
          for (const [k, v] of Object.entries(result.coverageDetail)) {
            if (!v) continue;
            const key = k as keyof HealFindThoughtCoverageDetail;
            const priorRow = next[key];
            next[key] = {
              covered: Boolean(v.covered || priorRow?.covered),
              extract:
                v.extract?.trim() ||
                (v.covered ? priorRow?.extract ?? "" : priorRow?.extract ?? ""),
            };
          }
        }
        return next;
      })();
      const nextTidy = applyCoverageExtracts(
        fromApiCard(result.card, title),
        detailMerged,
      );
      const nextOwn = applyCoverageExtracts(
        fromApiCard(result.cardOwn ?? result.card, title),
        detailMerged,
      );
      const keepColor =
        tidyDraft?.colorId ??
        ownDraft?.colorId ??
        updateItem?.colorId ??
        null;
      if (keepColor) {
        nextTidy.colorId = keepColor;
        nextOwn.colorId = keepColor;
      }
      if (updateItem?.thoughtBehind) {
        const old = updateItem.thoughtBehind;
        const map: Array<[keyof CardDraft, keyof HealThoughtBehind]> = [
          ["thought", "thought"],
          ["whatHappened", "whatHappened"],
          ["whenItHits", "broughtUpBy"],
          ["stopsYouFrom", "stopsYouFrom"],
          ["whereYouFeelIt", "whereYouFeelIt"],
          ["whoYouWereThen", "whoYouWereThen"],
          ["whatYouDidntKnow", "whatYouDidntKnow"],
          ["whatYouMiss", "whatYouMiss"],
          ["whatYouDont", "whatYouDont"],
          ["whatYouWantToKeep", "whatYouWantToKeep"],
          ["whereBeliefFrom", "whereBeliefFrom"],
        ];
        const hist: Record<string, HealPieceHistoryEntry[]> = {
          ...old.history,
        };
        for (const [cardKey, tbKey] of map) {
          const before = String(old[tbKey] ?? "").trim();
          const after = String(nextTidy[cardKey] ?? "").trim();
          if (before && before !== after) {
            hist[tbKey] = [
              ...(hist[tbKey] ?? []),
              { text: before, at: old.updatedAt },
            ];
          }
        }
        setPieceHistory(hist);
      }
      if (turnSensitive || nextTidy.sensitive) {
        nextTidy.sensitive = true;
        nextOwn.sensitive = true;
        if (!nextTidy.carryingKind) nextTidy.carryingKind = carryingKind;
        if (!nextOwn.carryingKind) nextOwn.carryingKind = carryingKind;
        setShowCarryingOffer(false);
      }
      setTidyDraft(nextTidy);
      setOwnDraft(nextOwn);
      setUseOwnWords(false);
      setDone(true);
      setCoverage(
        turnSensitive || nextTidy.sensitive
          ? {
              whatHappened: true,
              howYouFeel: true,
              whenItHits: true,
              whatItStops: true,
            }
          : coverageForKind(nextKind, true),
      );
      if (nextPageSens === "unsure") {
        setAwaitingPageChoice(true);
        setMessages((prev) => [
          ...prev,
          { role: "assistant", text: YOUR_PAGE_ASK },
        ]);
      }
    }
  }

  function retryLast() {
    const pending = pendingRetry.current;
    if (!pending || busy) return;
    const history =
      messages[messages.length - 1]?.role === "user"
        ? messages
        : [...messages, { role: "user" as const, text: pending.text }];
    void send(pending.text, pending.chipTheme, pending.asChip, {
      resumeHistory: history,
    });
  }

  // Was: post-setup AI next-steps screen (consciously-heal-after-setup).
  // async function beginStepsPhase() { … healSuggestNextSteps … }

  function buildWording(
    tidy: CardDraft,
    own: CardDraft,
  ): Partial<Record<HealThoughtFieldKey, HealWordingPair>> {
    type StringCardKey = {
      [K in keyof CardDraft]: CardDraft[K] extends string ? K : never;
    }[keyof CardDraft];
    const pairs: Array<[HealThoughtFieldKey, StringCardKey]> = [
      ["thought", "thought"],
      ["whatHappened", "whatHappened"],
      ["broughtUpBy", "whenItHits"],
      ["whereYouFeelIt", "whereYouFeelIt"],
      ["stopsYouFrom", "stopsYouFrom"],
      ["whoYouWereThen", "whoYouWereThen"],
      ["whatYouDidntKnow", "whatYouDidntKnow"],
      ["whatYouMiss", "whatYouMiss"],
      ["whatYouDont", "whatYouDont"],
      ["whatYouWantToKeep", "whatYouWantToKeep"],
      ["whereBeliefFrom", "whereBeliefFrom"],
    ];
    const out: Partial<Record<HealThoughtFieldKey, HealWordingPair>> = {};
    for (const [tbKey, cardKey] of pairs) {
      const t = tidy[cardKey].trim();
      const o = own[cardKey].trim();
      if (t || o) out[tbKey] = { tidy: t || o, own: o || t };
    }
    return out;
  }

  function fieldValue(
    tidy: CardDraft,
    own: CardDraft,
    preferred: CardDraft,
    key: keyof CardDraft,
  ): string {
    const p = String(preferred[key] ?? "").trim();
    if (p) return p;
    const t = String(tidy[key] ?? "").trim();
    if (t) return t;
    return String(own[key] ?? "").trim();
  }

  function persistThought(
    next: ReturnType<typeof loadHealStore>,
    itemId: string,
    preferred: CardDraft,
  ) {
    const tidy = applyCoverageExtracts(tidyDraft ?? preferred, coverageDetail);
    const own = applyCoverageExtracts(ownDraft ?? preferred, coverageDetail);
    return setHealThoughtBehind(next, itemId, {
      thought: fieldValue(tidy, own, preferred, "thought"),
      whatHappened: fieldValue(tidy, own, preferred, "whatHappened"),
      broughtUpBy: fieldValue(tidy, own, preferred, "whenItHits"),
      whereYouFeelIt: fieldValue(tidy, own, preferred, "whereYouFeelIt"),
      stopsYouFrom: fieldValue(tidy, own, preferred, "stopsYouFrom"),
      whoYouWereThen: fieldValue(tidy, own, preferred, "whoYouWereThen"),
      whatYouDidntKnow: fieldValue(tidy, own, preferred, "whatYouDidntKnow"),
      whatYouMiss: fieldValue(tidy, own, preferred, "whatYouMiss"),
      whatYouDont: fieldValue(tidy, own, preferred, "whatYouDont"),
      whatYouWantToKeep: fieldValue(tidy, own, preferred, "whatYouWantToKeep"),
      whereBeliefFrom: fieldValue(tidy, own, preferred, "whereBeliefFrom"),
      wording: buildWording(tidy, own),
    });
  }

  function finishWithOpenPage(href: string, closing?: string | null) {
    setOpenPageHref(href);
    setAwaitingPageChoice(false);
    setDone(false);
    setTidyDraft(null);
    setOwnDraft(null);
    if (closing) {
      setMessages((prev) => [...prev, { role: "assistant", text: closing }]);
    }
  }

  function saveItem(opts?: {
    /** Force page type (unsure choice cards). */
    sensitiveOverride?: boolean;
    /** Keep setup answers on a calmer page (unsure → calmer). */
    keepThoughtWhenSensitive?: boolean;
    /** Stay in chat with Open the page (instead of navigating). */
    stayForOpenPage?: boolean;
    /** Closing assistant line before Open the page. */
    openPageClosing?: string | null;
    /** Unlock Switch back after unsure → full. */
    markSwitchedFromSensitive?: boolean;
  }) {
    const preferred =
      (useOwnWords ? ownDraft : tidyDraft) ??
      draft ??
      emptyCard(provisionalTitle);
    const title =
      preferred.name.trim().slice(0, 80) ||
      preferred.thought.trim().slice(0, 80) ||
      provisionalTitle ||
      "Something I'm carrying";
    const now = new Date().toISOString();
    const setupMsgs = messages
      .filter((m) => m.text.trim())
      .map((m) => ({ role: m.role, text: m.text }))
      .slice(-40);
    // Was: save AI-suggested next steps from the post-setup screen.
    // const stepRows = …

    const tidyFill = (tidyDraft ?? preferred).fillItIdea.trim();
    const ownFill = (ownDraft ?? preferred).fillItIdea.trim();
    const tidyQs = (tidyDraft ?? preferred).qualities
      .map((q) => q.trim())
      .filter(Boolean)
      .slice(0, 4);
    const ownQs = (ownDraft ?? preferred).qualities
      .map((q) => q.trim())
      .filter(Boolean)
      .slice(0, 4);
    const qualityRows: HealQuality[] = tidyQs.map((label, i) => ({
      id: newHealId("qual"),
      label,
      labelOwn: ownQs[i] && ownQs[i] !== label ? ownQs[i]! : ownQs[i] || null,
    }));
    const meantTidy = (tidyDraft ?? preferred).whatItMeant.trim();
    const meantOwn = (ownDraft ?? preferred).whatItMeant.trim();

    if (updateItem) {
      let next = loadHealStore();
      next = persistThought(next, updateItem.id, preferred);
      const roughly =
        preferred.roughlyWhen.trim() ||
        (tidyDraft ?? preferred).roughlyWhen.trim() ||
        (ownDraft ?? preferred).roughlyWhen.trim();
      const sinceIso = parseRoughlyWhenToIso(roughly);
      const sliderL =
        (tidyDraft ?? preferred).sliderLeft.trim() ||
        preferred.sliderLeft.trim();
      const sliderR =
        (tidyDraft ?? preferred).sliderRight.trim() ||
        preferred.sliderRight.trim();
      const sliderMids =
        (tidyDraft ?? preferred).sliderMids ?? preferred.sliderMids;
      next = patchHealItem(next, updateItem.id, {
        title,
        type: healTypeFromSetupKind(setupKind),
        setupMessages: setupMsgs,
        setupReopenedAt: isReopen ? now : updateItem.setupReopenedAt,
        setupAt: updateItem.setupAt ?? now,
        journalThemeKey: themeKey ?? updateItem.journalThemeKey,
        aiEnabled: true,
        useOwnWords,
        since: sinceIso ?? updateItem.since,
        sinceApprox: roughly || updateItem.sinceApprox,
        colorId: preferred.colorId,
        ...(sliderL || sliderR
          ? {
              checkInLeft: sliderL || null,
              checkInRight: sliderR || null,
              checkInMids: sliderMids,
            }
          : {}),
      });
      if (qualityRows.length) {
        next = setHealItemQualities(
          next,
          updateItem.id,
          qualityRows,
          meantTidy || null,
          meantOwn || null,
        );
      }
      if (tidyFill || ownFill) {
        const existing = next.items.find((i) => i.id === updateItem.id)?.fillItIdeas ?? [];
        if (!existing.length) {
          next = addHealFillItIdea(
            next,
            updateItem.id,
            tidyFill || ownFill,
            ownFill || tidyFill,
            [],
            "already",
          );
        }
      }
      next = applyWorkedFindingsFromDraft(
        next,
        updateItem.id,
        preferred,
        updateItem.setupAt ?? now,
      );
      saveHealStore(next);
      onCreated();
      pushAppToast("Saved to Heal");
      router.push(healItemHref({ ...updateItem, title }));
      return;
    }

    const roughly =
      preferred.roughlyWhen.trim() ||
      (tidyDraft ?? preferred).roughlyWhen.trim() ||
      (ownDraft ?? preferred).roughlyWhen.trim();
    const sinceIso = parseRoughlyWhenToIso(roughly);
    const carrying =
      opts?.sensitiveOverride !== undefined
        ? opts.sensitiveOverride
        : preferred.sensitive === true ||
          tidyDraft?.sensitive === true ||
          ownDraft?.sensitive === true;
    const keepThought = !carrying || opts?.keepThoughtWhenSensitive === true;
    const carryingKindRaw = (
      preferred.carryingKind ||
      tidyDraft?.carryingKind ||
      ownDraft?.carryingKind ||
      (carrying ? carryingKind : "") ||
      ""
    ).toLowerCase();
    const carryingType =
      carryingKindRaw === "assault" ||
      carryingKindRaw === "abuse" ||
      carryingKindRaw === "loss" ||
      carryingKindRaw === "illness"
        ? carryingKindRaw
        : carrying
          ? carryingKind
          : null;
    let next = createHealItem(loadHealStore(), {
      type: carryingType ?? healTypeFromSetupKind(setupKind),
      title,
      since: sinceIso,
      aboutText: messages
        .filter((m) => m.role === "user")
        .map((m) => m.text)
        .join("\n\n")
        .slice(0, 2000),
      photoDataUrl: null,
      journalThemeKey: carrying && !keepThought ? null : themeKey,
      sensitive: carrying,
      colorId: preferred.colorId,
    });
    const item = next.items[0];
    if (!item) return;
    if (keepThought) {
      next = persistThought(next, item.id, preferred);
    }
    const newSliderL =
      (tidyDraft ?? preferred).sliderLeft.trim() ||
      preferred.sliderLeft.trim();
    const newSliderR =
      (tidyDraft ?? preferred).sliderRight.trim() ||
      preferred.sliderRight.trim();
    const newSliderMids =
      (tidyDraft ?? preferred).sliderMids ?? preferred.sliderMids;
    next = patchHealItem(next, item.id, {
      setupMessages: setupMsgs,
      setupAt: now,
      aiEnabled: true,
      useOwnWords,
      since: sinceIso,
      sinceApprox: roughly || null,
      sensitive: carrying,
      colorId: preferred.colorId,
      journalEntryIds: chatPrefillJournalIdsRef.current.length
        ? chatPrefillJournalIdsRef.current
        : item.journalEntryIds,
      switchedFromSensitive:
        opts?.markSwitchedFromSensitive === true
          ? true
          : item.switchedFromSensitive,
      supportSexual:
        carrying &&
        (carryingType === "assault" ||
          /rape|sexual|assault/i.test(title) ||
          /rape|sexual|assault/i.test(
            messages.map((m) => m.text).join(" "),
          ))
          ? true
          : undefined,
      ...(newSliderL || newSliderR
        ? {
            checkInLeft: newSliderL || null,
            checkInRight: newSliderR || null,
            checkInMids: newSliderMids,
          }
        : {}),
    });
    if (keepThought && qualityRows.length) {
      next = setHealItemQualities(
        next,
        item.id,
        qualityRows,
        meantTidy || null,
        meantOwn || null,
      );
    }
    if (keepThought && (tidyFill || ownFill)) {
      next = addHealFillItIdea(
        next,
        item.id,
        tidyFill || ownFill,
        ownFill || tidyFill,
        [],
        "already",
      );
    }
    if (keepThought) {
      next = applyWorkedFindingsFromDraft(next, item.id, preferred, now);
    }
    saveHealStore(next);
    onCreated();
    pushAppToast("Saved to Heal");
    const href = healItemHref(item);
    if (opts?.stayForOpenPage) {
      finishWithOpenPage(href, opts.openPageClosing ?? null);
      return;
    }
    if (carrying) {
      finishWithOpenPage(href, CALMER_PAGE_CLOSING);
      return;
    }
    router.push(href);
  }

  function pickYourPage(choice: "calmer" | "full") {
    if (!awaitingPageChoice || busy) return;
    const nextSensitive = choice === "calmer";
    setTidyDraft((d) => (d ? { ...d, sensitive: nextSensitive } : d));
    setOwnDraft((d) => (d ? { ...d, sensitive: nextSensitive } : d));
    setPageSensitivity(nextSensitive ? "sensitive" : "not_sensitive");
    saveItem({
      sensitiveOverride: nextSensitive,
      keepThoughtWhenSensitive: true,
      stayForOpenPage: true,
      openPageClosing: null,
      markSwitchedFromSensitive: choice === "full",
    });
  }

  const empty = messages.length === 0 && !busy && !isUpdate;
  const showYourPageStep =
    awaitingPageChoice && !openPageHref && !busy;
  const showCard = done && draft && !showYourPageStep && !openPageHref;
  const showYourPageOnStrip =
    pageSensitivity === "unsure" || awaitingPageChoice;
  const skippedKeys = new Set(
    pieces
      .filter((p) => {
        const detail = coverageDetail?.[p.key as keyof typeof coverageDetail];
        return (
          Boolean(coverage[p.key]) &&
          detail &&
          typeof detail === "object" &&
          "extract" in detail &&
          String(detail.extract).toLowerCase() === "skipped"
        );
      })
      .map((p) => p.key),
  );
  const filledCount = pieces.filter((p) => coverage[p.key]).length;
  const stripFilled = filledCount;
  const stripTotal = pieces.length + (showYourPageOnStrip ? 1 : 0);
  const setupMeta =
    isReopen && updateItem
      ? `Set up ${formatHealDate(updateItem.setupAt ?? updateItem.createdAt) || "earlier"} · reopened with Update`
      : null;

  // Was: post-setup "Small things to do in real life" AI steps screen.
  // if (stepsPhase && draft) { … }

  async function submitSetupForm(answers: HealSetupFormAnswers) {
    if (formBusy) return;
    setFormBusy(true);
    setCallError(false);
    try {
      const result = await healSetupForm(answers);
      if (!result?.card) {
        setCallError(true);
        return;
      }
      const tidy = fromApiCard(result.card, answers.thought.slice(0, 80));
      const own = fromApiCard(
        result.cardOwn ?? result.card,
        answers.thought.slice(0, 80),
      );
      tidy.whatHappened = answers.whatHappened;
      own.whatHappened = answers.whatHappened;
      if (!tidy.qualities.length) tidy.qualities = [...answers.feelings];
      if (!own.qualities.length) own.qualities = [...answers.feelings];
      if (!tidy.workedFindings.length && answers.places.length) {
        tidy.workedFindings = answers.places.map((text) => ({
          text,
          feelings: [],
        }));
      }
      setTidyDraft(tidy);
      setOwnDraft(own);
      setUseOwnWords(false);
      let nextKind: HealSetupKind = "other";
      if (
        result.inferredKind === "regret" ||
        result.inferredKind === "breakup" ||
        result.inferredKind === "loss" ||
        result.inferredKind === "pattern" ||
        result.inferredKind === "self_doubt" ||
        result.inferredKind === "worry"
      ) {
        nextKind = result.inferredKind;
      }
      setSetupKind(nextKind);
      setPageSensitivity(result.pageSensitivity);
      setCarryingActive(result.sensitive === true);
      if (
        result.carryingKind === "assault" ||
        result.carryingKind === "abuse" ||
        result.carryingKind === "loss" ||
        result.carryingKind === "illness"
      ) {
        setCarryingKind(result.carryingKind);
      }
      if (result.pageSensitivity === "unsure") {
        setAwaitingPageChoice(true);
        setDone(true);
        setSetupPath("chat");
        return;
      }
      setDone(true);
      setSetupPath("chat");
    } catch {
      setCallError(true);
    } finally {
      setFormBusy(false);
    }
  }

  if (setupPath === "choice") {
    return (
      <HealSetupChoice
        onTalk={() => setSetupPath("chat")}
        onForm={() => setSetupPath("form")}
      />
    );
  }

  if (setupPath === "form" && !done) {
    return (
      <div>
        <HealSetupForm busy={formBusy} onCreate={submitSetupForm} />
        {callError ? (
          <p className="mx-auto mt-2 max-w-3xl px-4 text-center text-[13px] text-danger sm:px-6">
            Couldn&apos;t work that out. Try again.
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div
      className="mx-auto flex w-full max-w-3xl flex-col px-4 sm:px-6"
      style={{
        minHeight: "calc(100dvh - var(--app-header-h, 3.5rem))",
        paddingBottom: composerH + dockBottom + 12,
      }}
    >
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <ChatThread
          messages={messages}
          showTyping={busy}
          textSize="text-[15px]"
          scrollRef={scroller}
          composerContainerRef={composerRef}
          composerPlacement="fixed"
          composerVariant="pill"
          dockBottom={dockBottom}
          fixedComposerPad={false}
          hideComposer={Boolean(showCard || showYourPageStep || openPageHref)}
          showEmpty={
            empty && !showCard && !showYourPageStep && !openPageHref
          }
          input={input}
          onInputChange={setInput}
          onSend={(text) => void send(text)}
          composerBusy={busy}
          composerPlaceholder="Type or talk…"
          composerStatus={
            callError ? "Couldn't reply. Try again." : null
          }
          composerStatusTone={callError ? "danger" : "muted"}
          scrollClassName="mt-2"
          header={
            !empty && !carryingActive && !showCard ? (
              <NameItProgressStrip
                filled={stripFilled}
                total={stripTotal}
                pieces={pieces}
                coverage={coverage}
                skippedKeys={skippedKeys}
                setupMeta={setupMeta}
                isUpdate={isReopen}
                yourPageStep={
                  showYourPageOnStrip
                    ? awaitingPageChoice
                      ? "current"
                      : "pending"
                    : null
                }
              />
            ) : null
          }
          empty={
            <div className="flex flex-1 flex-col items-center justify-center px-2 py-6 text-center">
              <h1 className="text-balance font-display text-[28px] leading-tight tracking-[-0.02em] text-foreground sm:text-[32px]">
                Say it in your own words
              </h1>
              <p className="mt-3 max-w-md text-pretty text-[15px] leading-relaxed text-muted">
                What happened, how it&apos;s been, how you feel about it.
                Ramble, it&apos;s fine. Talking is easiest: tap the mic.
              </p>
              <div className="mt-5 flex max-w-lg flex-wrap justify-center gap-2">
                {chips.map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    disabled={busy}
                    onClick={() => void send(chip.label, chip.themeKey, true)}
                    className="cursor-pointer rounded-full border border-border bg-card px-3.5 py-2 text-[13px] font-medium text-foreground transition-colors hover:bg-surface-2 disabled:opacity-50"
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            </div>
          }
          threadFooter={
            <>
              {supportShown &&
              carryingActive &&
              !done &&
              !openPageHref &&
              (showCarryingOffer ||
                messages.filter((m) => m.role === "assistant").length <= 1) ? (
                <HealSupportPreviewCard
                  type={carryingKind}
                  sexual={
                    carryingKind === "assault" ||
                    /rape|sexual|assault/i.test(
                      messages.map((m) => m.text).join(" "),
                    )
                  }
                />
              ) : null}
              {showCarryingOffer && carryingActive && !done && !busy ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="cursor-pointer rounded-full border border-border bg-card px-3.5 py-2 text-[13px] font-semibold text-foreground"
                    onClick={() => {
                      setShowCarryingOffer(false);
                      void send("Talk now");
                    }}
                  >
                    Talk now
                  </button>
                  <button
                    type="button"
                    className="cursor-pointer rounded-full border border-border bg-card px-3.5 py-2 text-[13px] font-semibold text-foreground"
                    onClick={() => {
                      setShowCarryingOffer(false);
                      void send("Just keep a space for now");
                    }}
                  >
                    Just keep a space
                  </button>
                </div>
              ) : null}
              {showYourPageStep ? (
                <div className="mt-3 flex flex-col gap-2">
                  <button
                    type="button"
                    className="w-full cursor-pointer rounded-2xl border border-border bg-card px-4 py-3.5 text-left shadow-[0_2px_10px_rgb(15_27_45_/_0.04)] transition-colors hover:bg-surface-2"
                    onClick={() => pickYourPage("calmer")}
                  >
                    <span className="block text-[15px] font-semibold text-foreground">
                      A calmer page
                    </span>
                    <span className="mt-1 block text-[13px] leading-snug text-muted">
                      For getting through it. Support close by, gentle
                      exercises, and nothing asking you to find a replacement.
                    </span>
                  </button>
                  <button
                    type="button"
                    className="w-full cursor-pointer rounded-2xl border border-border bg-card px-4 py-3.5 text-left shadow-[0_2px_10px_rgb(15_27_45_/_0.04)] transition-colors hover:bg-surface-2"
                    onClick={() => pickYourPage("full")}
                  >
                    <span className="block text-[15px] font-semibold text-foreground">
                      The full Heal page
                    </span>
                    <span className="mt-1 block text-[13px] leading-snug text-muted">
                      For moving forward. The feelings to find again, where
                      you&apos;re finding them, or how you&apos;d like to meet
                      a pattern, and next steps.
                    </span>
                  </button>
                </div>
              ) : null}
              {openPageHref ? (
                <div className="mt-3 mb-1">
                  <button
                    type="button"
                    className={`${HEAL_PRIMARY} w-full sm:w-auto`}
                    onClick={() => router.push(openPageHref)}
                  >
                    Open the page
                  </button>
                </div>
              ) : null}
              {callError ? (
                <div className="mt-3 mb-1 flex items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3">
                  <p className="text-[14px] text-muted">
                    Couldn&apos;t reply. Try again.
                  </p>
                  <button
                    type="button"
                    className={HEAL_PRIMARY}
                    disabled={busy}
                    onClick={retryLast}
                  >
                    Retry
                  </button>
                </div>
              ) : null}
              {showCard && draft ? (
                <ConfirmCard
                  draft={draft}
                  setupKind={setupKind}
                  pieceHistory={pieceHistory}
                  useOwnWords={useOwnWords}
                  onUseOwnWords={setUseOwnWords}
                  onChange={setDraft}
                  onKindChange={(k) => {
                    setSetupKind(k);
                    setCoverage((c) => mergeCoverage(c, coverageForKind(k, false)));
                  }}
                  carrying={draft.sensitive === true || carryingActive}
                  carryingKind={
                    (draft.carryingKind as HealType) || carryingKind
                  }
                  onCarryingKindChange={(k) => {
                    setCarryingKind(k);
                    setDraft({
                      ...draft,
                      carryingKind: k,
                      sensitive: true,
                    });
                  }}
                  onLooksRight={() => {
                    saveItem();
                  }}
                />
              ) : null}
            </>
          }
        />
      </div>
    </div>
  );
}

function NameItProgressStrip({
  filled,
  total,
  pieces,
  coverage,
  skippedKeys,
  setupMeta,
  isUpdate,
  yourPageStep = null,
}: {
  filled: number;
  total: number;
  pieces: ReturnType<typeof piecesForSetupKind>;
  coverage: HealFindThoughtCoverage;
  skippedKeys?: Set<string>;
  callStatus?: string | null;
  setupMeta: string | null;
  isUpdate: boolean;
  /** Unsure path: last stepper label (consciously-heal-your-page). */
  yourPageStep?: "pending" | "current" | "done" | null;
}) {
  const yourPageOn =
    yourPageStep === "done" || yourPageStep === "current";
  return (
    <div className="border-b border-border/70 px-0.5 pb-3 pt-3">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[13px] font-semibold text-foreground">
          {isUpdate ? "Update" : "New Heal item"} · {filled} of {total}
        </p>
        <p className="shrink-0 text-[12px] text-muted">then you check it</p>
      </div>
      {setupMeta ? (
        <p className="mt-1 text-[12px] text-muted">{setupMeta}</p>
      ) : null}
      <div className="mt-2 flex gap-1" aria-hidden>
        {pieces.map((p) => {
          const on = Boolean(coverage[p.key]);
          const skipped = skippedKeys?.has(p.key) === true;
          return (
            <span
              key={p.key}
              className="h-1.5 flex-1 rounded-full"
              style={{
                backgroundColor: on
                  ? skipped
                    ? "rgb(15 27 45 / 0.22)"
                    : HEAL_SETUP_GOLD
                  : undefined,
              }}
              data-empty={!on ? "1" : undefined}
            />
          );
        })}
        {yourPageStep ? (
          <span
            className="h-1.5 flex-1 rounded-full"
            style={{
              backgroundColor:
                yourPageStep === "done"
                  ? HEAL_SETUP_GOLD
                  : yourPageStep === "current"
                    ? "rgb(15 27 45 / 0.22)"
                    : undefined,
            }}
            data-empty={yourPageStep === "pending" ? "1" : undefined}
          />
        ) : null}
      </div>
      <style>{`[data-empty="1"]{background-color:var(--border)}`}</style>
      <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
        {pieces.map((p) => {
          const on = Boolean(coverage[p.key]);
          const skipped = skippedKeys?.has(p.key) === true;
          return (
            <li
              key={p.key}
              className={`flex items-center gap-1 text-[11px] ${
                on && !skipped ? "text-foreground" : "text-muted"
              }`}
            >
              <span
                className="grid size-3.5 place-items-center rounded-full text-[9px] font-semibold"
                style={{
                  backgroundColor:
                    on && !skipped
                      ? HEAL_SETUP_GOLD
                      : "var(--border)",
                  color: on && !skipped ? "#fff" : "var(--muted)",
                }}
                aria-hidden
              >
                {on ? (skipped ? "–" : "✓") : ""}
              </span>
              {p.label}
            </li>
          );
        })}
        {yourPageStep ? (
          <li
            className={`flex items-center gap-1 text-[11px] ${
              yourPageOn ? "text-foreground" : "text-muted"
            }`}
          >
            <span
              className="grid size-3.5 place-items-center rounded-full text-[9px] font-semibold"
              style={{
                backgroundColor:
                  yourPageStep === "done"
                    ? HEAL_SETUP_GOLD
                    : "var(--border)",
                color: yourPageStep === "done" ? "#fff" : "var(--muted)",
              }}
              aria-hidden
            >
              {yourPageStep === "done" ? "✓" : ""}
            </span>
            Your page
          </li>
        ) : null}
      </ul>
    </div>
  );
}

function QualityChipsEditor({
  title = "What it meant",
  qualities,
  onChange,
}: {
  title?: string;
  qualities: string[];
  onChange: (next: string[]) => void;
}) {
  const [editing, setEditing] = useState<number | null>(null);
  const [draftAdd, setDraftAdd] = useState(false);
  const [addText, setAddText] = useState("");

  return (
    <div className="border-b border-border/60 pb-3.5 last:border-b-0 last:pb-0">
      <span className="text-[12px] font-medium text-muted">{title}</span>
      <div className="mt-2 flex flex-wrap gap-2">
        {qualities.map((q, i) =>
          editing === i ? (
            <input
              key={`edit-${i}`}
              autoFocus
              value={q}
              onChange={(e) => {
                const next = [...qualities];
                next[i] = e.target.value;
                onChange(next);
              }}
              onBlur={() => {
                const trimmed = qualities[i]?.trim() ?? "";
                if (!trimmed) {
                  onChange(qualities.filter((_, j) => j !== i));
                } else {
                  const next = [...qualities];
                  next[i] = trimmed;
                  onChange(next);
                }
                setEditing(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  (e.target as HTMLInputElement).blur();
                }
              }}
              className="rounded-full border border-[#C8A46A] bg-background px-3 py-1.5 text-[13px] outline-none"
            />
          ) : (
            <button
              key={`${q}-${i}`}
              type="button"
              onClick={() => setEditing(i)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border bg-background px-3 py-1.5 text-[13px] text-foreground"
            >
              {q}
              <span
                role="button"
                tabIndex={0}
                className="text-muted hover:text-foreground"
                onClick={(e) => {
                  e.stopPropagation();
                  onChange(qualities.filter((_, j) => j !== i));
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    e.stopPropagation();
                    onChange(qualities.filter((_, j) => j !== i));
                  }
                }}
                aria-label={`Remove ${q}`}
              >
                ×
              </span>
            </button>
          ),
        )}
        {draftAdd ? (
          <input
            autoFocus
            value={addText}
            onChange={(e) => setAddText(e.target.value)}
            onBlur={() => {
              const t = addText.trim();
              if (t) onChange([...qualities, t].slice(0, 8));
              setAddText("");
              setDraftAdd(false);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                (e.target as HTMLInputElement).blur();
              }
            }}
            placeholder="New quality"
            className="rounded-full border border-[#C8A46A] bg-background px-3 py-1.5 text-[13px] outline-none"
          />
        ) : (
          <button
            type="button"
            className="cursor-pointer rounded-full border border-dashed border-border px-3 py-1.5 text-[13px] text-muted"
            onClick={() => setDraftAdd(true)}
          >
            + Add
          </button>
        )}
      </div>
    </div>
  );
}

function ConfirmCard({
  draft,
  setupKind,
  pieceHistory,
  useOwnWords,
  onUseOwnWords,
  onChange,
  onKindChange,
  carrying = false,
  carryingKind = "assault",
  onCarryingKindChange,
  onLooksRight,
}: {
  draft: CardDraft;
  setupKind: HealSetupKind;
  pieceHistory: Record<string, HealPieceHistoryEntry[]>;
  useOwnWords: boolean;
  onUseOwnWords: (next: boolean) => void;
  onChange: (next: CardDraft) => void;
  onKindChange: (kind: HealSetupKind) => void;
  carrying?: boolean;
  carryingKind?: HealType;
  onCarryingKindChange?: (kind: HealType) => void;
  onLooksRight: () => void;
}) {
  const pieces = piecesForSetupKind(setupKind);
  const [editingKey, setEditingKey] = useState<keyof CardDraft | "kind" | null>(
    null,
  );
  const showFillIt =
    !carrying &&
    (setupKind === "regret" || setupKind === "loss") &&
    Boolean(draft.fillItIdea.trim());

  if (carrying) {
    return (
      <div className="mt-4 mb-2 space-y-4">
        <div>
          <h2 className="font-display text-[22px] leading-tight text-foreground">
            Check it over
          </h2>
          <p className="mt-1 text-[13px] text-muted">
            Worked out from your answers. Change anything with the pencil.
          </p>
        </div>
      <section className="rounded-2xl border border-border bg-card p-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
        <p
          className="text-[11px] font-semibold uppercase tracking-[1.6px]"
          style={{ color: HEAL_SETUP_GOLD }}
        >
          What you&apos;re carrying
        </p>
        <p className="mt-1 text-[13px] text-muted">
          Change anything, including what it&apos;s called.
        </p>
        <div className="mt-3.5 space-y-3.5">
          <div className="border-b border-border/60 pb-3.5">
            <span className="text-[12px] font-medium text-muted">Name</span>
            {editingKey === "name" ? (
              <input
                autoFocus
                value={draft.name}
                onChange={(e) => onChange({ ...draft, name: e.target.value })}
                onBlur={() => setEditingKey(null)}
                className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-[15px] outline-none focus:border-[#C8A46A]"
              />
            ) : (
              <button
                type="button"
                onClick={() => setEditingKey("name")}
                className="mt-1 flex w-full cursor-pointer items-start gap-2 text-left"
              >
                <span className="min-w-0 flex-1 text-[15px] text-foreground">
                  {draft.name || "—"}
                </span>
                <Pencil
                  className="mt-0.5 size-3.5 shrink-0 text-[#C8A46A]"
                  strokeWidth={2}
                  aria-hidden
                />
              </button>
            )}
          </div>
          <div className="border-b border-border/60 pb-3.5">
            <span className="text-[12px] font-medium text-muted">Kind</span>
            {editingKey === "kind" ? (
              <select
                autoFocus
                value={carryingKind}
                onChange={(e) => {
                  onCarryingKindChange?.(e.target.value as HealType);
                  setEditingKey(null);
                }}
                onBlur={() => setEditingKey(null)}
                className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-[15px] outline-none focus:border-[#C8A46A]"
              >
                {HEAL_CARRYING_TYPES.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.label}
                  </option>
                ))}
              </select>
            ) : (
              <button
                type="button"
                onClick={() => setEditingKey("kind")}
                className="mt-1 flex w-full cursor-pointer items-start gap-2 text-left"
              >
                <span className="min-w-0 flex-1 text-[15px] text-foreground">
                  {healTypeLabel(carryingKind)}
                </span>
                <Pencil
                  className="mt-0.5 size-3.5 shrink-0 text-[#C8A46A]"
                  strokeWidth={2}
                  aria-hidden
                />
              </button>
            )}
          </div>
          <div className="border-b border-border/60 pb-3.5">
            <HealItemColourRow
              value={draft.colorId}
              onChange={(colorId) => onChange({ ...draft, colorId })}
            />
          </div>
          <div className="border-b border-border/60 pb-3.5 last:border-b-0">
            <span className="text-[12px] font-medium text-muted">When</span>
            {editingKey === "roughlyWhen" ? (
              <input
                autoFocus
                value={draft.roughlyWhen}
                onChange={(e) =>
                  onChange({ ...draft, roughlyWhen: e.target.value })
                }
                onBlur={() => setEditingKey(null)}
                className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-[15px] outline-none focus:border-[#C8A46A]"
              />
            ) : (
              <button
                type="button"
                onClick={() => setEditingKey("roughlyWhen")}
                className="mt-1 flex w-full cursor-pointer items-start gap-2 text-left"
              >
                <span className="min-w-0 flex-1 text-[15px] text-foreground">
                  {draft.roughlyWhen || "—"}
                </span>
                <Pencil
                  className="mt-0.5 size-3.5 shrink-0 text-[#C8A46A]"
                  strokeWidth={2}
                  aria-hidden
                />
              </button>
            )}
          </div>
        </div>
      </section>
        <HealMoodSliderCard
          labels={{
            left: draft.sliderLeft.trim() || "Struggling with it",
            right: draft.sliderRight.trim() || "At peace with it",
            mids: draft.sliderMids ?? [
              "Still often",
              "Mixed",
              "Less often",
            ],
          }}
          onChangeLabels={(next) =>
            onChange({
              ...draft,
              sliderLeft: next.left,
              sliderRight: next.right,
              sliderMids: next.mids,
            })
          }
        />
        <button
          type="button"
          className={`${HEAL_PRIMARY} h-12 w-full text-[15px]`}
          onClick={onLooksRight}
        >
          Looks right
        </button>
      </div>
    );
  }

  type CardTextKey =
    | "name"
    | "thought"
    | "whatHappened"
    | "whenItHits"
    | "stopsYouFrom"
    | "whereYouFeelIt"
    | "whoYouWereThen"
    | "whatYouDidntKnow"
    | "whatYouMiss"
    | "whatYouDont"
    | "whatYouWantToKeep"
    | "whereBeliefFrom"
    | "whatItMeant"
    | "fillItIdea"
    | "roughlyWhen"
    | "sliderLeft"
    | "sliderRight"
    | "carryingKind";

  const field = (label: string, key: CardTextKey, multiline = false) => {
    const histKey = FIELD_HISTORY_KEY[key];
    const prior =
      histKey && pieceHistory[histKey]?.length
        ? pieceHistory[histKey]![pieceHistory[histKey]!.length - 1]
        : null;
    const active = editingKey === key;
    const text = String(draft[key] ?? "");
    const display =
      key === "thought" && text ? `“${text}”` : text || "—";

    return (
      <div className="border-b border-border/60 pb-3.5 last:border-b-0 last:pb-0">
        <span className="text-[12px] font-medium text-muted">{label}</span>
        {active ? (
          multiline ? (
            <textarea
              autoFocus
              value={text}
              onChange={(e) => onChange({ ...draft, [key]: e.target.value })}
              onBlur={() => setEditingKey(null)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  setEditingKey(null);
                }
              }}
              rows={2}
              className="mt-1 w-full resize-none whitespace-pre-wrap break-words rounded-xl border border-border bg-background px-3 py-2 text-[15px] leading-snug text-foreground outline-none focus:border-[#C8A46A]"
            />
          ) : (
            <textarea
              autoFocus
              value={text}
              onChange={(e) => onChange({ ...draft, [key]: e.target.value })}
              onBlur={() => setEditingKey(null)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  setEditingKey(null);
                }
              }}
              rows={2}
              className="mt-1 w-full resize-none whitespace-pre-wrap break-words rounded-xl border border-border bg-background px-3 py-2 text-[15px] leading-snug text-foreground outline-none focus:border-[#C8A46A]"
            />
          )
        ) : (
          <button
            type="button"
            onClick={() => setEditingKey(key)}
            className="mt-1 flex w-full cursor-pointer items-start gap-2 text-left"
          >
            <span
              className={`min-w-0 flex-1 whitespace-pre-wrap break-words text-[15px] leading-snug text-foreground ${
                key === "thought" ? "font-display italic" : ""
              }`}
            >
              {display}
            </span>
            <Pencil
              className="mt-0.5 size-3.5 shrink-0 text-[#C8A46A]"
              strokeWidth={2}
              aria-hidden
            />
          </button>
        )}
        {!active && prior?.text ? (
          <p className="mt-0.5 text-[12px] text-muted line-through">
            {prior.text}
            {prior.at ? ` · ${formatHealDate(prior.at) || ""}` : ""}
          </p>
        ) : null}
      </div>
    );
  };

  return (
    <div className="mt-4 mb-2 space-y-4">
      <div>
        <h2 className="font-display text-[22px] leading-tight text-foreground">
          Check it over
        </h2>
        <p className="mt-1 text-[13px] text-muted">
          Worked out from your answers. Change anything with the pencil.
        </p>
      </div>
    <section className="rounded-2xl border border-border bg-card p-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
      <p
        className="text-[11px] font-semibold uppercase tracking-[1.6px]"
        style={{ color: HEAL_SETUP_GOLD }}
      >
        What you&apos;re carrying
      </p>
      <p className="mt-1 text-[13px] text-muted">Tap any line to change it.</p>
      <div className="mt-3 border-b border-border/60 pb-3.5">
        <span className="text-[12px] font-medium text-muted">Kind</span>
        {editingKey === "kind" ? (
          <select
            autoFocus
            value={setupKind}
            onChange={(e) => {
              onKindChange(e.target.value as HealSetupKind);
              setEditingKey(null);
            }}
            onBlur={() => setEditingKey(null)}
            className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-[15px] text-foreground outline-none focus:border-[#C8A46A]"
          >
            {HEAL_SETUP_KIND_CHIPS.map((k) => (
              <option key={k} value={k}>
                {setupKindLabel(k)}
              </option>
            ))}
          </select>
        ) : (
          <button
            type="button"
            onClick={() => setEditingKey("kind")}
            className="mt-1 flex w-full cursor-pointer items-start gap-2 text-left"
          >
            <span className="min-w-0 flex-1 text-[15px] text-foreground">
              {setupKindLabel(setupKind)}
            </span>
            <Pencil
              className="mt-0.5 size-3.5 shrink-0 text-[#C8A46A]"
              strokeWidth={2}
              aria-hidden
            />
          </button>
        )}
      </div>
      <div className="mt-3 border-b border-border/60 pb-3.5">
        <HealItemColourRow
          value={draft.colorId}
          onChange={(colorId) => onChange({ ...draft, colorId })}
        />
      </div>
      <div className="mt-3.5 space-y-3.5">
        {field("Name", "name")}
        {field("What you tell yourself about it", "thought", true)}
        {draft.whatHappened.trim() || draft.roughlyWhen.trim()
          ? field(
              setupKind === "pattern" ? "What keeps happening" : "What happened",
              "whatHappened",
              true,
            )
          : null}
        {draft.roughlyWhen.trim() &&
        !draft.whatHappened
          .toLowerCase()
          .includes(draft.roughlyWhen.trim().toLowerCase()) ? (
          <p className="-mt-2 mb-1 text-[13px] text-muted">
            {draft.roughlyWhen.trim()}
          </p>
        ) : null}
        {draft.whenItHits.trim()
          ? field(
              setupKind === "pattern" ? "What it sets off" : "When it hits",
              "whenItHits",
              true,
            )
          : null}
        {draft.stopsYouFrom.trim()
          ? field("Stops you from", "stopsYouFrom", true)
          : null}
        {pieces.map((p) => {
          if (p.key === "whatItMeant" || p.key === "aWayToFillIt") return null;
          const cardKey = PIECE_TO_CARD[p.key];
          if (!cardKey) return null;
          if (
            cardKey === "whenItHits" ||
            cardKey === "stopsYouFrom" ||
            cardKey === "whatHappened"
          ) {
            return null;
          }
          if (!String(draft[cardKey] ?? "").trim()) return null;
          return (
            <div key={p.key}>{field(p.label, cardKey as CardTextKey, true)}</div>
          );
        })}
        {draft.qualities.length > 0 ||
        setupKind === "regret" ||
        setupKind === "loss" ||
        setupKind === "pattern" ? (
          <QualityChipsEditor
            title={
              setupKind === "pattern"
                ? "How you'd like to meet it"
                : "The feelings to find again"
            }
            qualities={draft.qualities}
            onChange={(qualities) => onChange({ ...draft, qualities })}
          />
        ) : null}
        {showFillIt
          ? field("Where you're finding these feelings", "fillItIdea", true)
          : null}
      </div>
      <label className="mt-5 flex cursor-pointer items-center gap-2.5 text-[14px] text-foreground">
        <input
          type="checkbox"
          checked={useOwnWords}
          onChange={(e) => onUseOwnWords(e.target.checked)}
          className="size-4 rounded border-border accent-[#C8A46A]"
        />
        Use my own words
      </label>
    </section>
      <HealMoodSliderCard
        labels={{
          left: draft.sliderLeft.trim() || "Struggling with it",
          right: draft.sliderRight.trim() || "At peace with it",
          mids: draft.sliderMids ?? ["Still often", "Mixed", "Less often"],
        }}
        onChangeLabels={(next) =>
          onChange({
            ...draft,
            sliderLeft: next.left,
            sliderRight: next.right,
            sliderMids: next.mids,
          })
        }
      />
      <button
        type="button"
        className={`${HEAL_PRIMARY} h-12 w-full text-[15px]`}
        onClick={onLooksRight}
      >
        Looks right
      </button>
    </div>
  );
}
