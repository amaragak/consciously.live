/**
 * Heal — private, long-term things the user is finding hard to put down.
 * Account-scoped on this device. Nothing here is read by Chat, insights,
 * or community unless the matching share toggle is on (both default off).
 */

import {
  readAccountLocalStorage,
  writeAccountLocalStorage,
} from "@/lib/account-scoped-storage";
import {
  ensureHealItemColors,
  nextHealItemColorId,
  normalizeHealItemColorId,
} from "@/lib/heal-item-colors";
import type { LifeAreaColorId } from "@/lib/ideate-life-area-colors";
import { contentTitleSlug, uniquifySlug } from "@/lib/readable-url";

export type HealType =
  | "grief"
  | "heartbreak"
  | "regret"
  | "resentment"
  | "pattern"
  | "recurring_thought"
  | "belief"
  | "fear"
  | "shame"
  | "assault"
  | "abuse"
  | "loss"
  | "illness"
  | "self_doubt"
  | "worry"
  /** Legacy / kindless — never shown as "Other"; empty eyebrow + neutral icon. */
  | "other";

/** Acknowledged losses only — never tracked with states/check-ins (carrying-it). */
export type HealLostFeeling = {
  id: string;
  text: string;
  createdAt: string;
};

export type HealStatus = "active" | "lighter" | "at_peace" | "released";

export type HealEntryKind =
  | "thought"
  | "prompt"
  | "letter"
  | "friend"
  | "write15"
  | "angle"
  | "exercise"
  | "note";

export type HealReframe = {
  id: string;
  itemId: string;
  text: string;
  sourceEntryId: string | null;
  createdAt: string;
};

export type HealObstacleLink = {
  lifeAreaId: string;
  label: string;
};

export type HealManifestTarget = "obstacle" | "affirmation" | "manifesto";

export type HealManifestLink = {
  id: string;
  itemId: string;
  reframeId: string;
  lifeAreaId: string;
  target: HealManifestTarget;
  targetId: string;
  text: string;
  createdAt: string;
};

export type HealCanDo = "yes" | "no" | "not_sure";

export type HealViewSide = "bad" | "good";

export type HealViewSource = "user" | "setup" | "lens";

export type HealSeeLens = "kind" | "forgive" | "accept" | "long";

export type HealExerciseStatus = "active" | "pool" | "dismissed";

export type HealExerciseSource = "ai" | "fallback" | "user";

export type HealUpdate = {
  id: string;
  itemId: string;
  text: string;
  createdAt: string;
};

export type HealView = {
  id: string;
  itemId: string;
  side: HealViewSide;
  text: string;
  source: HealViewSource;
  lens: string | null;
  sourceEntryId: string | null;
  createdAt: string;
};

export type HealExercise = {
  id: string;
  itemId: string;
  question: string;
  status: HealExerciseStatus;
  source: HealExerciseSource;
  createdFromUpdateId: string | null;
  answeredEntryId: string | null;
  createdAt: string;
};

/** When chip on a next step (consciously-heal-journal-steps). */
export type HealNextStepWhen = "this_week" | "this_month";

/** Where a next step (or the item default) lands. */
export type HealNextStepDestination = {
  kind: "heal_only" | "life_area" | "tracker_item";
  lifeAreaId: string | null;
  trackerItemId: string | null;
};

export type HealAction = {
  id: string;
  itemId: string;
  text: string;
  /** Own-words variant when steps were suggested with dual wording. */
  textOwn: string | null;
  done: boolean;
  trackerItemId: string | null;
  createdAt: string;
  /** Sort among next steps (lower first). */
  sortOrder: number;
  /** When the step was marked done (next steps). */
  doneAt: string | null;
  /** Check-in score recorded with "I did it". */
  feelAfter: number | null;
  checkinId: string | null;
  journalEntryId: string | null;
  /** Parent tracker goal for this item's next-steps group. */
  trackerParentId: string | null;
  /** This week / This month. */
  when: HealNextStepWhen;
  /**
   * Per-step destination. Null means use the item's nextStepsGoTo default
   * (consciously-heal-journal-steps).
   */
  destination: HealNextStepDestination | null;
};

/** Things managed on an item (consciously-heal-small-wins-seed). */
export type HealSmallWin = {
  id: string;
  itemId: string;
  text: string;
  /** When the win happened (ISO). */
  at: string;
  /** Set when the win came from ticking a next step. */
  fromActionId: string | null;
  /**
   * Set when the win came from completing a Finding entry
   * (consciously-heal-finding-again).
   */
  fromFindingId: string | null;
  createdAt: string;
};

/** Unified “Finding the feelings again” entry (consciously-heal-finding-again). */
export type HealFindingStatus = "to_try" | "worked" | "didnt_work";

export type HealFindingEntry = {
  id: string;
  itemId: string;
  text: string;
  textOwn: string | null;
  summary: string | null;
  status: HealFindingStatus;
  when: HealNextStepWhen;
  destination: HealNextStepDestination | null;
  trackerItemId: string | null;
  trackerParentId: string | null;
  createdAt: string;
  doneAt: string | null;
  sortOrder: number;
  /**
   * After ticking: show "Did it help?" (to_try) or "Which feelings?"
   * (worked) inline — never a pop-up (consciously-heal-simplify-checkins).
   * Was: feelings Yes/A bit/No check-in panel.
   */
  pendingCheckIn: boolean;
  /** Quality ids this thing gives (set on Worked / when adding). */
  feelingIds: string[];
};

/**
 * What helps — big, general things that bring feelings back
 * (consciously-heal-what-helps). Replaces Finding the feelings again UI.
 */
export type HealHelpThing = {
  id: string;
  itemId: string;
  text: string;
  feelingIds: string[];
  createdAt: string;
  sortOrder: number;
};

export type HealHelpTryWhen = "this_week" | "this_month" | "none";

export type HealHelpTryStatus = "to_try" | "helped" | "didnt_help";

export type HealHelpTry = {
  id: string;
  itemId: string;
  thingId: string;
  text: string;
  when: HealHelpTryWhen;
  status: HealHelpTryStatus;
  triedAt: string | null;
  createdAt: string;
  sortOrder: number;
  /** After ticking: show inline "Did it help?" (never a pop-up). */
  pendingDidItHelp: boolean;
};

export type HealLens = "kind" | "forgive" | "accept" | "gave";

export type HealPerspective = {
  id: string;
  anchorStart: number;
  anchorEnd: number;
  lens: HealLens;
  text: string;
  createdAt: string;
};

/** Prior value kept when a setup piece is updated. */
export type HealPieceHistoryEntry = {
  text: string;
  at: string;
};

/** Tidied vs own-words pair for a setup field (heal-card-wording). */
export type HealWordingPair = {
  tidy: string;
  own: string;
};

export type HealThoughtFieldKey =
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
  | "whereBeliefFrom";

/** Thought-behind / setup card (deeper + setup-update-v4 + card-wording). */
export type HealThoughtBehind = {
  thought: string;
  /** What happened (setup piece extract / tidied). */
  whatHappened: string;
  /** When it hits. */
  broughtUpBy: string;
  whereYouFeelIt: string;
  stopsYouFrom: string;
  /** Regret: who you were then. */
  whoYouWereThen: string;
  /** Regret: what you didn't know yet. */
  whatYouDidntKnow: string;
  /** Break-up: what you miss. */
  whatYouMiss: string;
  /** Break-up: what you don't. */
  whatYouDont: string;
  /** Loss: what you'd want to keep. */
  whatYouWantToKeep: string;
  /** Self-doubt: where the belief comes from. */
  whereBeliefFrom: string;
  updatedAt: string;
  /** Prior versions by field key (thought, broughtUpBy, …). */
  history: Record<string, HealPieceHistoryEntry[]>;
  /** Both tidied + own-words versions per field. */
  wording: Partial<Record<HealThoughtFieldKey, HealWordingPair>>;
};

export type HealGuidedPracticeId =
  | "question_thought"
  | "friend"
  | "unsent_letter"
  | "hard_day_letter"
  | "let_it_go"
  | "write15"
  | "then_and_now";

export type HealSetupMessage = {
  role: "user" | "assistant";
  text: string;
};

export type HealPracticeRun = {
  id: string;
  itemId: string;
  practiceId: HealGuidedPracticeId;
  completedAt: string;
  resultText: string;
  resultLabel: string;
  checkinBefore: number | null;
  checkinAfter: number | null;
  /** Transcript for read-only reopen. */
  messages: HealSetupMessage[];
};

/** Named feeling from "What it meant" (heal-qualities). */
export type HealQuality = {
  id: string;
  /** Tidied label. */
  label: string;
  /** User's own phrasing when different. */
  labelOwn: string | null;
};

export type HealQualityAnswer = "no" | "a_bit" | "yes";

/** Per-quality answers after trying a fill-it idea (Insights only; never sets state). */
export type HealQualityCheckin = {
  id: string;
  itemId: string;
  ideaId: string | null;
  /** qualityId → answer */
  answers: Record<string, HealQualityAnswer>;
  note: string | null;
  createdAt: string;
};

/** Feeling-return state — user-set only (heal-item-page-v5). */
export type QualityFeelingState = "not_yet" | "coming_back" | "back";

/** Dated user change to a feeling's state. */
export type HealQualityStateChange = {
  id: string;
  itemId: string;
  qualityId: string;
  state: QualityFeelingState;
  createdAt: string;
};

/** In-progress exercise draft so leaving mid-way resumes (heal-item-page-v5). */
export type HealPracticeDraft = {
  id: string;
  itemId: string;
  practiceId: HealGuidedPracticeId;
  stepIndex: number;
  messages: Array<{ role: "user" | "assistant"; text: string }>;
  letterText: string | null;
  answers: string[];
  updatedAt: string;
};

/** Where you're finding these feelings again (was fill-it). */
export type HealFillItIdea = {
  id: string;
  text: string;
  textOwn: string | null;
  /** Short card line; full text stays under What you said. */
  summary: string | null;
  /** Already in their life vs something to try (heal-item-page-v4). */
  kind: "already" | "to_try";
  /** Legacy; not shown/edited on item page (no per-feeling tags). */
  qualityIds: string[];
  createdAt: string;
};

export type HealItem = {
  id: string;
  type: HealType;
  title: string;
  /** Readable URL slug (title-based); history keeps prior slugs for redirects. */
  urlSlug?: string;
  urlSlugHistory?: string[];
  /** Approximate when it happened (ISO date when parseable). */
  since: string | null;
  /** Human phrase when "since January"-style, else null (eyebrow uses since). */
  sinceApprox: string | null;
  /** User-typed kind in Settings when they don't use a preset (heal-kinds-chip). */
  kindLabel: string | null;
  photoId: string | null;
  aboutText: string;
  seeingText: string;
  angleQuestions: string[];
  canDo: HealCanDo | null;
  sourceObstacleId: string | null;
  /** Obstacles that open this item. One item can hold many, across life areas. */
  linkedObstacles: HealObstacleLink[];
  askedQuestions: string[];
  aboutUpdatedAt: string;
  aboutPerspectives: HealPerspective[];
  linkedLifeAreaIds: string[];
  linkedValueIds: string[];
  valuesAction: string | null;
  status: HealStatus;
  restedAt: string | null;
  /**
   * Soft-hide from Resting overview (Archive). Cleared by Unarchive / Reopen.
   * Done items without this still show under Resting.
   */
  archivedAt: string | null;
  aiEnabled: boolean;
  createdAt: string;
  updatedAt: string;
  journalEntryIds: string[];
  meditationBuiltAt: string | null;
  riskAt: string | null;
  heavyNudgeDismissedAt: string | null;
  write15Days: string[];
  /** Linked journal theme key (canonical). Drives change-card journal bars. */
  journalThemeKey: string | null;
  /** What you tell yourself about it — filled by find-thought / setup chat. */
  thoughtBehind: HealThoughtBehind | null;
  /** Setup chat transcript (Name-it / Update). */
  setupMessages: HealSetupMessage[];
  /** When setup first completed. */
  setupAt: string | null;
  /** When Update last reopened setup. */
  setupReopenedAt: string | null;
  /** User dismissed the Released offer once. */
  releasedOfferDismissedAt: string | null;
  /** Last practice result shown under the slider on bad days. */
  lastPracticeResult: string | null;
  lastPracticeResultAt: string | null;
  /** Then and now result ("What you'd say to you back then"). */
  thenAndNowText: string | null;
  thenAndNowAt: string | null;
  /** Prefer user's own phrases over tidied summaries when showing fields. */
  useOwnWords: boolean;
  /** Named feelings from "What it meant" (regret / loss). */
  qualities: HealQuality[];
  /** Narrative under qualities (legacy "what it gave you" / setup extract). */
  whatItMeantText: string | null;
  whatItMeantTextOwn: string | null;
  /** Where you're finding these feelings again — first idea may come from setup. */
  fillItIdeas: HealFillItIdea[];
  /**
   * Carrying-it page (consciously-heal-carrying-it-v2).
   * On = Sensitive / support-first page. AI may turn on, never off.
   */
  sensitive: boolean;
  /** User switched from carrying-it to the full Heal page at least once. */
  switchedFromSensitive: boolean;
  /** What you've lost — named when ready, never asked for / never tracked. */
  lostFeelings: HealLostFeeling[];
  /** Prefer sexual_violence vs general victim support mapping. */
  supportSexual?: boolean;
  /**
   * Default destination for new next steps
   * (consciously-heal-journal-steps). Null = Only in Heal until set.
   */
  nextStepsGoTo: HealNextStepDestination | null;
  /**
   * "Not now" on the hard-day letter offer
   * (consciously-heal-hard-day-letter). Cleared when mood rises above 2.
   */
  hardDayLetterNotNowAt: string | null;
  /**
   * Optional line kept while resting (consciously-heal-let-it-rest).
   */
  restLine: string | null;
  /**
   * Custom mood slider ends (consciously-heal-edit-checkins).
   * Null = use kind defaults from checkInLabelsForItem.
   */
  checkInLeft: string | null;
  checkInRight: string | null;
  /**
   * Mid continuum labels (positions 2–4). Null = derive from kind / ends.
   * (consciously-heal-test-fixes)
   */
  checkInMids: [string, string, string] | null;
  /**
   * True when the user edited slider labels in Details (skip one-shot regenerate).
   * (consciously-heal-sliders-create-meditation)
   */
  checkInLabelsEditedByUser?: boolean;
  /**
   * Life-area colour preset for this item’s hero paisley
   * (consciously-heal-item-colours-v2). Null until ensure/create assigns.
   */
  colorId: LifeAreaColorId | null;
};

export type HealEntry = {
  id: string;
  itemId: string;
  kind: HealEntryKind;
  promptKey: string | null;
  exerciseId: string | null;
  text: string;
  /** Unsent letter recipient label (consciously-heal-unsent-letter). */
  letterTo: string | null;
  /**
   * Who wrote a hard-day letter (consciously-heal-hard-day-letter).
   */
  letterSource: "user" | "ai" | null;
  perspectives: HealPerspective[];
  createdAt: string;
};

export type HealCheckin = {
  id: string;
  itemId: string;
  /**
   * Stored continuum score (2/4/5/7/9 ↔ mood 1–5).
   * Higher is always better — 1/low end is worst; 5/high end is best —
   * including carrying-it items. Never invert for “heavy”.
   */
  score: number;
  note: string | null;
  createdAt: string;
};

/** Mood slider "Still right?" confirmation (consciously-heal-mood-slider). */
export type HealMoodConfirm = {
  id: string;
  itemId: string;
  /**
   * Held score at confirm time (same scale as HealCheckin.score).
   * Higher is always better.
   */
  score: number;
  createdAt: string;
};

export type HealStoreV1 = {
  v: 1;
  items: HealItem[];
  entries: HealEntry[];
  reframes: HealReframe[];
  manifestLinks: HealManifestLink[];
  updates: HealUpdate[];
  views: HealView[];
  exercises: HealExercise[];
  actions: HealAction[];
  checkins: HealCheckin[];
  /** Mood confirmations (Still right? → Yes). */
  moodConfirms: HealMoodConfirm[];
  /** Per-quality check-ins after trying a fill-it idea / finding entry. */
  qualityCheckins: HealQualityCheckin[];
  /** User-set feeling states with dates (heal-item-page-v5). */
  qualityStateHistory: HealQualityStateChange[];
  /** Mid-exercise progress so Leave resumes (heal-item-page-v5). */
  practiceDrafts: HealPracticeDraft[];
  practiceRuns: HealPracticeRun[];
  /** Small wins (consciously-heal-small-wins-seed). */
  smallWins: HealSmallWin[];
  /**
   * Unified Finding the feelings again list
   * (consciously-heal-finding-again). Replaces places + open next steps.
   * Migrated into helpThings / helpTries (consciously-heal-what-helps).
   */
  findingEntries: HealFindingEntry[];
  /** What helps — big things (consciously-heal-what-helps). */
  helpThings: HealHelpThing[];
  /** What helps — to try / tried under a big thing. */
  helpTries: HealHelpTry[];
  photos: Record<string, string>;
  shareWithChat: boolean;
  shareWithInsights: boolean;
};

const LS_KEY = "mm_heal_v1";
const EVENT = "consciously-heal-store";

function emptyStore(): HealStoreV1 {
  return {
    v: 1,
    items: [],
    entries: [],
    reframes: [],
    manifestLinks: [],
    updates: [],
    views: [],
    exercises: [],
    actions: [],
    checkins: [],
    moodConfirms: [],
    qualityCheckins: [],
    qualityStateHistory: [],
    practiceDrafts: [],
    practiceRuns: [],
    smallWins: [],
    findingEntries: [],
    helpThings: [],
    helpTries: [],
    photos: {},
    shareWithChat: false,
    shareWithInsights: false,
  };
}

function nowIso(): string {
  return new Date().toISOString();
}

function obstacleKeyParts(key: string | null | undefined): HealObstacleLink | null {
  if (!key || !key.includes("::")) return null;
  const split = key.indexOf("::");
  const lifeAreaId = key.slice(0, split).trim();
  const label = key.slice(split + 2).trim();
  if (!lifeAreaId || !label) return null;
  return { lifeAreaId, label };
}

function sameObstacle(a: HealObstacleLink, b: HealObstacleLink): boolean {
  return a.lifeAreaId === b.lifeAreaId && a.label === b.label;
}

function readObstacleLinks(raw: unknown, sourceObstacleId: string | null): HealObstacleLink[] {
  const links: HealObstacleLink[] = [];
  if (Array.isArray(raw)) {
    for (const row of raw) {
      if (!row || typeof row !== "object") continue;
      const lifeAreaId = (row as { lifeAreaId?: unknown }).lifeAreaId;
      const label = (row as { label?: unknown }).label;
      if (typeof lifeAreaId !== "string" || typeof label !== "string") continue;
      const next = { lifeAreaId: lifeAreaId.trim(), label: label.trim() };
      if (!next.lifeAreaId || !next.label || links.some((link) => sameObstacle(link, next))) continue;
      links.push(next);
    }
  }
  const fromSource = obstacleKeyParts(sourceObstacleId);
  if (fromSource && !links.some((link) => sameObstacle(link, fromSource))) links.unshift(fromSource);
  return links;
}

export function newHealId(prefix: string): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Math.random().toString(16).slice(2)}_${Date.now().toString(16)}`;
}

function asType(v: unknown): HealType {
  if (
    v === "grief" ||
    v === "heartbreak" ||
    v === "regret" ||
    v === "resentment" ||
    v === "pattern" ||
    v === "recurring_thought" ||
    v === "belief" ||
    v === "fear" ||
    v === "shame" ||
    v === "assault" ||
    v === "abuse" ||
    v === "loss" ||
    v === "illness" ||
    v === "self_doubt" ||
    v === "worry" ||
    v === "other"
  ) {
    return v;
  }
  return "other";
}

function normalizeLostFeelings(raw: unknown): HealLostFeeling[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((row): row is Record<string, unknown> => !!row && typeof row === "object")
    .map((row) => {
      const text = typeof row.text === "string" ? row.text.trim() : "";
      if (!text) return null;
      return {
        id: typeof row.id === "string" ? row.id : newHealId("lost"),
        text,
        createdAt: typeof row.createdAt === "string" ? row.createdAt : nowIso(),
      };
    })
    .filter((row): row is HealLostFeeling => row != null);
}

function asStatus(v: unknown): HealStatus {
  if (v === "active" || v === "lighter" || v === "at_peace" || v === "released") return v;
  return "active";
}

function normalizePieceHistory(raw: unknown): Record<string, HealPieceHistoryEntry[]> {
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, HealPieceHistoryEntry[]> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!Array.isArray(val)) continue;
    const rows = val
      .filter((r): r is Record<string, unknown> => !!r && typeof r === "object")
      .map((r) => ({
        text: typeof r.text === "string" ? r.text : "",
        at: typeof r.at === "string" ? r.at : nowIso(),
      }))
      .filter((r) => r.text.trim());
    if (rows.length) out[key] = rows;
  }
  return out;
}

function normalizeWordingMap(
  raw: unknown,
): Partial<Record<HealThoughtFieldKey, HealWordingPair>> {
  if (!raw || typeof raw !== "object") return {};
  const out: Partial<Record<HealThoughtFieldKey, HealWordingPair>> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!val || typeof val !== "object") continue;
    const row = val as Record<string, unknown>;
    const tidy = typeof row.tidy === "string" ? row.tidy : "";
    const own = typeof row.own === "string" ? row.own : "";
    if (!tidy.trim() && !own.trim()) continue;
    out[key as HealThoughtFieldKey] = {
      tidy: tidy.trim(),
      own: own.trim() || tidy.trim(),
    };
  }
  return out;
}

function normalizeThoughtBehind(x: unknown): HealThoughtBehind | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  const thought = typeof o.thought === "string" ? o.thought : "";
  if (!thought.trim()) return null;
  return {
    thought,
    whatHappened: typeof o.whatHappened === "string" ? o.whatHappened : "",
    broughtUpBy: typeof o.broughtUpBy === "string" ? o.broughtUpBy : "",
    whereYouFeelIt: typeof o.whereYouFeelIt === "string" ? o.whereYouFeelIt : "",
    stopsYouFrom: typeof o.stopsYouFrom === "string" ? o.stopsYouFrom : "",
    whoYouWereThen: typeof o.whoYouWereThen === "string" ? o.whoYouWereThen : "",
    whatYouDidntKnow:
      typeof o.whatYouDidntKnow === "string" ? o.whatYouDidntKnow : "",
    whatYouMiss: typeof o.whatYouMiss === "string" ? o.whatYouMiss : "",
    whatYouDont: typeof o.whatYouDont === "string" ? o.whatYouDont : "",
    whatYouWantToKeep:
      typeof o.whatYouWantToKeep === "string" ? o.whatYouWantToKeep : "",
    whereBeliefFrom:
      typeof o.whereBeliefFrom === "string" ? o.whereBeliefFrom : "",
    updatedAt: typeof o.updatedAt === "string" ? o.updatedAt : nowIso(),
    history: normalizePieceHistory(o.history),
    wording: normalizeWordingMap(o.wording),
  };
}

function asGuidedPracticeId(v: unknown): HealGuidedPracticeId | null {
  if (
    v === "question_thought" ||
    v === "friend" ||
    v === "unsent_letter" ||
    v === "hard_day_letter" ||
    v === "let_it_go" ||
    v === "write15" ||
    v === "then_and_now"
  ) {
    return v;
  }
  return null;
}

function normalizeSetupMessage(x: unknown): HealSetupMessage | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  if (o.role !== "user" && o.role !== "assistant") return null;
  if (typeof o.text !== "string" || !o.text.trim()) return null;
  return { role: o.role, text: o.text };
}

function normalizePracticeRun(x: unknown): HealPracticeRun | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  if (typeof o.id !== "string" || typeof o.itemId !== "string") return null;
  const practiceId = asGuidedPracticeId(o.practiceId);
  if (!practiceId) return null;
  const scoreOrNull = (v: unknown): number | null => {
    if (typeof v !== "number" || !Number.isFinite(v)) return null;
    const n = Math.round(v);
    return n >= 1 && n <= 10 ? n : null;
  };
  return {
    id: o.id,
    itemId: o.itemId,
    practiceId,
    completedAt: typeof o.completedAt === "string" ? o.completedAt : nowIso(),
    resultText: typeof o.resultText === "string" ? o.resultText : "",
    resultLabel: typeof o.resultLabel === "string" ? o.resultLabel : "",
    checkinBefore: scoreOrNull(o.checkinBefore),
    checkinAfter: scoreOrNull(o.checkinAfter),
    messages: Array.isArray(o.messages)
      ? o.messages
          .map(normalizeSetupMessage)
          .filter((m): m is HealSetupMessage => m != null)
      : [],
  };
}

function asLens(v: unknown): HealLens {
  if (v === "kind" || v === "forgive" || v === "accept" || v === "gave") return v;
  return "kind";
}

function normalizePerspective(x: unknown): HealPerspective | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  if (typeof o.id !== "string" || typeof o.text !== "string") return null;
  const start = typeof o.anchorStart === "number" ? o.anchorStart : 0;
  const end = typeof o.anchorEnd === "number" ? o.anchorEnd : start;
  return {
    id: o.id,
    anchorStart: start,
    anchorEnd: end,
    lens: asLens(o.lens),
    text: o.text,
    createdAt: typeof o.createdAt === "string" ? o.createdAt : nowIso(),
  };
}

function normalizeItem(x: unknown): HealItem | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  if (typeof o.id !== "string" || typeof o.title !== "string") return null;
  const createdAt = typeof o.createdAt === "string" ? o.createdAt : nowIso();
  return {
    id: o.id,
    type: asType(o.type),
    title: o.title,
    since: typeof o.since === "string" ? o.since : null,
    sinceApprox: typeof o.sinceApprox === "string" ? o.sinceApprox : null,
    kindLabel:
      typeof o.kindLabel === "string" && o.kindLabel.trim()
        ? o.kindLabel.trim()
        : null,
    photoId: typeof o.photoId === "string" ? o.photoId : null,
    aboutText: typeof o.aboutText === "string" ? o.aboutText : "",
    seeingText: typeof o.seeingText === "string" ? o.seeingText : "",
    angleQuestions: Array.isArray(o.angleQuestions)
      ? o.angleQuestions.filter((q): q is string => typeof q === "string").slice(-10)
      : [],
    canDo: o.canDo === "yes" || o.canDo === "no" || o.canDo === "not_sure" ? o.canDo : null,
    sourceObstacleId: typeof o.sourceObstacleId === "string" ? o.sourceObstacleId : null,
    linkedObstacles: readObstacleLinks(
      o.linkedObstacles,
      typeof o.sourceObstacleId === "string" ? o.sourceObstacleId : null,
    ),
    askedQuestions: Array.isArray(o.askedQuestions)
      ? o.askedQuestions.filter((q): q is string => typeof q === "string")
      : [],
    aboutUpdatedAt:
      typeof o.aboutUpdatedAt === "string" ? o.aboutUpdatedAt : createdAt,
    aboutPerspectives: Array.isArray(o.aboutPerspectives)
      ? o.aboutPerspectives
          .map(normalizePerspective)
          .filter((p): p is HealPerspective => p != null)
      : [],
    linkedLifeAreaIds: Array.isArray(o.linkedLifeAreaIds)
      ? o.linkedLifeAreaIds.filter((id): id is string => typeof id === "string")
      : [],
    linkedValueIds: Array.isArray(o.linkedValueIds)
      ? o.linkedValueIds.filter((id): id is string => typeof id === "string")
      : [],
    valuesAction: typeof o.valuesAction === "string" ? o.valuesAction : null,
    status: asStatus(o.status),
    restedAt: typeof o.restedAt === "string" ? o.restedAt : null,
    archivedAt: typeof o.archivedAt === "string" ? o.archivedAt : null,
    aiEnabled: o.aiEnabled === true,
    createdAt,
    updatedAt: typeof o.updatedAt === "string" ? o.updatedAt : createdAt,
    journalEntryIds: Array.isArray(o.journalEntryIds)
      ? o.journalEntryIds.filter((id): id is string => typeof id === "string")
      : [],
    meditationBuiltAt:
      typeof o.meditationBuiltAt === "string" ? o.meditationBuiltAt : null,
    riskAt: typeof o.riskAt === "string" ? o.riskAt : null,
    heavyNudgeDismissedAt:
      typeof o.heavyNudgeDismissedAt === "string"
        ? o.heavyNudgeDismissedAt
        : null,
    write15Days: Array.isArray(o.write15Days)
      ? o.write15Days.filter((d): d is string => typeof d === "string")
      : [],
    journalThemeKey: typeof o.journalThemeKey === "string" ? o.journalThemeKey : null,
    thoughtBehind: normalizeThoughtBehind(o.thoughtBehind),
    setupMessages: Array.isArray(o.setupMessages)
      ? o.setupMessages
          .map(normalizeSetupMessage)
          .filter((m): m is HealSetupMessage => m != null)
          .slice(-40)
      : [],
    setupAt: typeof o.setupAt === "string" ? o.setupAt : null,
    setupReopenedAt:
      typeof o.setupReopenedAt === "string" ? o.setupReopenedAt : null,
    releasedOfferDismissedAt:
      typeof o.releasedOfferDismissedAt === "string" ? o.releasedOfferDismissedAt : null,
    lastPracticeResult:
      typeof o.lastPracticeResult === "string" ? o.lastPracticeResult : null,
    lastPracticeResultAt:
      typeof o.lastPracticeResultAt === "string" ? o.lastPracticeResultAt : null,
    thenAndNowText:
      typeof o.thenAndNowText === "string" ? o.thenAndNowText : null,
    thenAndNowAt: typeof o.thenAndNowAt === "string" ? o.thenAndNowAt : null,
    useOwnWords: o.useOwnWords === true,
    qualities: normalizeQualities(o.qualities),
    whatItMeantText:
      typeof o.whatItMeantText === "string" ? o.whatItMeantText : null,
    whatItMeantTextOwn:
      typeof o.whatItMeantTextOwn === "string" ? o.whatItMeantTextOwn : null,
    fillItIdeas: Array.isArray(o.fillItIdeas)
      ? o.fillItIdeas
          .filter((row): row is Record<string, unknown> => !!row && typeof row === "object")
          .map((row): HealFillItIdea => {
            const text = typeof row.text === "string" ? row.text : "";
            const summaryRaw =
              typeof row.summary === "string" ? row.summary.trim() : "";
            return {
              id: typeof row.id === "string" ? row.id : newHealId("fill"),
              text,
              textOwn: typeof row.textOwn === "string" ? row.textOwn : null,
              summary: summaryRaw || summarizeFillItText(text) || null,
              kind: row.kind === "to_try" ? "to_try" : "already",
              qualityIds: Array.isArray(row.qualityIds)
                ? row.qualityIds.filter(
                    (id): id is string => typeof id === "string",
                  )
                : [],
              createdAt:
                typeof row.createdAt === "string" ? row.createdAt : nowIso(),
            };
          })
          .filter((row) => row.text.trim())
      : [],
    sensitive: o.sensitive === true,
    switchedFromSensitive: o.switchedFromSensitive === true,
    lostFeelings: normalizeLostFeelings(o.lostFeelings),
    nextStepsGoTo: normalizeDestination(o.nextStepsGoTo),
    hardDayLetterNotNowAt:
      typeof o.hardDayLetterNotNowAt === "string"
        ? o.hardDayLetterNotNowAt
        : null,
    restLine: typeof o.restLine === "string" ? o.restLine : null,
    supportSexual: o.supportSexual === true ? true : undefined,
    checkInLeft:
      typeof o.checkInLeft === "string" && o.checkInLeft.trim()
        ? o.checkInLeft.trim()
        : null,
    checkInRight:
      typeof o.checkInRight === "string" && o.checkInRight.trim()
        ? o.checkInRight.trim()
        : null,
    checkInMids: normalizeCheckInMids(o.checkInMids),
    checkInLabelsEditedByUser:
      o.checkInLabelsEditedByUser === true ? true : undefined,
    colorId: normalizeHealItemColorId(o.colorId),
  };
}

function normalizeCheckInMids(
  raw: unknown,
): [string, string, string] | null {
  if (!Array.isArray(raw) || raw.length < 3) return null;
  const mids = raw
    .slice(0, 3)
    .map((x) => (typeof x === "string" ? x.trim() : ""))
    .filter(Boolean);
  if (mids.length !== 3) return null;
  return [mids[0]!, mids[1]!, mids[2]!];
}

/** Short card line from full finding text — drops caveats (heal-item-page-v5). */
export function summarizeFillItText(raw: string): string {
  let s = raw.trim().replace(/\s+/g, " ");
  if (!s) return "";
  const cut = s.search(
    /,\s*(but|though|although)\b|\ba different flavou?r\b|\bbut\b/i,
  );
  if (cut > 12) s = s.slice(0, cut).trim();
  const sentence = s.match(/^(.+?[.!?])(?:\s|$)/);
  if (sentence?.[1] && sentence[1].length >= 12) s = sentence[1].replace(/[.!?]$/, "");
  if (s.length > 72) s = `${s.slice(0, 69).trim()}…`;
  return s;
}

function normalizeQualities(raw: unknown): HealQuality[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((row): row is Record<string, unknown> => !!row && typeof row === "object")
    .map((row) => ({
      id: typeof row.id === "string" ? row.id : newHealId("qual"),
      label: typeof row.label === "string" ? row.label.trim() : "",
      labelOwn: typeof row.labelOwn === "string" ? row.labelOwn.trim() || null : null,
    }))
    .filter((q) => q.label);
}

function asQualityFeelingState(v: unknown): QualityFeelingState | null {
  if (v === "not_yet" || v === "coming_back" || v === "back") return v;
  return null;
}

function normalizeQualityStateChange(x: unknown): HealQualityStateChange | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  if (typeof o.id !== "string" || typeof o.itemId !== "string") return null;
  if (typeof o.qualityId !== "string" || typeof o.createdAt !== "string") {
    return null;
  }
  const state = asQualityFeelingState(o.state);
  if (!state) return null;
  return {
    id: o.id,
    itemId: o.itemId,
    qualityId: o.qualityId,
    state,
    createdAt: o.createdAt,
  };
}

function normalizePracticeDraft(x: unknown): HealPracticeDraft | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  if (typeof o.id !== "string" || typeof o.itemId !== "string") return null;
  if (typeof o.practiceId !== "string" || typeof o.updatedAt !== "string") {
    return null;
  }
  const practiceId = o.practiceId as HealGuidedPracticeId;
  const messages = Array.isArray(o.messages)
    ? o.messages
        .filter(
          (m): m is Record<string, unknown> => !!m && typeof m === "object",
        )
        .map((m) => ({
          role: m.role === "user" ? ("user" as const) : ("assistant" as const),
          text: typeof m.text === "string" ? m.text : "",
        }))
        .filter((m) => m.text.trim())
    : [];
  return {
    id: o.id,
    itemId: o.itemId,
    practiceId,
    stepIndex: typeof o.stepIndex === "number" ? Math.max(0, o.stepIndex) : 0,
    messages,
    letterText: typeof o.letterText === "string" ? o.letterText : null,
    answers: Array.isArray(o.answers)
      ? o.answers.filter((a): a is string => typeof a === "string")
      : [],
    updatedAt: o.updatedAt,
  };
}

function normalizeQualityCheckin(x: unknown): HealQualityCheckin | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  if (typeof o.id !== "string" || typeof o.itemId !== "string") return null;
  if (typeof o.createdAt !== "string") return null;
  const answers: Record<string, HealQualityAnswer> = {};
  if (o.answers && typeof o.answers === "object") {
    for (const [k, v] of Object.entries(o.answers as Record<string, unknown>)) {
      if (v === "no" || v === "a_bit" || v === "yes") answers[k] = v;
    }
  }
  return {
    id: o.id,
    itemId: o.itemId,
    ideaId: typeof o.ideaId === "string" ? o.ideaId : null,
    answers,
    note: typeof o.note === "string" ? o.note : null,
    createdAt: o.createdAt,
  };
}

function normalizeEntry(x: unknown): HealEntry | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  if (typeof o.id !== "string" || typeof o.itemId !== "string") return null;
  if (typeof o.text !== "string") return null;
  const kind =
    o.kind === "thought" ||
    o.kind === "prompt" ||
    o.kind === "letter" ||
    o.kind === "friend" ||
    o.kind === "write15" ||
    o.kind === "angle" ||
    o.kind === "exercise" ||
    o.kind === "note"
      ? o.kind
      : "thought";
  return {
    id: o.id,
    itemId: o.itemId,
    kind,
    promptKey: typeof o.promptKey === "string" ? o.promptKey : null,
    exerciseId: typeof o.exerciseId === "string" ? o.exerciseId : null,
    text: o.text,
    letterTo: typeof o.letterTo === "string" ? o.letterTo : null,
    letterSource:
      o.letterSource === "user" || o.letterSource === "ai"
        ? o.letterSource
        : null,
    perspectives: Array.isArray(o.perspectives)
      ? o.perspectives
          .map(normalizePerspective)
          .filter((p): p is HealPerspective => p != null)
      : [],
    createdAt: typeof o.createdAt === "string" ? o.createdAt : nowIso(),
  };
}

function normalizeReframe(x: unknown): HealReframe | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  if (typeof o.id !== "string" || typeof o.itemId !== "string" || typeof o.text !== "string") {
    return null;
  }
  return {
    id: o.id,
    itemId: o.itemId,
    text: o.text,
    sourceEntryId: typeof o.sourceEntryId === "string" ? o.sourceEntryId : null,
    createdAt: typeof o.createdAt === "string" ? o.createdAt : nowIso(),
  };
}

function normalizeManifestLink(x: unknown): HealManifestLink | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  if (typeof o.id !== "string" || typeof o.itemId !== "string" || typeof o.reframeId !== "string") {
    return null;
  }
  const target =
    o.target === "obstacle" || o.target === "affirmation" || o.target === "manifesto"
      ? o.target
      : null;
  if (!target || typeof o.lifeAreaId !== "string" || typeof o.targetId !== "string") return null;
  return {
    id: o.id,
    itemId: o.itemId,
    reframeId: o.reframeId,
    lifeAreaId: o.lifeAreaId,
    target,
    targetId: o.targetId,
    text: typeof o.text === "string" ? o.text : "",
    createdAt: typeof o.createdAt === "string" ? o.createdAt : nowIso(),
  };
}

function normalizeCheckin(x: unknown): HealCheckin | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  if (typeof o.id !== "string" || typeof o.itemId !== "string") return null;
  const score = typeof o.score === "number" ? Math.round(o.score) : 0;
  if (score < 1 || score > 10) return null;
  return {
    id: o.id,
    itemId: o.itemId,
    score,
    note: typeof o.note === "string" && o.note.trim() ? o.note : null,
    createdAt: typeof o.createdAt === "string" ? o.createdAt : nowIso(),
  };
}

function normalizeMoodConfirm(x: unknown): HealMoodConfirm | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  if (typeof o.id !== "string" || typeof o.itemId !== "string") return null;
  const score = typeof o.score === "number" ? Math.round(o.score) : 0;
  if (score < 1 || score > 10) return null;
  return {
    id: o.id,
    itemId: o.itemId,
    score,
    createdAt: typeof o.createdAt === "string" ? o.createdAt : nowIso(),
  };
}

function normalizeUpdate(x: unknown): HealUpdate | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  if (typeof o.id !== "string" || typeof o.itemId !== "string" || typeof o.text !== "string") return null;
  return {
    id: o.id,
    itemId: o.itemId,
    text: o.text,
    createdAt: typeof o.createdAt === "string" ? o.createdAt : nowIso(),
  };
}

function normalizeView(x: unknown): HealView | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  if (typeof o.id !== "string" || typeof o.itemId !== "string" || typeof o.text !== "string") return null;
  const side = o.side === "good" ? "good" : o.side === "bad" ? "bad" : null;
  if (!side) return null;
  const source = o.source === "setup" || o.source === "lens" || o.source === "user" ? o.source : "user";
  return {
    id: o.id,
    itemId: o.itemId,
    side,
    text: o.text,
    source,
    lens: typeof o.lens === "string" ? o.lens : null,
    sourceEntryId: typeof o.sourceEntryId === "string" ? o.sourceEntryId : null,
    createdAt: typeof o.createdAt === "string" ? o.createdAt : nowIso(),
  };
}

function normalizeExercise(x: unknown): HealExercise | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  if (typeof o.id !== "string" || typeof o.itemId !== "string" || typeof o.question !== "string") return null;
  const status = o.status === "pool" || o.status === "dismissed" || o.status === "active" ? o.status : "active";
  const source = o.source === "fallback" || o.source === "user" || o.source === "ai" ? o.source : "ai";
  return {
    id: o.id,
    itemId: o.itemId,
    question: o.question,
    status,
    source,
    createdFromUpdateId: typeof o.createdFromUpdateId === "string" ? o.createdFromUpdateId : null,
    answeredEntryId: typeof o.answeredEntryId === "string" ? o.answeredEntryId : null,
    createdAt: typeof o.createdAt === "string" ? o.createdAt : nowIso(),
  };
}

function normalizeDestination(raw: unknown): HealNextStepDestination | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const kind =
    o.kind === "life_area" || o.kind === "tracker_item" || o.kind === "heal_only"
      ? o.kind
      : null;
  if (!kind) return null;
  // Collapse tracker_item → life_area (consciously-heal-steps-tracker-fix-v2).
  if (kind === "tracker_item") {
    const lifeAreaId = typeof o.lifeAreaId === "string" ? o.lifeAreaId : null;
    if (!lifeAreaId) {
      return { kind: "heal_only", lifeAreaId: null, trackerItemId: null };
    }
    return { kind: "life_area", lifeAreaId, trackerItemId: null };
  }
  return {
    kind,
    lifeAreaId: typeof o.lifeAreaId === "string" ? o.lifeAreaId : null,
    trackerItemId: null,
  };
}

function normalizeSmallWin(x: unknown): HealSmallWin | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  if (
    typeof o.id !== "string" ||
    typeof o.itemId !== "string" ||
    typeof o.text !== "string"
  ) {
    return null;
  }
  const at =
    typeof o.at === "string"
      ? o.at
      : typeof o.createdAt === "string"
        ? o.createdAt
        : nowIso();
  return {
    id: o.id,
    itemId: o.itemId,
    text: o.text.trim(),
    at,
    fromActionId: typeof o.fromActionId === "string" ? o.fromActionId : null,
    fromFindingId:
      typeof o.fromFindingId === "string"
        ? o.fromFindingId
        : typeof o.fromActionId === "string"
          ? o.fromActionId
          : null,
    createdAt: typeof o.createdAt === "string" ? o.createdAt : at,
  };
}

function normalizeFindingEntry(x: unknown): HealFindingEntry | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  if (
    typeof o.id !== "string" ||
    typeof o.itemId !== "string" ||
    typeof o.text !== "string"
  ) {
    return null;
  }
  const statusRaw = typeof o.status === "string" ? o.status : "to_try";
  const status: HealFindingStatus =
    statusRaw === "worked" || statusRaw === "didnt_work" ? statusRaw : "to_try";
  return {
    id: o.id,
    itemId: o.itemId,
    text: o.text,
    textOwn: typeof o.textOwn === "string" ? o.textOwn : null,
    summary: typeof o.summary === "string" ? o.summary : null,
    status,
    when: o.when === "this_month" ? "this_month" : "this_week",
    destination: normalizeDestination(o.destination),
    trackerItemId: typeof o.trackerItemId === "string" ? o.trackerItemId : null,
    trackerParentId:
      typeof o.trackerParentId === "string" ? o.trackerParentId : null,
    createdAt: typeof o.createdAt === "string" ? o.createdAt : nowIso(),
    doneAt: typeof o.doneAt === "string" ? o.doneAt : null,
    sortOrder:
      typeof o.sortOrder === "number" && Number.isFinite(o.sortOrder)
        ? o.sortOrder
        : 0,
    pendingCheckIn: o.pendingCheckIn === true,
    feelingIds: Array.isArray(o.feelingIds)
      ? o.feelingIds.filter((id): id is string => typeof id === "string")
      : [],
  };
}

function normalizeHelpThing(x: unknown): HealHelpThing | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  if (
    typeof o.id !== "string" ||
    typeof o.itemId !== "string" ||
    typeof o.text !== "string"
  ) {
    return null;
  }
  return {
    id: o.id,
    itemId: o.itemId,
    text: o.text.trim(),
    feelingIds: Array.isArray(o.feelingIds)
      ? o.feelingIds.filter((id): id is string => typeof id === "string")
      : [],
    createdAt: typeof o.createdAt === "string" ? o.createdAt : nowIso(),
    sortOrder:
      typeof o.sortOrder === "number" && Number.isFinite(o.sortOrder)
        ? o.sortOrder
        : 0,
  };
}

function normalizeHelpTry(x: unknown): HealHelpTry | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  if (
    typeof o.id !== "string" ||
    typeof o.itemId !== "string" ||
    typeof o.thingId !== "string" ||
    typeof o.text !== "string"
  ) {
    return null;
  }
  const statusRaw = typeof o.status === "string" ? o.status : "to_try";
  const status: HealHelpTryStatus =
    statusRaw === "helped" || statusRaw === "didnt_help" ? statusRaw : "to_try";
  const whenRaw = typeof o.when === "string" ? o.when : "none";
  const when: HealHelpTryWhen =
    whenRaw === "this_week" || whenRaw === "this_month" ? whenRaw : "none";
  return {
    id: o.id,
    itemId: o.itemId,
    thingId: o.thingId,
    text: o.text.trim(),
    when,
    status,
    triedAt: typeof o.triedAt === "string" ? o.triedAt : null,
    createdAt: typeof o.createdAt === "string" ? o.createdAt : nowIso(),
    sortOrder:
      typeof o.sortOrder === "number" && Number.isFinite(o.sortOrder)
        ? o.sortOrder
        : 0,
    pendingDidItHelp: o.pendingDidItHelp === true,
  };
}

function normalizeAction(x: unknown): HealAction | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  if (typeof o.id !== "string" || typeof o.itemId !== "string" || typeof o.text !== "string") return null;
  return {
    id: o.id,
    itemId: o.itemId,
    text: o.text,
    textOwn: typeof o.textOwn === "string" ? o.textOwn : null,
    done: o.done === true,
    trackerItemId: typeof o.trackerItemId === "string" ? o.trackerItemId : null,
    createdAt: typeof o.createdAt === "string" ? o.createdAt : nowIso(),
    sortOrder:
      typeof o.sortOrder === "number" && Number.isFinite(o.sortOrder)
        ? o.sortOrder
        : 0,
    doneAt: typeof o.doneAt === "string" ? o.doneAt : null,
    feelAfter:
      typeof o.feelAfter === "number" && Number.isFinite(o.feelAfter)
        ? o.feelAfter
        : null,
    checkinId: typeof o.checkinId === "string" ? o.checkinId : null,
    journalEntryId: typeof o.journalEntryId === "string" ? o.journalEntryId : null,
    trackerParentId:
      typeof o.trackerParentId === "string" ? o.trackerParentId : null,
    when: o.when === "this_month" ? "this_month" : "this_week",
    destination: normalizeDestination(o.destination),
  };
}

function backfillThoughtWording(tb: HealThoughtBehind): HealThoughtBehind {
  const wording = { ...tb.wording };
  let changed = false;
  for (const key of THOUGHT_FIELDS) {
    const val = (tb[key] ?? "").trim();
    if (!val) continue;
    const pair = wording[key];
    if (!pair || (!pair.tidy.trim() && !pair.own.trim())) {
      wording[key] = { tidy: val, own: val };
      changed = true;
    } else if (!pair.tidy.trim() || !pair.own.trim()) {
      wording[key] = {
        tidy: pair.tidy.trim() || pair.own.trim() || val,
        own: pair.own.trim() || pair.tidy.trim() || val,
      };
      changed = true;
    }
  }
  return changed ? { ...tb, wording } : tb;
}

/** Parse "about three years ago" / "since January" into an ISO date when possible. */
export function parseRoughlyWhenToIso(raw: string): string | null {
  const t = raw.trim().toLowerCase();
  if (!t) return null;
  const now = new Date();
  const years = t.match(
    /(?:about|around|roughly)?\s*(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+years?\s+ago/,
  );
  if (years) {
    const map: Record<string, number> = {
      one: 1,
      two: 2,
      three: 3,
      four: 4,
      five: 5,
      six: 6,
      seven: 7,
      eight: 8,
      nine: 9,
      ten: 10,
    };
    const n = map[years[1]!] ?? Number(years[1]);
    if (Number.isFinite(n) && n > 0) {
      const d = new Date(now);
      d.setFullYear(d.getFullYear() - n);
      return d.toISOString();
    }
  }
  const months = t.match(
    /(?:about|around|roughly)?\s*(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+months?\s+ago/,
  );
  if (months) {
    const map: Record<string, number> = {
      one: 1,
      two: 2,
      three: 3,
      four: 4,
      five: 5,
      six: 6,
      seven: 7,
      eight: 8,
      nine: 9,
      ten: 10,
      eleven: 11,
      twelve: 12,
    };
    const n = map[months[1]!] ?? Number(months[1]);
    if (Number.isFinite(n) && n > 0) {
      const d = new Date(now);
      d.setMonth(d.getMonth() - n);
      return d.toISOString();
    }
  }
  const sinceMonth = t.match(
    /since\s+(january|february|march|april|may|june|july|august|september|october|november|december)(?:\s+(\d{4}))?/,
  );
  if (sinceMonth) {
    const monthNames = [
      "january",
      "february",
      "march",
      "april",
      "may",
      "june",
      "july",
      "august",
      "september",
      "october",
      "november",
      "december",
    ];
    const mi = monthNames.indexOf(sinceMonth[1]!);
    const year = sinceMonth[2] ? Number(sinceMonth[2]) : now.getFullYear();
    if (mi >= 0) {
      const d = new Date(year, mi, 1);
      if (d.getTime() > now.getTime()) d.setFullYear(year - 1);
      return d.toISOString();
    }
  }
  return null;
}

function flattenDestToLifeArea(
  dest: HealNextStepDestination | null,
): HealNextStepDestination | null {
  if (!dest) return null;
  if (dest.kind === "heal_only") {
    return { kind: "heal_only", lifeAreaId: null, trackerItemId: null };
  }
  if (dest.kind === "life_area") {
    return {
      kind: "life_area",
      lifeAreaId: dest.lifeAreaId,
      trackerItemId: null,
    };
  }
  // Was: tracker_item (consciously-heal-steps-tracker-fix-v2 → life area).
  if (dest.lifeAreaId) {
    return {
      kind: "life_area",
      lifeAreaId: dest.lifeAreaId,
      trackerItemId: null,
    };
  }
  return { kind: "heal_only", lifeAreaId: null, trackerItemId: null };
}

function deriveFindingStatusFromCheckins(
  store: HealStoreV1,
  itemId: string,
  ideaId: string,
): HealFindingStatus {
  const rows = qualityCheckinsForItem(store, itemId).filter(
    (r) => r.ideaId === ideaId,
  );
  if (!rows.length) return "to_try";
  const anyPositive = rows.some((r) =>
    Object.values(r.answers).some((a) => a === "yes" || a === "a_bit"),
  );
  return anyPositive ? "worked" : "didnt_work";
}

/** One-time: places + open next steps → findingEntries (consciously-heal-finding-again). */
function migrateFindingsFromLegacy(store: HealStoreV1): HealStoreV1 {
  if ((store.findingEntries ?? []).length) return store;
  const findingEntries: HealFindingEntry[] = [];
  let smallWins = [...(store.smallWins ?? [])];
  let sortBase = 0;

  for (const item of store.items) {
    for (const idea of item.fillItIdeas ?? []) {
      const hasCheckins = qualityCheckinsForItem(store, item.id).some(
        (r) => r.ideaId === idea.id,
      );
      let status: HealFindingStatus;
      if (idea.kind === "to_try" && !hasCheckins) status = "to_try";
      else if (!hasCheckins && idea.kind === "already") {
        // Place without answers — treat as worked shell (has been in life).
        status = "worked";
      } else status = deriveFindingStatusFromCheckins(store, item.id, idea.id);
      findingEntries.push({
        id: idea.id,
        itemId: item.id,
        text: idea.text,
        textOwn: idea.textOwn,
        summary: idea.summary,
        status,
        when: "this_week",
        destination: null,
        trackerItemId: null,
        trackerParentId: null,
        createdAt: idea.createdAt,
        doneAt: status === "to_try" ? null : idea.createdAt,
        sortOrder: sortBase++,
        pendingCheckIn: false,
        feelingIds: [],
      });
    }

    for (const action of store.actions.filter((a) => a.itemId === item.id)) {
      if (!action.done) {
        findingEntries.push({
          id: action.id,
          itemId: item.id,
          text: action.text,
          textOwn: action.textOwn,
          summary: null,
          status: "to_try",
          when: action.when,
          destination: action.destination,
          trackerItemId: action.trackerItemId,
          trackerParentId: action.trackerParentId,
          createdAt: action.createdAt,
          doneAt: null,
          sortOrder: action.sortOrder,
          pendingCheckIn: false,
          feelingIds: [],
        });
        continue;
      }
      // Ticked next step with no finding check-in → small win only.
      const hasQc = qualityCheckinsForItem(store, item.id).some(
        (r) => r.ideaId === action.id,
      );
      if (hasQc) {
        const status = deriveFindingStatusFromCheckins(
          store,
          item.id,
          action.id,
        );
        findingEntries.push({
          id: action.id,
          itemId: item.id,
          text: action.text,
          textOwn: action.textOwn,
          summary: null,
          status,
          when: action.when,
          destination: action.destination,
          trackerItemId: action.trackerItemId,
          trackerParentId: action.trackerParentId,
          createdAt: action.createdAt,
          doneAt: action.doneAt,
          sortOrder: action.sortOrder,
          pendingCheckIn: false,
          feelingIds: [],
        });
      } else {
        const already = smallWins.some(
          (w) =>
            w.fromActionId === action.id || w.fromFindingId === action.id,
        );
        if (!already) {
          const at = action.doneAt || action.createdAt;
          smallWins.push({
            id: newHealId("win"),
            itemId: item.id,
            text: (action.textOwn?.trim() || action.text).trim(),
            at,
            fromActionId: action.id,
            fromFindingId: action.id,
            createdAt: at,
          });
        }
      }
    }
  }

  return { ...store, findingEntries, smallWins };
}

/**
 * One-time: findingEntries → helpThings / helpTries
 * (consciously-heal-what-helps).
 */
function migrateWhatHelpsFromFindings(store: HealStoreV1): HealStoreV1 {
  if ((store.helpThings ?? []).length || (store.helpTries ?? []).length) {
    return store;
  }
  const findings = store.findingEntries ?? [];
  if (!findings.length) return { ...store, helpThings: [], helpTries: [] };

  const helpThings: HealHelpThing[] = [];
  const helpTries: HealHelpTry[] = [];
  let smallWins = [...(store.smallWins ?? [])];
  const byItem = new Map<string, HealFindingEntry[]>();
  for (const e of findings) {
    const list = byItem.get(e.itemId) ?? [];
    list.push(e);
    byItem.set(e.itemId, list);
  }

  const overlap = (a: string[], b: string[]) =>
    a.some((id) => b.includes(id));

  for (const [itemId, entries] of byItem) {
    const worked = entries.filter((e) => e.status === "worked");
    const open = entries.filter((e) => e.status === "to_try");
    const failed = entries.filter((e) => e.status === "didnt_work");
    const itemThings: HealHelpThing[] = [];

    for (const e of worked) {
      const thing: HealHelpThing = {
        id: newHealId("help"),
        itemId,
        text: e.text.trim(),
        feelingIds: e.feelingIds ?? [],
        createdAt: e.createdAt,
        sortOrder: itemThings.length,
      };
      itemThings.push(thing);
      helpThings.push(thing);
    }

    const bestThing = (feelingIds: string[]): HealHelpThing | null => {
      if (!itemThings.length) return null;
      const hit = itemThings.find((t) => overlap(t.feelingIds, feelingIds));
      return hit ?? itemThings[0] ?? null;
    };

    for (const e of open) {
      const fit = bestThing(e.feelingIds ?? []);
      if (fit) {
        helpTries.push({
          id: newHealId("htry"),
          itemId,
          thingId: fit.id,
          text: e.text.trim(),
          when:
            e.when === "this_month"
              ? "this_month"
              : e.when === "this_week"
                ? "this_week"
                : "none",
          status: "to_try",
          triedAt: null,
          createdAt: e.createdAt,
          sortOrder: helpTries.filter((t) => t.thingId === fit.id).length,
          pendingDidItHelp: e.pendingCheckIn === true,
        });
      } else {
        // Nothing fits → open becomes a new big thing.
        const thing: HealHelpThing = {
          id: newHealId("help"),
          itemId,
          text: e.text.trim(),
          feelingIds: e.feelingIds ?? [],
          createdAt: e.createdAt,
          sortOrder: itemThings.length,
        };
        itemThings.push(thing);
        helpThings.push(thing);
      }
    }

    for (const e of failed) {
      const fit = bestThing(e.feelingIds ?? []);
      if (fit) {
        helpTries.push({
          id: newHealId("htry"),
          itemId,
          thingId: fit.id,
          text: e.text.trim(),
          when: "none",
          status: "didnt_help",
          triedAt: e.doneAt || e.createdAt,
          createdAt: e.createdAt,
          sortOrder: helpTries.filter((t) => t.thingId === fit.id).length,
          pendingDidItHelp: false,
        });
      } else {
        // Nothing fits → finished becomes a small win.
        const text = e.text.trim();
        if (
          text &&
          !smallWins.some(
            (w) =>
              w.itemId === itemId &&
              w.text.trim().toLowerCase() === text.toLowerCase(),
          )
        ) {
          smallWins.push({
            id: newHealId("win"),
            itemId,
            text,
            at: e.doneAt || e.createdAt,
            fromActionId: null,
            fromFindingId: e.id,
            createdAt: e.createdAt,
          });
        }
      }
    }
  }

  return { ...store, helpThings, helpTries, smallWins };
}

function migrateHealStore(
  store: HealStoreV1,
  opts?: { migrateFindings?: boolean; migrateWhatHelps?: boolean },
): HealStoreV1 {
  let updates = [...store.updates];
  let views = [...store.views];
  const items = store.items.map((item) => {
    let next = item;
    if (next.thoughtBehind) {
      const tb = backfillThoughtWording(next.thoughtBehind);
      if (tb !== next.thoughtBehind) next = { ...next, thoughtBehind: tb };
    }
    const flatDefault = flattenDestToLifeArea(next.nextStepsGoTo);
    if (
      flatDefault &&
      (next.nextStepsGoTo?.kind !== flatDefault.kind ||
        next.nextStepsGoTo?.lifeAreaId !== flatDefault.lifeAreaId ||
        next.nextStepsGoTo?.trackerItemId != null)
    ) {
      next = { ...next, nextStepsGoTo: flatDefault };
    }
    if (item.aboutText.trim() && !updates.some((row) => row.itemId === item.id)) {
      updates.push({
        id: newHealId("update"),
        itemId: item.id,
        text: item.aboutText.trim(),
        createdAt: item.createdAt,
      });
    }
    if (item.seeingText.trim() && !views.some((row) => row.itemId === item.id && row.side === "bad")) {
      views.push({
        id: newHealId("view"),
        itemId: item.id,
        side: "bad",
        text: item.seeingText.trim(),
        source: "setup",
        lens: null,
        sourceEntryId: null,
        createdAt: item.createdAt,
      });
    }
    for (const reframe of store.reframes.filter((row) => row.itemId === item.id)) {
      if (views.some((row) => row.itemId === item.id && row.side === "good" && row.text === reframe.text)) continue;
      views.push({
        id: reframe.id,
        itemId: item.id,
        side: "good",
        text: reframe.text,
        source: "user",
        lens: null,
        sourceEntryId: reframe.sourceEntryId,
        createdAt: reframe.createdAt,
      });
    }
    if (next.sourceObstacleId || next.linkedObstacles.length) return next;
    const link = store.manifestLinks.find((row) => row.itemId === next.id && row.target === "obstacle");
    if (!link?.lifeAreaId || !link.targetId) return next;
    return {
      ...next,
      sourceObstacleId: `${link.lifeAreaId}::${link.targetId}`,
      linkedObstacles: [{ lifeAreaId: link.lifeAreaId, label: link.targetId }],
    };
  });
  let qualityStateHistory = [...(store.qualityStateHistory ?? [])];
  // One-time seed: copy prior auto-derived states so existing items don't reset.
  for (const item of items) {
    for (const q of item.qualities) {
      const has = qualityStateHistory.some(
        (row) => row.itemId === item.id && row.qualityId === q.id,
      );
      if (has) continue;
      const felt = qualityRecentFelt(store, item.id, q.id, 5);
      let state: QualityFeelingState = "not_yet";
      if (felt.length) {
        const yesCount = felt.filter(Boolean).length;
        if (yesCount === 0) state = "not_yet";
        else {
          const most = Math.ceil(felt.length / 2);
          state =
            yesCount >= most && yesCount >= Math.min(3, felt.length)
              ? "back"
              : "coming_back";
        }
      }
      qualityStateHistory.push({
        id: newHealId("qstate"),
        itemId: item.id,
        qualityId: q.id,
        state,
        createdAt: item.setupAt || item.createdAt,
      });
    }
  }
  const itemById = new Map(items.map((i) => [i.id, i] as const));
  const actions = store.actions.map((action) => {
    const flat = flattenDestToLifeArea(action.destination);
    if (!flat) {
      return action.destination == null
        ? action
        : { ...action, destination: null, trackerParentId: null };
    }
    const item = itemById.get(action.itemId);
    const itemDefault = flattenDestToLifeArea(
      item?.nextStepsGoTo ?? null,
    ) ?? { kind: "heal_only" as const, lifeAreaId: null, trackerItemId: null };
    // Drop override when it matches the item default (no → tag).
    if (
      flat.kind === itemDefault.kind &&
      flat.lifeAreaId === itemDefault.lifeAreaId
    ) {
      return {
        ...action,
        destination: null,
        trackerParentId: null,
      };
    }
    if (
      action.destination?.kind === flat.kind &&
      action.destination?.lifeAreaId === flat.lifeAreaId &&
      action.destination?.trackerItemId == null &&
      action.trackerParentId == null
    ) {
      return action;
    }
    return {
      ...action,
      destination: flat,
      trackerParentId: null,
    };
  });
  let next: HealStoreV1 = {
    ...store,
    items,
    actions,
    updates,
    views,
    manifestLinks: [],
    qualityStateHistory,
    practiceDrafts: store.practiceDrafts ?? [],
    moodConfirms: store.moodConfirms ?? [],
    findingEntries: store.findingEntries ?? [],
    helpThings: store.helpThings ?? [],
    helpTries: store.helpTries ?? [],
    smallWins: (store.smallWins ?? []).map((w) => ({
      ...w,
      fromFindingId: w.fromFindingId ?? w.fromActionId ?? null,
    })),
  };
  if (opts?.migrateFindings) {
    next = migrateFindingsFromLegacy(next);
  }
  if (opts?.migrateWhatHelps) {
    next = migrateWhatHelpsFromFindings(next);
  }
  next = backfillFindingFeelingsFromCheckins(next);
  const colored = ensureHealItemColors(next.items);
  if (colored !== next.items) {
    next = { ...next, items: colored };
  }
  next = migrateConcreteSliderLabels(next);
  return next;
}

/**
 * One-shot: rewrite known abstract / old seed slider labels to concrete
 * first-person feelings. Skips items the user edited in Details.
 * (consciously-heal-sliders-create-meditation)
 */
function migrateConcreteSliderLabels(store: HealStoreV1): HealStoreV1 {
  const byOldEnds: Record<
    string,
    { left: string; right: string; mids: [string, string, string] }
  > = {
    "Still hurts a lot||Moved on": {
      left: "I'll never have love like that again",
      right: "Ready to find that kind of love again",
      mids: [
        "I miss them most of the day",
        "Some days I'm fine without them",
        "I can picture loving someone again",
      ],
    },
    "Doubting myself||Trusting myself": {
      left: "I'm just playing at being a maker",
      right: "I trust what I make is enough",
      mids: [
        "I second-guess every price and pitch",
        "Some days I believe my work",
        "I mostly trust myself to show up",
      ],
    },
    "Overwhelmed by it||It has less hold on me": {
      left: "The loss still knocks me flat",
      right: "I can carry him without falling apart",
      mids: [
        "I still reach for the phone for him",
        "Waves come, then I can breathe",
        "Most days it has less hold on me",
      ],
    },
    "Can't forgive myself||Understand why": {
      left: "I ruin the good things",
      right: "I can trust myself with people I love",
      mids: [
        "I still replay what I said",
        "Some days I believe we're okay",
        "I mostly forgive myself for it",
      ],
    },
    "Can’t forgive myself||Understand why": {
      left: "I ruin the good things",
      right: "I can trust myself with people I love",
      mids: [
        "I still replay what I said",
        "Some days I believe we're okay",
        "I mostly forgive myself for it",
      ],
    },
  };

  let changed = false;
  const items = store.items.map((item) => {
    if (item.checkInLabelsEditedByUser) return item;
    const left = item.checkInLeft?.trim() || "";
    const right = item.checkInRight?.trim() || "";
    if (!left || !right) return item;
    const hit = byOldEnds[`${left}||${right}`];
    if (!hit) return item;
    if (
      item.checkInLeft === hit.left &&
      item.checkInRight === hit.right &&
      item.checkInMids?.[0] === hit.mids[0] &&
      item.checkInMids?.[1] === hit.mids[1] &&
      item.checkInMids?.[2] === hit.mids[2]
    ) {
      return item;
    }
    changed = true;
    return {
      ...item,
      checkInLeft: hit.left,
      checkInRight: hit.right,
      checkInMids: hit.mids,
    };
  });
  return changed ? { ...store, items } : store;
}

/**
 * From stored per-thing check-ins, set feelingIds to any Yes / A bit
 * (consciously-heal-simplify-checkins). Only fills empty feelingIds.
 */
function backfillFindingFeelingsFromCheckins(store: HealStoreV1): HealStoreV1 {
  const entries = store.findingEntries ?? [];
  if (!entries.length) return store;
  let changed = false;
  const next = entries.map((e) => {
    if ((e.feelingIds ?? []).length) return e;
    const rows = qualityCheckinsForItem(store, e.itemId).filter(
      (r) => r.ideaId === e.id,
    );
    if (!rows.length) return e;
    const ids = new Set<string>();
    for (const row of rows) {
      for (const [qid, a] of Object.entries(row.answers)) {
        if (a === "yes" || a === "a_bit") ids.add(qid);
      }
    }
    if (!ids.size) return e;
    changed = true;
    return { ...e, feelingIds: [...ids] };
  });
  return changed ? { ...store, findingEntries: next } : store;
}

export function loadHealStore(): HealStoreV1 {
  if (typeof window === "undefined") return emptyStore();
  try {
    const raw = readAccountLocalStorage(LS_KEY);
    if (!raw) return emptyStore();
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (parsed?.v !== 1) return emptyStore();
    const photos: Record<string, string> = {};
    if (parsed.photos && typeof parsed.photos === "object") {
      for (const [k, v] of Object.entries(parsed.photos as Record<string, unknown>)) {
        if (typeof v === "string" && v.startsWith("data:image/")) photos[k] = v;
      }
    }
    const loaded: HealStoreV1 = {
      v: 1,
      items: Array.isArray(parsed.items)
        ? parsed.items.map(normalizeItem).filter((i): i is HealItem => i != null)
        : [],
      entries: Array.isArray(parsed.entries)
        ? parsed.entries
            .map(normalizeEntry)
            .filter((e): e is HealEntry => e != null)
        : [],
      reframes: Array.isArray(parsed.reframes)
        ? parsed.reframes
            .map(normalizeReframe)
            .filter((row): row is HealReframe => row != null)
        : [],
      manifestLinks: Array.isArray(parsed.manifestLinks)
        ? parsed.manifestLinks
            .map(normalizeManifestLink)
            .filter((row): row is HealManifestLink => row != null)
        : [],
      updates: Array.isArray(parsed.updates)
        ? parsed.updates.map(normalizeUpdate).filter((row): row is HealUpdate => row != null)
        : [],
      views: Array.isArray(parsed.views)
        ? parsed.views.map(normalizeView).filter((row): row is HealView => row != null)
        : [],
      exercises: Array.isArray(parsed.exercises)
        ? parsed.exercises.map(normalizeExercise).filter((row): row is HealExercise => row != null)
        : [],
      actions: Array.isArray(parsed.actions)
        ? parsed.actions.map(normalizeAction).filter((row): row is HealAction => row != null)
        : [],
      checkins: Array.isArray(parsed.checkins)
        ? parsed.checkins
            .map(normalizeCheckin)
            .filter((c): c is HealCheckin => c != null)
        : [],
      moodConfirms: Array.isArray(parsed.moodConfirms)
        ? parsed.moodConfirms
            .map(normalizeMoodConfirm)
            .filter((c): c is HealMoodConfirm => c != null)
        : [],
      qualityCheckins: Array.isArray(parsed.qualityCheckins)
        ? parsed.qualityCheckins
            .map(normalizeQualityCheckin)
            .filter((c): c is HealQualityCheckin => c != null)
        : [],
      qualityStateHistory: Array.isArray(parsed.qualityStateHistory)
        ? parsed.qualityStateHistory
            .map(normalizeQualityStateChange)
            .filter((c): c is HealQualityStateChange => c != null)
        : [],
      practiceDrafts: Array.isArray(parsed.practiceDrafts)
        ? parsed.practiceDrafts
            .map(normalizePracticeDraft)
            .filter((d): d is HealPracticeDraft => d != null)
        : [],
      practiceRuns: Array.isArray(parsed.practiceRuns)
        ? parsed.practiceRuns
            .map(normalizePracticeRun)
            .filter((row): row is HealPracticeRun => row != null)
        : [],
      smallWins: Array.isArray(parsed.smallWins)
        ? parsed.smallWins
            .map(normalizeSmallWin)
            .filter((row): row is HealSmallWin => row != null && !!row.text)
        : [],
      findingEntries: Array.isArray(parsed.findingEntries)
        ? parsed.findingEntries
            .map(normalizeFindingEntry)
            .filter((row): row is HealFindingEntry => row != null)
        : [],
      helpThings: Array.isArray(parsed.helpThings)
        ? parsed.helpThings
            .map(normalizeHelpThing)
            .filter((row): row is HealHelpThing => row != null && !!row.text)
        : [],
      helpTries: Array.isArray(parsed.helpTries)
        ? parsed.helpTries
            .map(normalizeHelpTry)
            .filter((row): row is HealHelpTry => row != null && !!row.text)
        : [],
      photos,
      shareWithChat: parsed.shareWithChat === true,
      shareWithInsights: parsed.shareWithInsights === true,
    };
    const needsFindingMigrate = !Array.isArray(parsed.findingEntries);
    const needsWhatHelpsMigrate = !Array.isArray(parsed.helpThings);
    const migrated = migrateHealStore(loaded, {
      migrateFindings: needsFindingMigrate,
      migrateWhatHelps: needsWhatHelpsMigrate,
    });
    // Persist one-off colour assignment / what-helps migrate (even empty arrays).
    if (
      migrated.items.some(
        (item, i) => item.colorId !== loaded.items[i]?.colorId,
      ) ||
      needsWhatHelpsMigrate
    ) {
      try {
        writeAccountLocalStorage(LS_KEY, JSON.stringify(migrated));
      } catch {
        /* ignore */
      }
    }
    return migrated;
  } catch {
    return emptyStore();
  }
}

export function saveHealStore(store: HealStoreV1): void {
  if (typeof window === "undefined") return;
  try {
    writeAccountLocalStorage(LS_KEY, JSON.stringify(store));
  } catch {
    /* quota — drop oldest photos rather than fail the write */
    const slim = { ...store, photos: {} };
    try {
      writeAccountLocalStorage(LS_KEY, JSON.stringify(slim));
    } catch {
      /* ignore */
    }
  }
  window.dispatchEvent(new CustomEvent(EVENT));
}

export function subscribeHealStore(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => onChange();
  window.addEventListener(EVENT, handler);
  window.addEventListener("medimade-session-changed", handler);
  return () => {
    window.removeEventListener(EVENT, handler);
    window.removeEventListener("medimade-session-changed", handler);
  };
}

export function healItemById(store: HealStoreV1, id: string): HealItem | null {
  return store.items.find((item) => item.id === id) ?? null;
}

export function activeHealItems(store: HealStoreV1): HealItem[] {
  return store.items
    .filter((item) => item.status === "active")
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function restedHealItems(store: HealStoreV1): HealItem[] {
  return store.items
    .filter((item) => item.status === "lighter" || item.status === "at_peace")
    .sort((a, b) => (b.restedAt ?? "").localeCompare(a.restedAt ?? ""));
}

export function releasedHealItems(store: HealStoreV1): HealItem[] {
  return store.items
    .filter((item) => item.status === "released")
    .sort((a, b) => (b.restedAt ?? "").localeCompare(a.restedAt ?? ""));
}

/** Resting overview: all done items that are not soft-archived. */
export function restingOverviewHealItems(store: HealStoreV1): HealItem[] {
  return store.items
    .filter(
      (item) =>
        (item.status === "released" ||
          item.status === "at_peace" ||
          item.status === "lighter") &&
        !item.archivedAt,
    )
    .sort((a, b) => (b.restedAt ?? "").localeCompare(a.restedAt ?? ""));
}

/** Soft-archived items (hidden from Resting UI). */
export function archivedHealItems(store: HealStoreV1): HealItem[] {
  return store.items
    .filter(
      (item) =>
        Boolean(item.archivedAt) &&
        (item.status === "released" ||
          item.status === "at_peace" ||
          item.status === "lighter"),
    )
    .sort((a, b) => (b.archivedAt ?? "").localeCompare(a.archivedAt ?? ""));
}

/** @deprecated Prefer restingOverviewHealItems — kept for Resolved route. */
export function resolvedHealItems(store: HealStoreV1): HealItem[] {
  return restingOverviewHealItems(store);
}

export function entriesForItem(store: HealStoreV1, itemId: string): HealEntry[] {
  return store.entries
    .filter((entry) => entry.itemId === itemId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function checkinsForItem(store: HealStoreV1, itemId: string): HealCheckin[] {
  return store.checkins
    .filter((row) => row.itemId === itemId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function latestCheckin(
  store: HealStoreV1,
  itemId: string,
): HealCheckin | null {
  const rows = checkinsForItem(store, itemId);
  return rows[rows.length - 1] ?? null;
}

export function createHealItem(
  store: HealStoreV1,
  input: {
    type: HealType;
    title: string;
    since: string | null;
    aboutText: string;
    seeingText?: string;
    lifeAreaId?: string | null;
    photoDataUrl: string | null;
    journalThemeKey?: string | null;
    /** Carrying-it page (Chat Set it up). */
    sensitive?: boolean;
    /** Hero colour (consciously-heal-item-colours-v2). */
    colorId?: LifeAreaColorId | null;
  },
): HealStoreV1 {
  const createdAt = nowIso();
  const id = newHealId("heal");
  let photoId: string | null = null;
  const photos = { ...store.photos };
  if (input.photoDataUrl) {
    photoId = newHealId("photo");
    photos[photoId] = input.photoDataUrl;
  }
  const title = input.title.trim() || "Untitled";
  const taken = new Set(
    store.items
      .flatMap((x) => [x.urlSlug, ...(x.urlSlugHistory ?? [])])
      .filter((x): x is string => Boolean(x)),
  );
  const urlSlug = uniquifySlug(contentTitleSlug(title), taken);
  const item: HealItem = {
    id,
    type: input.type,
    title,
    urlSlug,
    since: input.since,
    sinceApprox: null,
    kindLabel: null,
    photoId,
    aboutText: input.aboutText.trim(),
    seeingText: input.seeingText?.trim() ?? "",
    angleQuestions: [],
    canDo: null,
    sourceObstacleId: null,
    linkedObstacles: [],
    askedQuestions: [],
    aboutUpdatedAt: createdAt,
    aboutPerspectives: [],
    linkedLifeAreaIds: input.lifeAreaId ? [input.lifeAreaId] : [],
    linkedValueIds: [],
    valuesAction: null,
    status: "active",
    restedAt: null,
    archivedAt: null,
    aiEnabled: false,
    createdAt,
    updatedAt: createdAt,
    journalEntryIds: [],
    meditationBuiltAt: null,
    riskAt: null,
    heavyNudgeDismissedAt: null,
    write15Days: [],
    journalThemeKey: input.journalThemeKey?.trim() || null,
    thoughtBehind: null,
    setupMessages: [],
    setupAt: null,
    setupReopenedAt: null,
    releasedOfferDismissedAt: null,
    lastPracticeResult: null,
    lastPracticeResultAt: null,
    thenAndNowText: null,
    thenAndNowAt: null,
    useOwnWords: false,
    qualities: [],
    whatItMeantText: null,
    whatItMeantTextOwn: null,
    fillItIdeas: [],
    sensitive: input.sensitive === true,
    switchedFromSensitive: false,
    lostFeelings: [],
    nextStepsGoTo: input.lifeAreaId
      ? { kind: "life_area", lifeAreaId: input.lifeAreaId, trackerItemId: null }
      : null,
    hardDayLetterNotNowAt: null,
    restLine: null,
    checkInLeft: null,
    checkInRight: null,
    checkInMids: null,
    colorId:
      normalizeHealItemColorId(input.colorId) ??
      nextHealItemColorId(store.items),
  };
  return { ...store, photos, items: [item, ...store.items] };
}

export function setHealItemSensitive(
  store: HealStoreV1,
  itemId: string,
  sensitive: boolean,
  opts?: { fromUserSwitch?: boolean },
): HealStoreV1 {
  const item = healItemById(store, itemId);
  if (!item) return store;
  // AI / silent upgrade may turn sensitive on; only the user turns it off.
  if (!sensitive && !opts?.fromUserSwitch && item.sensitive) return store;
  return patchHealItem(store, itemId, {
    sensitive,
    switchedFromSensitive:
      !sensitive && item.sensitive
        ? true
        : item.switchedFromSensitive,
  });
}

export function addHealLostFeeling(
  store: HealStoreV1,
  itemId: string,
  text: string,
): HealStoreV1 {
  const item = healItemById(store, itemId);
  const tidy = text.trim();
  if (!item || !tidy) return store;
  const row: HealLostFeeling = {
    id: newHealId("lost"),
    text: tidy,
    createdAt: nowIso(),
  };
  return patchHealItem(store, itemId, {
    lostFeelings: [...(item.lostFeelings ?? []), row],
  });
}

export function patchHealLostFeeling(
  store: HealStoreV1,
  itemId: string,
  lostId: string,
  text: string,
): HealStoreV1 {
  const item = healItemById(store, itemId);
  const tidy = text.trim();
  if (!item || !tidy) return store;
  return patchHealItem(store, itemId, {
    lostFeelings: (item.lostFeelings ?? []).map((row) =>
      row.id === lostId ? { ...row, text: tidy } : row,
    ),
  });
}

export function removeHealLostFeeling(
  store: HealStoreV1,
  itemId: string,
  lostId: string,
): HealStoreV1 {
  const item = healItemById(store, itemId);
  if (!item) return store;
  return patchHealItem(store, itemId, {
    lostFeelings: (item.lostFeelings ?? []).filter((row) => row.id !== lostId),
  });
}

export function deleteHealItem(
  store: HealStoreV1,
  itemId: string,
): HealStoreV1 {
  const item = healItemById(store, itemId);
  const photos = { ...store.photos };
  if (item?.photoId) delete photos[item.photoId];
  return {
    ...store,
    photos,
    items: store.items.filter((row) => row.id !== itemId),
    entries: store.entries.filter((row) => row.itemId !== itemId),
    checkins: store.checkins.filter((row) => row.itemId !== itemId),
    moodConfirms: (store.moodConfirms ?? []).filter(
      (row) => row.itemId !== itemId,
    ),
    qualityCheckins: (store.qualityCheckins ?? []).filter(
      (row) => row.itemId !== itemId,
    ),
    qualityStateHistory: (store.qualityStateHistory ?? []).filter(
      (row) => row.itemId !== itemId,
    ),
    practiceDrafts: (store.practiceDrafts ?? []).filter(
      (row) => row.itemId !== itemId,
    ),
    practiceRuns: (store.practiceRuns ?? []).filter(
      (row) => row.itemId !== itemId,
    ),
    actions: store.actions.filter((row) => row.itemId !== itemId),
    updates: store.updates.filter((row) => row.itemId !== itemId),
    views: store.views.filter((row) => row.itemId !== itemId),
    exercises: store.exercises.filter((row) => row.itemId !== itemId),
    reframes: store.reframes.filter((row) => row.itemId !== itemId),
    manifestLinks: store.manifestLinks.filter((row) => row.itemId !== itemId),
  };
}

export function addHealFillItIdea(
  store: HealStoreV1,
  itemId: string,
  text: string,
  textOwn?: string | null,
  qualityIds: string[] = [],
  kind: "already" | "to_try" = "already",
  summary?: string | null,
): HealStoreV1 {
  const tidy = text.trim();
  if (!tidy) return store;
  const own = textOwn?.trim() || null;
  const idea: HealFillItIdea = {
    id: newHealId("fill"),
    text: tidy,
    textOwn: own && own !== tidy ? own : own,
    summary: summary?.trim() || summarizeFillItText(own || tidy) || null,
    kind,
    qualityIds: [...new Set(qualityIds.filter(Boolean))],
    createdAt: nowIso(),
  };
  return patchHealItem(store, itemId, {
    fillItIdeas: [
      idea,
      ...(store.items.find((i) => i.id === itemId)?.fillItIdeas ?? []),
    ],
  });
}

export function setHealItemQualities(
  store: HealStoreV1,
  itemId: string,
  qualities: HealQuality[],
  whatItMeantText?: string | null,
  whatItMeantTextOwn?: string | null,
): HealStoreV1 {
  const cleaned = qualities
    .map((q) => ({
      id: q.id || newHealId("qual"),
      label: q.label.trim(),
      labelOwn: q.labelOwn?.trim() || null,
    }))
    .filter((q) => q.label)
    .slice(0, 8);
  let next = patchHealItem(store, itemId, {
    qualities: cleaned,
    ...(whatItMeantText !== undefined
      ? { whatItMeantText: whatItMeantText?.trim() || null }
      : {}),
    ...(whatItMeantTextOwn !== undefined
      ? { whatItMeantTextOwn: whatItMeantTextOwn?.trim() || null }
      : {}),
  });
  const history = [...(next.qualityStateHistory ?? [])];
  let changed = false;
  for (const q of cleaned) {
    if (history.some((row) => row.itemId === itemId && row.qualityId === q.id)) {
      continue;
    }
    history.unshift({
      id: newHealId("qstate"),
      itemId,
      qualityId: q.id,
      state: "not_yet",
      createdAt: nowIso(),
    });
    changed = true;
  }
  if (changed) next = { ...next, qualityStateHistory: history };
  return next;
}

export function patchHealFillItIdea(
  store: HealStoreV1,
  itemId: string,
  ideaId: string,
  patch: Partial<
    Pick<HealFillItIdea, "text" | "textOwn" | "summary" | "qualityIds" | "kind">
  >,
): HealStoreV1 {
  const item = store.items.find((i) => i.id === itemId);
  if (!item) return store;
  return patchHealItem(store, itemId, {
    fillItIdeas: item.fillItIdeas.map((idea) =>
      idea.id === ideaId
        ? {
            ...idea,
            ...patch,
            qualityIds: patch.qualityIds
              ? [...new Set(patch.qualityIds.filter(Boolean))]
              : idea.qualityIds,
          }
        : idea,
    ),
  });
}

export function qualityCheckinsForItem(
  store: HealStoreV1,
  itemId: string,
): HealQualityCheckin[] {
  return (store.qualityCheckins ?? [])
    .filter((row) => row.itemId === itemId)
    .slice()
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

/** Last N answers for a quality: true when A bit or Yes. */
export function qualityRecentFelt(
  store: HealStoreV1,
  itemId: string,
  qualityId: string,
  n = 5,
): boolean[] {
  const rows = qualityCheckinsForItem(store, itemId)
    .filter((row) => row.answers[qualityId] != null)
    .slice(0, n);
  return rows.map((row) => {
    const a = row.answers[qualityId];
    return a === "yes" || a === "a_bit";
  });
}

export function addHealQualityCheckin(
  store: HealStoreV1,
  input: {
    itemId: string;
    ideaId?: string | null;
    answers: Record<string, HealQualityAnswer>;
    note?: string | null;
  },
): HealStoreV1 {
  const row: HealQualityCheckin = {
    id: newHealId("qcheck"),
    itemId: input.itemId,
    ideaId: input.ideaId ?? null,
    answers: { ...input.answers },
    note: input.note?.trim() || null,
    createdAt: nowIso(),
  };
  return {
    ...store,
    qualityCheckins: [row, ...(store.qualityCheckins ?? [])],
  };
}

export function qualityLabel(
  item: HealItem,
  quality: HealQuality,
): string {
  if (item.useOwnWords && quality.labelOwn?.trim()) return quality.labelOwn;
  return quality.label;
}

/** Qualities the user has marked Not yet (heal-item-page-v5). */
export function qualitiesNotComeBack(
  store: HealStoreV1,
  item: HealItem,
  _n = 5,
): HealQuality[] {
  return item.qualities.filter(
    (q) => qualityFeelingState(store, item.id, q.id) === "not_yet",
  );
}

/** Latest user-set feeling state (check-ins never change this — heal-item-page-v5). */
export function qualityFeelingState(
  store: HealStoreV1,
  itemId: string,
  qualityId: string,
  _n = 5,
): QualityFeelingState {
  const latest = qualityStateHistoryFor(store, itemId, qualityId)[0];
  return latest?.state ?? "not_yet";
}

export function qualityStateHistoryFor(
  store: HealStoreV1,
  itemId: string,
  qualityId?: string,
): HealQualityStateChange[] {
  return (store.qualityStateHistory ?? [])
    .filter(
      (row) =>
        row.itemId === itemId &&
        (qualityId == null || row.qualityId === qualityId),
    )
    .slice()
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

export function setHealQualityFeelingState(
  store: HealStoreV1,
  itemId: string,
  qualityId: string,
  state: QualityFeelingState,
): HealStoreV1 {
  const current = qualityFeelingState(store, itemId, qualityId);
  if (current === state) return store;
  const row: HealQualityStateChange = {
    id: newHealId("qstate"),
    itemId,
    qualityId,
    state,
    createdAt: nowIso(),
  };
  return {
    ...store,
    qualityStateHistory: [row, ...(store.qualityStateHistory ?? [])],
  };
}

/** Check-ins that answered a given feeling (consciously-heal-edit-checkins). */
export function qualityCheckinCount(
  store: HealStoreV1,
  itemId: string,
  qualityId: string,
): number {
  return qualityCheckinsForItem(store, itemId).filter(
    (row) => row.answers[qualityId] != null,
  ).length;
}

export function addHealQuality(
  store: HealStoreV1,
  itemId: string,
  label: string,
): HealStoreV1 {
  const item = healItemById(store, itemId);
  const tidy = label.trim();
  if (!item || !tidy) return store;
  if (item.qualities.length >= 8) return store;
  const quality: HealQuality = {
    id: newHealId("qual"),
    label: tidy,
    labelOwn: null,
  };
  return setHealItemQualities(store, itemId, [...item.qualities, quality]);
}

export function renameHealQuality(
  store: HealStoreV1,
  itemId: string,
  qualityId: string,
  label: string,
  mode: "same" | "fresh",
): HealStoreV1 {
  const item = healItemById(store, itemId);
  const tidy = label.trim();
  if (!item || !tidy) return store;
  let next = patchHealItem(store, itemId, {
    qualities: item.qualities.map((q) =>
      q.id === qualityId
        ? {
            ...q,
            label: tidy,
            labelOwn: item.useOwnWords ? tidy : null,
          }
        : q,
    ),
  });
  if (mode === "fresh") {
    next = clearHealQualityCheckins(next, itemId, qualityId);
  }
  return next;
}

export function removeHealQuality(
  store: HealStoreV1,
  itemId: string,
  qualityId: string,
): HealStoreV1 {
  const item = healItemById(store, itemId);
  if (!item) return store;
  let next = patchHealItem(store, itemId, {
    qualities: item.qualities.filter((q) => q.id !== qualityId),
  });
  next = clearHealQualityCheckins(next, itemId, qualityId);
  next = {
    ...next,
    qualityStateHistory: (next.qualityStateHistory ?? []).filter(
      (row) => !(row.itemId === itemId && row.qualityId === qualityId),
    ),
  };
  return next;
}

/** Drop check-in answers for one feeling; leave other feelings' answers. */
export function clearHealQualityCheckins(
  store: HealStoreV1,
  itemId: string,
  qualityId: string,
): HealStoreV1 {
  return {
    ...store,
    qualityCheckins: (store.qualityCheckins ?? [])
      .map((row) => {
        if (row.itemId !== itemId || row.answers[qualityId] == null) return row;
        const answers = { ...row.answers };
        delete answers[qualityId];
        return { ...row, answers };
      })
      .filter((row) => Object.keys(row.answers).length > 0 || row.note?.trim()),
  };
}

export function practiceDraftFor(
  store: HealStoreV1,
  itemId: string,
  practiceId: HealGuidedPracticeId,
): HealPracticeDraft | null {
  return (
    (store.practiceDrafts ?? []).find(
      (d) => d.itemId === itemId && d.practiceId === practiceId,
    ) ?? null
  );
}

export function upsertHealPracticeDraft(
  store: HealStoreV1,
  draft: Omit<HealPracticeDraft, "id" | "updatedAt"> & {
    id?: string;
  },
): HealStoreV1 {
  const existing = practiceDraftFor(store, draft.itemId, draft.practiceId);
  const row: HealPracticeDraft = {
    id: existing?.id ?? draft.id ?? newHealId("pdraft"),
    itemId: draft.itemId,
    practiceId: draft.practiceId,
    stepIndex: draft.stepIndex,
    messages: draft.messages ?? [],
    letterText: draft.letterText ?? null,
    answers: draft.answers ?? [],
    updatedAt: nowIso(),
  };
  const rest = (store.practiceDrafts ?? []).filter(
    (d) => !(d.itemId === draft.itemId && d.practiceId === draft.practiceId),
  );
  return { ...store, practiceDrafts: [row, ...rest] };
}

export function clearHealPracticeDraft(
  store: HealStoreV1,
  itemId: string,
  practiceId: HealGuidedPracticeId,
): HealStoreV1 {
  return {
    ...store,
    practiceDrafts: (store.practiceDrafts ?? []).filter(
      (d) => !(d.itemId === itemId && d.practiceId === practiceId),
    ),
  };
}

export function fillItIdeaTried(
  store: HealStoreV1,
  itemId: string,
  ideaId: string,
): boolean {
  return qualityCheckinsForItem(store, itemId).some(
    (row) => row.ideaId === ideaId,
  );
}

export function patchHealItem(
  store: HealStoreV1,
  itemId: string,
  patch: Partial<HealItem>,
): HealStoreV1 {
  const updatedAt = nowIso();
  return {
    ...store,
    items: store.items.map((item) =>
      item.id === itemId ? { ...item, ...patch, id: item.id, updatedAt } : item,
    ),
  };
}

export function setHealItemStatus(
  store: HealStoreV1,
  itemId: string,
  status: HealStatus,
): HealStoreV1 {
  const restedAt = status === "active" ? null : nowIso();
  return patchHealItem(store, itemId, {
    status,
    restedAt,
    ...(status === "active" ? { archivedAt: null } : {}),
  });
}

/** Hide a resting item from the Resting overview. */
export function archiveHealItem(
  store: HealStoreV1,
  itemId: string,
): HealStoreV1 {
  return patchHealItem(store, itemId, { archivedAt: nowIso() });
}

/** Bring an archived item back onto Resting. */
export function unarchiveHealItem(
  store: HealStoreV1,
  itemId: string,
): HealStoreV1 {
  const item = store.items.find((row) => row.id === itemId);
  if (!item) return store;
  const status =
    item.status === "active"
      ? "at_peace"
      : item.status === "released"
        ? "at_peace"
        : item.status;
  return patchHealItem(store, itemId, {
    archivedAt: null,
    status,
    restedAt: item.restedAt || nowIso(),
  });
}

/** Done statuses that belong on Resting when not archived. */
export function isDoneHealStatus(status: HealStatus): boolean {
  return (
    status === "lighter" || status === "at_peace" || status === "released"
  );
}

function emptyThoughtBehind(): HealThoughtBehind {
  return {
    thought: "",
    whatHappened: "",
    broughtUpBy: "",
    whereYouFeelIt: "",
    stopsYouFrom: "",
    whoYouWereThen: "",
    whatYouDidntKnow: "",
    whatYouMiss: "",
    whatYouDont: "",
    whatYouWantToKeep: "",
    whereBeliefFrom: "",
    updatedAt: nowIso(),
    history: {},
    wording: {},
  };
}

/** Preferred wording for a thought field (own vs tidy). */
export function resolveThoughtField(
  tb: HealThoughtBehind | null | undefined,
  key: HealThoughtFieldKey,
  useOwnWords: boolean,
): string {
  if (!tb) return "";
  const pair = tb.wording?.[key];
  if (pair) {
    const preferred = useOwnWords ? pair.own : pair.tidy;
    if (preferred.trim()) return preferred;
    if (pair.tidy.trim()) return pair.tidy;
    if (pair.own.trim()) return pair.own;
  }
  return tb[key] ?? "";
}

export function healActionDisplayText(
  action: HealAction,
  useOwnWords: boolean,
): string {
  if (useOwnWords && action.textOwn?.trim()) return action.textOwn.trim();
  return action.text;
}

const THOUGHT_FIELDS = [
  "thought",
  "whatHappened",
  "broughtUpBy",
  "whereYouFeelIt",
  "stopsYouFrom",
  "whoYouWereThen",
  "whatYouDidntKnow",
  "whatYouMiss",
  "whatYouDont",
  "whatYouWantToKeep",
  "whereBeliefFrom",
] as const;

/** Set/replace thought-behind; keeps prior text in history when a field changes. */
export function setHealThoughtBehind(
  store: HealStoreV1,
  itemId: string,
  thought: Partial<Omit<HealThoughtBehind, "updatedAt" | "history">> & {
    thought: string;
  },
  opts?: { keepHistory?: boolean },
): HealStoreV1 {
  const item = store.items.find((i) => i.id === itemId);
  const prev = item?.thoughtBehind ?? emptyThoughtBehind();
  const keepHistory = opts?.keepHistory !== false;
  const history = { ...prev.history };
  const next: HealThoughtBehind = {
    ...prev,
    thought: thought.thought.trim(),
    wording: thought.wording != null ? thought.wording : prev.wording,
    whatHappened:
      thought.whatHappened != null
        ? thought.whatHappened.trim()
        : prev.whatHappened,
    broughtUpBy:
      thought.broughtUpBy != null
        ? thought.broughtUpBy.trim()
        : prev.broughtUpBy,
    whereYouFeelIt:
      thought.whereYouFeelIt != null
        ? thought.whereYouFeelIt.trim()
        : prev.whereYouFeelIt,
    stopsYouFrom:
      thought.stopsYouFrom != null
        ? thought.stopsYouFrom.trim()
        : prev.stopsYouFrom,
    whoYouWereThen:
      thought.whoYouWereThen != null
        ? thought.whoYouWereThen.trim()
        : prev.whoYouWereThen,
    whatYouDidntKnow:
      thought.whatYouDidntKnow != null
        ? thought.whatYouDidntKnow.trim()
        : prev.whatYouDidntKnow,
    whatYouMiss:
      thought.whatYouMiss != null ? thought.whatYouMiss.trim() : prev.whatYouMiss,
    whatYouDont:
      thought.whatYouDont != null ? thought.whatYouDont.trim() : prev.whatYouDont,
    whatYouWantToKeep:
      thought.whatYouWantToKeep != null
        ? thought.whatYouWantToKeep.trim()
        : prev.whatYouWantToKeep,
    whereBeliefFrom:
      thought.whereBeliefFrom != null
        ? thought.whereBeliefFrom.trim()
        : prev.whereBeliefFrom,
    updatedAt: nowIso(),
    history,
  };
  if (keepHistory && item?.thoughtBehind) {
    for (const key of THOUGHT_FIELDS) {
      const before = prev[key]?.trim() ?? "";
      const after = next[key]?.trim() ?? "";
      if (before && before !== after) {
        history[key] = [...(history[key] ?? []), { text: before, at: prev.updatedAt }];
      }
    }
    next.history = history;
  }
  return patchHealItem(store, itemId, { thoughtBehind: next });
}

export function addHealPracticeRun(
  store: HealStoreV1,
  input: Omit<HealPracticeRun, "id" | "completedAt"> & { completedAt?: string },
): { store: HealStoreV1; run: HealPracticeRun } {
  const run: HealPracticeRun = {
    id: newHealId("prun"),
    itemId: input.itemId,
    practiceId: input.practiceId,
    completedAt: input.completedAt ?? nowIso(),
    resultText: input.resultText.trim(),
    resultLabel: input.resultLabel.trim(),
    checkinBefore: input.checkinBefore,
    checkinAfter: input.checkinAfter,
    messages: input.messages ?? [],
  };
  const next = patchHealItem(
    { ...store, practiceRuns: [run, ...store.practiceRuns] },
    input.itemId,
    {
      lastPracticeResult: run.resultText || null,
      lastPracticeResultAt: run.completedAt,
    },
  );
  return { store: next, run };
}

export function practiceRunsForItem(store: HealStoreV1, itemId: string): HealPracticeRun[] {
  return store.practiceRuns
    .filter((row) => row.itemId === itemId)
    .sort((a, b) => b.completedAt.localeCompare(a.completedAt));
}

export function addHealEntry(
  store: HealStoreV1,
  entry: Omit<
    HealEntry,
    "id" | "createdAt" | "perspectives" | "exerciseId" | "letterTo" | "letterSource"
  > & {
    perspectives?: HealPerspective[];
    exerciseId?: string | null;
    letterTo?: string | null;
    letterSource?: "user" | "ai" | null;
  },
): { store: HealStoreV1; entry: HealEntry } {
  const row: HealEntry = {
    id: newHealId("entry"),
    itemId: entry.itemId,
    kind: entry.kind,
    promptKey: entry.promptKey,
    exerciseId: entry.exerciseId ?? null,
    text: entry.text,
    letterTo: entry.letterTo?.trim() || null,
    letterSource: entry.letterSource ?? null,
    perspectives: entry.perspectives ?? [],
    createdAt: nowIso(),
  };
  return {
    entry: row,
    store: patchHealItem(
      { ...store, entries: [row, ...store.entries] },
      entry.itemId,
      {},
    ),
  };
}

export function patchHealEntry(
  store: HealStoreV1,
  entryId: string,
  patch: Partial<HealEntry>,
): HealStoreV1 {
  return {
    ...store,
    entries: store.entries.map((entry) =>
      entry.id === entryId ? { ...entry, ...patch, id: entry.id } : entry,
    ),
  };
}

export function deleteHealEntry(store: HealStoreV1, entryId: string): HealStoreV1 {
  return { ...store, entries: store.entries.filter((entry) => entry.id !== entryId) };
}

export function addHealCheckin(
  store: HealStoreV1,
  itemId: string,
  score: number,
  note: string | null,
): HealStoreV1 {
  const day = nowIso().slice(0, 10);
  const existing = [...store.checkins]
    .reverse()
    .find((row) => row.itemId === itemId && row.createdAt.slice(0, 10) === day);
  if (existing) {
    return patchHealItem(
      {
        ...store,
        checkins: store.checkins.map((row) =>
          row.id === existing.id
            ? {
                ...row,
                score,
                note: note ?? row.note,
                createdAt: nowIso(),
              }
            : row,
        ),
      },
      itemId,
      {},
    );
  }
  const row: HealCheckin = {
    id: newHealId("checkin"),
    itemId,
    score,
    note,
    createdAt: nowIso(),
  };
  return patchHealItem(
    { ...store, checkins: [...store.checkins, row] },
    itemId,
    {},
  );
}

export function moodConfirmsForItem(
  store: HealStoreV1,
  itemId: string,
): HealMoodConfirm[] {
  return (store.moodConfirms ?? [])
    .filter((row) => row.itemId === itemId)
    .slice()
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
}

/** Latest change or confirmation for the mood slider. */
export function lastMoodTouchAt(
  store: HealStoreV1,
  itemId: string,
): string | null {
  const lastChange = latestCheckin(store, itemId)?.createdAt ?? null;
  const confirms = moodConfirmsForItem(store, itemId);
  const lastConfirm = confirms[confirms.length - 1]?.createdAt ?? null;
  if (!lastChange) return lastConfirm;
  if (!lastConfirm) return lastChange;
  return Date.parse(lastConfirm) > Date.parse(lastChange)
    ? lastConfirm
    : lastChange;
}

export function moodNeedsStillRight(
  store: HealStoreV1,
  itemId: string,
  now = Date.now(),
): boolean {
  // No stale prompt — held value stands until the user moves the slider
  // (consciously-heal-no-stale-journal-links-v2).
  void store;
  void itemId;
  void now;
  return false;
  /* Was: show "Still right?" after 14 days without a change/confirm.
  if (!latestCheckin(store, itemId)) return false;
  const at = lastMoodTouchAt(store, itemId);
  if (!at) return false;
  const days = (now - Date.parse(at)) / 86400000;
  return days > 14;
  */
}

export function confirmHealMood(
  store: HealStoreV1,
  itemId: string,
): HealStoreV1 {
  const held = latestCheckin(store, itemId);
  if (!held) return store;
  const row: HealMoodConfirm = {
    id: newHealId("mconfirm"),
    itemId,
    score: held.score,
    createdAt: nowIso(),
  };
  return {
    ...store,
    moodConfirms: [...(store.moodConfirms ?? []), row],
  };
}

/** Short set-date label: "Set today" or "Set 28 Nov". */
export function moodSetDateLabel(
  iso: string | null | undefined,
  now = new Date(),
): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  if (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  ) {
    return "Set today";
  }
  const day = d.getDate();
  const month = d.toLocaleDateString(undefined, { month: "short" });
  return `Set ${day} ${month}`;
}

export function setHealPhoto(
  store: HealStoreV1,
  itemId: string,
  dataUrl: string | null,
): HealStoreV1 {
  const item = healItemById(store, itemId);
  if (!item) return store;
  const photos = { ...store.photos };
  if (item.photoId) delete photos[item.photoId];
  if (!dataUrl) {
    return patchHealItem({ ...store, photos }, itemId, { photoId: null });
  }
  const photoId = newHealId("photo");
  photos[photoId] = dataUrl;
  return patchHealItem({ ...store, photos }, itemId, { photoId });
}

export function healPhotoUrl(store: HealStoreV1, item: HealItem): string | null {
  if (!item.photoId) return null;
  return store.photos[item.photoId] ?? null;
}

/** Latest score in each of the last 12 weeks, oldest first. Missing weeks are omitted. */
export function weeklyScores(
  store: HealStoreV1,
  itemId: string,
  now = new Date(),
): number[] {
  const rows = checkinsForItem(store, itemId);
  const weekMs = 7 * 24 * 60 * 60 * 1000;
  const buckets = new Map<number, number>();
  for (const row of rows) {
    const t = new Date(row.createdAt).getTime();
    if (Number.isNaN(t)) continue;
    const weeksAgo = Math.floor((now.getTime() - t) / weekMs);
    if (weeksAgo < 0 || weeksAgo > 11) continue;
    buckets.set(11 - weeksAgo, row.score);
  }
  const scores: number[] = [];
  for (let i = 0; i < 12; i += 1) {
    const score = buckets.get(i);
    if (score != null) scores.push(score);
  }
  return scores;
}

export type HealTrend =
  | "much_lighter"
  | "lighter"
  | "same"
  | "heavier";

export function healTrendLabel(trend: HealTrend): string {
  if (trend === "much_lighter") return "Much lighter";
  if (trend === "lighter") return "Lighter than a month ago";
  if (trend === "heavier") return "Heavier than a month ago";
  return "About the same";
}

/** Compare the latest score with the check-in closest to 30 days ago. */
export function healTrend(
  store: HealStoreV1,
  itemId: string,
  now = new Date(),
): HealTrend | null {
  const rows = checkinsForItem(store, itemId);
  if (rows.length < 2) return null;
  const latest = rows[rows.length - 1]!;
  const target = now.getTime() - 30 * 24 * 60 * 60 * 1000;
  let prior: HealCheckin | null = null;
  let best = Infinity;
  for (const row of rows.slice(0, -1)) {
    const delta = Math.abs(new Date(row.createdAt).getTime() - target);
    if (delta < best && delta < 20 * 24 * 60 * 60 * 1000) {
      best = delta;
      prior = row;
    }
  }
  if (!prior) return null;
  const diff = latest.score - prior.score;
  if (diff <= -3) return "much_lighter";
  if (diff <= -1) return "lighter";
  if (diff >= 1) return "heavier";
  return "same";
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function staysHeavy(store: HealStoreV1, itemId: string, now = new Date()): boolean {
  const item = healItemById(store, itemId);
  if (!item || item.status !== "active") return false;
  if (item.heavyNudgeDismissedAt) {
    const dismissed = new Date(item.heavyNudgeDismissedAt).getTime();
    if (now.getTime() - dismissed < 30 * DAY_MS) return false;
  }
  const start = now.getTime() - 42 * DAY_MS;
  const rows = checkinsForItem(store, itemId).filter((row) => {
    const t = new Date(row.createdAt).getTime();
    return t >= start && t <= now.getTime();
  });
  if (rows.length < 4) return false;
  const avg = rows.reduce((sum, row) => sum + row.score, 0) / rows.length;
  return avg >= 8;
}

export function lastHealActivityIso(store: HealStoreV1, itemId: string): string | null {
  const item = healItemById(store, itemId);
  if (!item) return null;
  let latest = item.updatedAt;
  for (const entry of store.entries) {
    if (entry.itemId === itemId && entry.createdAt > latest) latest = entry.createdAt;
  }
  for (const row of store.checkins) {
    if (row.itemId === itemId && row.createdAt > latest) latest = row.createdAt;
  }
  return latest;
}

export function writingChangedSinceMeditation(item: HealItem, store: HealStoreV1): boolean {
  if (!item.meditationBuiltAt) return false;
  if (item.aboutUpdatedAt > item.meditationBuiltAt) return true;
  if (
    store.views.some(
      (row) => row.itemId === item.id && row.side === "good" && row.createdAt > item.meditationBuiltAt!,
    )
  ) {
    return true;
  }
  return store.entries.some(
    (entry) => entry.itemId === item.id && entry.createdAt > item.meditationBuiltAt!,
  );
}

export function reframesForItem(store: HealStoreV1, itemId: string): HealReframe[] {
  return store.reframes
    .filter((row) => row.itemId === itemId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function currentReframe(store: HealStoreV1, itemId: string): HealReframe | null {
  return reframesForItem(store, itemId)[0] ?? null;
}

export function addHealReframe(
  store: HealStoreV1,
  input: { itemId: string; text: string; sourceEntryId: string | null },
): HealStoreV1 {
  const text = input.text.trim();
  if (!text) return store;
  const current = currentReframe(store, input.itemId);
  if (current?.text === text) return store;
  const row: HealReframe = {
    id: newHealId("reframe"),
    itemId: input.itemId,
    text,
    sourceEntryId: input.sourceEntryId,
    createdAt: nowIso(),
  };
  return { ...store, reframes: [row, ...store.reframes] };
}

export function linksForItem(store: HealStoreV1, itemId: string): HealManifestLink[] {
  return store.manifestLinks
    .filter((row) => row.itemId === itemId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function healObstacleKey(lifeAreaId: string, label: string): string {
  return `${lifeAreaId}::${label}`;
}

export function updatesForItem(store: HealStoreV1, itemId: string): HealUpdate[] {
  return store.updates
    .filter((row) => row.itemId === itemId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function viewsForSide(store: HealStoreV1, itemId: string, side: HealViewSide): HealView[] {
  return store.views
    .filter((row) => row.itemId === itemId && row.side === side)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function currentView(store: HealStoreV1, itemId: string, side: HealViewSide): HealView | null {
  return viewsForSide(store, itemId, side)[0] ?? null;
}

export function addHealUpdate(store: HealStoreV1, itemId: string, text: string): HealStoreV1 {
  const trimmed = text.trim();
  if (!trimmed) return store;
  const row: HealUpdate = {
    id: newHealId("update"),
    itemId,
    text: trimmed,
    createdAt: nowIso(),
  };
  return patchHealItem({ ...store, updates: [row, ...store.updates] }, itemId, {
    aboutText: trimmed,
    aboutUpdatedAt: row.createdAt,
  });
}

/** Oldest update is the description written when the item was added. */
export function descriptionForItem(store: HealStoreV1, itemId: string): HealUpdate | null {
  const rows = updatesForItem(store, itemId);
  return rows[rows.length - 1] ?? null;
}

/** Updates added after the description, newest first. */
export function laterUpdatesForItem(store: HealStoreV1, itemId: string): HealUpdate[] {
  const rows = updatesForItem(store, itemId);
  return rows.slice(0, -1);
}

export function patchHealUpdate(store: HealStoreV1, updateId: string, text: string): HealStoreV1 {
  const trimmed = text.trim();
  if (!trimmed) return store;
  const current = store.updates.find((row) => row.id === updateId);
  if (!current || current.text === trimmed) return store;
  const updates = store.updates.map((row) => (row.id === updateId ? { ...row, text: trimmed } : row));
  const next = { ...store, updates };
  const description = descriptionForItem(next, current.itemId);
  if (description?.id === updateId && laterUpdatesForItem(next, current.itemId).length === 0) {
    return patchHealItem(next, current.itemId, { aboutText: trimmed });
  }
  return next;
}

export function deleteHealUpdate(store: HealStoreV1, updateId: string): HealStoreV1 {
  return { ...store, updates: store.updates.filter((row) => row.id !== updateId) };
}

/** Description plus later updates, newest first, capped so AI calls stay short. */
export function healUpdateNarrative(store: HealStoreV1, itemId: string, maxWords = 600): string {
  const description = descriptionForItem(store, itemId);
  if (!description) return "";
  const later = laterUpdatesForItem(store, itemId);
  const body = [
    `Description:\n${description.text}`,
    later.length ? `Updates:\n${later.map((row) => row.text).join("\n\n")}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
  const words = body.trim().split(/\s+/).filter(Boolean);
  return words.slice(0, maxWords).join(" ");
}

export function addHealView(
  store: HealStoreV1,
  input: {
    itemId: string;
    side: HealViewSide;
    text: string;
    source: HealViewSource;
    lens?: string | null;
    sourceEntryId?: string | null;
  },
): HealStoreV1 {
  const text = input.text.trim();
  if (!text) return store;
  const current = currentView(store, input.itemId, input.side);
  if (current?.text === text) return store;
  const row: HealView = {
    id: newHealId("view"),
    itemId: input.itemId,
    side: input.side,
    text,
    source: input.source,
    lens: input.lens ?? null,
    sourceEntryId: input.sourceEntryId ?? null,
    createdAt: nowIso(),
  };
  const seeing = input.side === "bad" ? { seeingText: text } : {};
  return patchHealItem({ ...store, views: [row, ...store.views] }, input.itemId, seeing);
}

export function exercisesForItem(store: HealStoreV1, itemId: string): HealExercise[] {
  return store.exercises
    .filter((row) => row.itemId === itemId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function actionsForItem(store: HealStoreV1, itemId: string): HealAction[] {
  return store.actions
    .filter((row) => row.itemId === itemId)
    .sort((a, b) => {
      if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
      return a.createdAt.localeCompare(b.createdAt);
    });
}

export function addHealExercises(
  store: HealStoreV1,
  rows: Array<Omit<HealExercise, "id" | "createdAt">>,
): HealStoreV1 {
  const createdAt = nowIso();
  const next = rows.map((row) => ({ ...row, id: newHealId("exercise"), createdAt }));
  return { ...store, exercises: [...store.exercises, ...next] };
}

export function patchHealExercise(
  store: HealStoreV1,
  exerciseId: string,
  patch: Partial<HealExercise>,
): HealStoreV1 {
  return {
    ...store,
    exercises: store.exercises.map((row) =>
      row.id === exerciseId ? { ...row, ...patch, id: row.id } : row,
    ),
  };
}

export function addHealAction(
  store: HealStoreV1,
  itemId: string,
  text: string,
  textOwn?: string | null,
): HealStoreV1 {
  const trimmed = text.trim();
  if (!trimmed) return store;
  const siblings = actionsForItem(store, itemId);
  const own = textOwn?.trim() || null;
  const row: HealAction = {
    id: newHealId("action"),
    itemId,
    text: trimmed,
    textOwn: own && own !== trimmed ? own : own,
    done: false,
    trackerItemId: null,
    createdAt: nowIso(),
    sortOrder: siblings.length
      ? Math.max(...siblings.map((s) => s.sortOrder)) + 1
      : 0,
    doneAt: null,
    feelAfter: null,
    checkinId: null,
    journalEntryId: null,
    trackerParentId: siblings[0]?.trackerParentId ?? null,
    when: "this_week",
    destination: null,
  };
  return { ...store, actions: [...store.actions, row] };
}

/** Tick / untick a next step (consciously-heal-journal-steps). */
export function toggleHealActionDone(
  store: HealStoreV1,
  actionId: string,
): HealStoreV1 {
  const action = store.actions.find((a) => a.id === actionId);
  if (!action) return store;
  if (action.done) {
    let next = patchHealAction(store, actionId, {
      done: false,
      doneAt: null,
      feelAfter: null,
      checkinId: null,
    });
    next = removeSmallWinForAction(next, actionId);
    return next;
  }
  const doneAt = nowIso();
  let next = patchHealAction(store, actionId, {
    done: true,
    doneAt,
  });
  next = upsertSmallWinFromAction(next, actionId, doneAt);
  return next;
}

/** Remove all ticked next steps for an item. */
export function clearDoneHealActions(
  store: HealStoreV1,
  itemId: string,
): HealStoreV1 {
  const doneIds = new Set(
    store.actions
      .filter((row) => row.itemId === itemId && row.done)
      .map((row) => row.id),
  );
  return {
    ...store,
    actions: store.actions.filter(
      (row) => !(row.itemId === itemId && row.done),
    ),
    smallWins: (store.smallWins ?? []).filter(
      (w) => !(w.fromActionId && doneIds.has(w.fromActionId)),
    ),
  };
}

/** Tracker item ids that belonged to done steps about to be cleared. */
export function doneHealActionTrackerIds(
  store: HealStoreV1,
  itemId: string,
): string[] {
  return store.actions
    .filter((row) => row.itemId === itemId && row.done && row.trackerItemId)
    .map((row) => row.trackerItemId!)
    .filter(Boolean);
}

export function addHealActions(
  store: HealStoreV1,
  itemId: string,
  texts: Array<string | { tidy: string; own?: string }>,
): HealStoreV1 {
  let next = store;
  for (const row of texts) {
    if (typeof row === "string") {
      next = addHealAction(next, itemId, row);
    } else {
      next = addHealAction(next, itemId, row.tidy, row.own ?? row.tidy);
    }
  }
  return next;
}

export function deleteHealAction(store: HealStoreV1, actionId: string): HealStoreV1 {
  return {
    ...store,
    actions: store.actions.filter((row) => row.id !== actionId),
    smallWins: (store.smallWins ?? []).filter((w) => w.fromActionId !== actionId),
  };
}

export function reorderHealActions(
  store: HealStoreV1,
  itemId: string,
  orderedIds: string[],
): HealStoreV1 {
  const rank = new Map(orderedIds.map((id, i) => [id, i]));
  return {
    ...store,
    actions: store.actions.map((row) => {
      if (row.itemId !== itemId) return row;
      const sortOrder = rank.get(row.id);
      return sortOrder == null ? row : { ...row, sortOrder };
    }),
  };
}

export function patchHealAction(
  store: HealStoreV1,
  actionId: string,
  patch: Partial<HealAction>,
): HealStoreV1 {
  let next: HealStoreV1 = {
    ...store,
    actions: store.actions.map((row) =>
      row.id === actionId ? { ...row, ...patch, id: row.id } : row,
    ),
  };
  if (typeof patch.text === "string") {
    next = {
      ...next,
      smallWins: (next.smallWins ?? []).map((w) =>
        w.fromActionId === actionId ? { ...w, text: patch.text!.trim() } : w,
      ),
    };
  }
  return next;
}

/** Mark a next step done and attach check-in metadata. */
export function completeHealNextStep(
  store: HealStoreV1,
  actionId: string,
  score: number,
  note: string | null,
): { store: HealStoreV1; checkinId: string | null } {
  const action = store.actions.find((a) => a.id === actionId);
  if (!action) return { store, checkinId: null };
  let next = addHealCheckin(store, action.itemId, score, note);
  const checkin = [...next.checkins]
    .reverse()
    .find((c) => c.itemId === action.itemId);
  const checkinId = checkin?.id ?? null;
  const doneAt = nowIso();
  next = patchHealAction(next, actionId, {
    done: true,
    doneAt,
    feelAfter: score,
    checkinId,
  });
  next = upsertSmallWinFromAction(next, actionId, doneAt);
  return { store: next, checkinId };
}

export function smallWinsForItem(
  store: HealStoreV1,
  itemId: string,
): HealSmallWin[] {
  return (store.smallWins ?? [])
    .filter((w) => w.itemId === itemId)
    .slice()
    .sort((a, b) => b.at.localeCompare(a.at) || b.createdAt.localeCompare(a.createdAt));
}

export function smallWinsThisMonth(
  store: HealStoreV1,
  itemId: string,
  now = new Date(),
): HealSmallWin[] {
  const y = now.getFullYear();
  const m = now.getMonth();
  return smallWinsForItem(store, itemId).filter((w) => {
    const d = new Date(w.at);
    return d.getFullYear() === y && d.getMonth() === m;
  });
}

export function findingEntriesForItem(
  store: HealStoreV1,
  itemId: string,
): HealFindingEntry[] {
  return (store.findingEntries ?? [])
    .filter((e) => e.itemId === itemId)
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt));
}

export function findingEntryById(
  store: HealStoreV1,
  entryId: string,
): HealFindingEntry | null {
  return (store.findingEntries ?? []).find((e) => e.id === entryId) ?? null;
}

export function findingDisplayText(
  entry: HealFindingEntry,
  useOwnWords: boolean,
): string {
  if (useOwnWords && entry.textOwn?.trim()) return entry.textOwn.trim();
  return entry.summary?.trim() || entry.text;
}

export function addHealFindingEntry(
  store: HealStoreV1,
  itemId: string,
  input: {
    text: string;
    when?: HealNextStepWhen;
    destination?: HealNextStepDestination | null;
    status?: HealFindingStatus;
    feelingIds?: string[];
    createdAt?: string;
  },
): HealStoreV1 {
  const tidy = input.text.trim();
  if (!tidy) return store;
  const siblings = findingEntriesForItem(store, itemId);
  const status = input.status ?? "to_try";
  const at = input.createdAt?.trim() || nowIso();
  const entry: HealFindingEntry = {
    id: newHealId("find"),
    itemId,
    text: tidy,
    textOwn: null,
    summary: null,
    status,
    when: input.when ?? "this_week",
    destination: input.destination ?? null,
    trackerItemId: null,
    trackerParentId: null,
    createdAt: at,
    doneAt: status === "to_try" ? null : at,
    sortOrder: siblings.length
      ? Math.max(...siblings.map((s) => s.sortOrder)) + 1
      : 0,
    pendingCheckIn: false,
    feelingIds: input.feelingIds?.filter(Boolean) ?? [],
  };
  return {
    ...store,
    findingEntries: [...(store.findingEntries ?? []), entry],
  };
}

export function patchHealFindingEntry(
  store: HealStoreV1,
  entryId: string,
  patch: Partial<
    Pick<
      HealFindingEntry,
      | "text"
      | "textOwn"
      | "summary"
      | "status"
      | "when"
      | "destination"
      | "trackerItemId"
      | "trackerParentId"
      | "doneAt"
      | "pendingCheckIn"
      | "sortOrder"
      | "feelingIds"
    >
  >,
): HealStoreV1 {
  return {
    ...store,
    findingEntries: (store.findingEntries ?? []).map((e) =>
      e.id === entryId ? { ...e, ...patch } : e,
    ),
  };
}

export function deleteHealFindingEntry(
  store: HealStoreV1,
  entryId: string,
): HealStoreV1 {
  return {
    ...store,
    findingEntries: (store.findingEntries ?? []).filter((e) => e.id !== entryId),
    qualityCheckins: (store.qualityCheckins ?? []).filter(
      (r) => r.ideaId !== entryId,
    ),
    smallWins: (store.smallWins ?? []).filter(
      (w) => w.fromFindingId !== entryId && w.fromActionId !== entryId,
    ),
  };
}

function upsertSmallWinFromFinding(
  store: HealStoreV1,
  entryId: string,
  at: string,
): HealStoreV1 {
  const entry = findingEntryById(store, entryId);
  if (!entry) return store;
  const text = (entry.textOwn?.trim() || entry.text).trim();
  if (!text) return store;
  const existing = (store.smallWins ?? []).find(
    (w) => w.fromFindingId === entryId || w.fromActionId === entryId,
  );
  if (existing) {
    return {
      ...store,
      smallWins: (store.smallWins ?? []).map((w) =>
        w.id === existing.id ? { ...w, text, at, fromFindingId: entryId } : w,
      ),
    };
  }
  const win: HealSmallWin = {
    id: newHealId("win"),
    itemId: entry.itemId,
    text,
    at,
    fromActionId: null,
    fromFindingId: entryId,
    createdAt: nowIso(),
  };
  return { ...store, smallWins: [...(store.smallWins ?? []), win] };
}

/**
 * Tick a To try entry. Leaves pendingCheckIn for "Did it help?"
 * (consciously-heal-simplify-checkins). Counts as a small win.
 */
export function tickHealFindingEntry(
  store: HealStoreV1,
  entryId: string,
): HealStoreV1 {
  const entry = findingEntryById(store, entryId);
  if (!entry || entry.status !== "to_try") return store;
  const at = nowIso();
  let next = patchHealFindingEntry(store, entryId, {
    pendingCheckIn: true,
    doneAt: at,
  });
  next = upsertSmallWinFromFinding(next, entryId, at);
  return next;
}

/**
 * Yes / No after ticking (consciously-heal-simplify-checkins).
 * Yes → Worked + keep pending for feelings chips.
 * No → Didn't work.
 */
export function answerHealFindingHelped(
  store: HealStoreV1,
  entryId: string,
  helped: boolean,
): HealStoreV1 {
  const entry = findingEntryById(store, entryId);
  if (!entry) return store;
  const at = entry.doneAt || nowIso();
  let next = patchHealFindingEntry(store, entryId, {
    status: helped ? "worked" : "didnt_work",
    pendingCheckIn: helped,
    doneAt: at,
  });
  next = upsertSmallWinFromFinding(next, entryId, at);
  return next;
}

/** Save which feelings a Worked entry gives; clear pending. */
export function saveHealFindingFeelings(
  store: HealStoreV1,
  entryId: string,
  feelingIds: string[],
): HealStoreV1 {
  return patchHealFindingEntry(store, entryId, {
    feelingIds: feelingIds.filter(Boolean),
    pendingCheckIn: false,
  });
}

/** Skip feelings chips after Yes — keep Worked, clear pending. */
export function skipHealFindingFeelings(
  store: HealStoreV1,
  entryId: string,
): HealStoreV1 {
  return patchHealFindingEntry(store, entryId, { pendingCheckIn: false });
}

/** @deprecated simplify-checkins — removed from UI; kept for older call sites. */
export function skipHealFindingCheckIn(
  store: HealStoreV1,
  entryId: string,
): HealStoreV1 {
  /* Was: remove the entry after Skip on the feelings check-in panel. */
  return skipHealFindingFeelings(store, entryId);
}

/** @deprecated simplify-checkins — use answerHealFindingHelped + saveHealFindingFeelings. */
export function completeHealFindingCheckIn(
  store: HealStoreV1,
  entryId: string,
  answers: Record<string, HealQualityAnswer>,
  note?: string | null,
): HealStoreV1 {
  const entry = findingEntryById(store, entryId);
  if (!entry) return store;
  const anyPositive = Object.values(answers).some(
    (a) => a === "yes" || a === "a_bit",
  );
  const feelingIds = Object.entries(answers)
    .filter(([, a]) => a === "yes" || a === "a_bit")
    .map(([id]) => id);
  const at = entry.doneAt || nowIso();
  /* Was: also write a qualityCheckin row. Keep writing for data continuity. */
  let next = addHealQualityCheckin(store, {
    itemId: entry.itemId,
    ideaId: entryId,
    answers,
    note,
  });
  next = patchHealFindingEntry(next, entryId, {
    status: anyPositive ? "worked" : "didnt_work",
    pendingCheckIn: false,
    doneAt: at,
    feelingIds: anyPositive ? feelingIds : entry.feelingIds,
  });
  next = upsertSmallWinFromFinding(next, entryId, at);
  return next;
}

/** Labels for feelings this entry gives (feelingIds, else legacy check-in). */
export function findingBroughtBackLabels(
  store: HealStoreV1,
  item: HealItem,
  entryId: string,
): { labels: string[]; at: string | null } {
  const entry = findingEntryById(store, entryId);
  if (entry?.feelingIds?.length) {
    const labels = item.qualities
      .filter((q) => entry.feelingIds.includes(q.id))
      .map((q) => qualityLabel(item, q));
    return { labels, at: entry.doneAt || entry.createdAt };
  }
  /* Was: only from latest quality check-in Yes/A bit. */
  const row = qualityCheckinsForItem(store, item.id).find(
    (r) => r.ideaId === entryId,
  );
  if (!row) return { labels: [], at: entry?.doneAt ?? null };
  const labels = item.qualities
    .filter((q) => {
      const a = row.answers[q.id];
      return a === "yes" || a === "a_bit";
    })
    .map((q) => qualityLabel(item, q));
  return { labels, at: row.createdAt };
}

/** True when the mood slider head should look unfilled (>3 days since set). */
export function moodSliderHeadHollow(
  lastSetAt: string | null | undefined,
  now = Date.now(),
): boolean {
  if (!lastSetAt) return true;
  const t = Date.parse(lastSetAt);
  if (!Number.isFinite(t)) return true;
  return now - t > 3 * 86400000;
}

/**
 * Caption under compact mood: "Set …" for 3 days, then "No change since …"
 * (consciously-heal-simplify-checkins).
 */
export function moodHoldCaption(
  iso: string | null | undefined,
  now = new Date(),
): string | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  if (now.getTime() - t > 3 * 86400000) {
    const d = new Date(iso);
    const day = d.getDate();
    const month = d.toLocaleDateString(undefined, { month: "short" });
    return `No change since ${day} ${month}`;
  }
  return moodSetDateLabel(iso, now);
}

export function addHealSmallWin(
  store: HealStoreV1,
  itemId: string,
  text: string,
  at: string,
): { store: HealStoreV1; win: HealSmallWin } {
  const win: HealSmallWin = {
    id: newHealId("win"),
    itemId,
    text: text.trim(),
    at,
    fromActionId: null,
    fromFindingId: null,
    createdAt: nowIso(),
  };
  return {
    store: { ...store, smallWins: [...(store.smallWins ?? []), win] },
    win,
  };
}

export function patchHealSmallWin(
  store: HealStoreV1,
  winId: string,
  patch: Partial<Pick<HealSmallWin, "text" | "at">>,
): HealStoreV1 {
  return {
    ...store,
    smallWins: (store.smallWins ?? []).map((w) =>
      w.id === winId
        ? {
            ...w,
            ...patch,
            text: patch.text != null ? patch.text.trim() : w.text,
            id: w.id,
          }
        : w,
    ),
  };
}

export function deleteHealSmallWin(
  store: HealStoreV1,
  winId: string,
): HealStoreV1 {
  return {
    ...store,
    smallWins: (store.smallWins ?? []).filter((w) => w.id !== winId),
  };
}

function removeSmallWinForAction(
  store: HealStoreV1,
  actionId: string,
): HealStoreV1 {
  return {
    ...store,
    smallWins: (store.smallWins ?? []).filter(
      (w) => w.fromActionId !== actionId,
    ),
  };
}

function upsertSmallWinFromAction(
  store: HealStoreV1,
  actionId: string,
  at: string,
): HealStoreV1 {
  const action = store.actions.find((a) => a.id === actionId);
  if (!action) return store;
  const text = (action.textOwn?.trim() || action.text).trim();
  if (!text) return store;
  const existing = (store.smallWins ?? []).find(
    (w) => w.fromActionId === actionId,
  );
  if (existing) {
    return {
      ...store,
      smallWins: (store.smallWins ?? []).map((w) =>
        w.id === existing.id ? { ...w, text, at } : w,
      ),
    };
  }
  const win: HealSmallWin = {
    id: newHealId("win"),
    itemId: action.itemId,
    text,
    at,
    fromActionId: actionId,
    fromFindingId: actionId,
    createdAt: nowIso(),
  };
  return { ...store, smallWins: [...(store.smallWins ?? []), win] };
}

export function healItemForObstacle(
  store: HealStoreV1,
  lifeAreaId: string,
  label: string,
): HealItem | null {
  const needle = { lifeAreaId, label };
  return store.items.find((item) => item.linkedObstacles.some((link) => sameObstacle(link, needle))) ?? null;
}

function withoutObstacle(item: HealItem, lifeAreaId: string, label: string): HealItem {
  const needle = { lifeAreaId, label };
  const linkedObstacles = item.linkedObstacles.filter((link) => !sameObstacle(link, needle));
  if (linkedObstacles.length === item.linkedObstacles.length) return item;
  const source = obstacleKeyParts(item.sourceObstacleId);
  const sourceObstacleId = source && sameObstacle(source, needle)
    ? linkedObstacles[0]
      ? healObstacleKey(linkedObstacles[0].lifeAreaId, linkedObstacles[0].label)
      : null
    : item.sourceObstacleId;
  return { ...item, linkedObstacles, sourceObstacleId };
}

/** Attach this obstacle to one item. A previous item for the same obstacle loses it. */
export function linkObstacleToItem(
  store: HealStoreV1,
  itemId: string,
  lifeAreaId: string,
  label: string,
): HealStoreV1 {
  const trimmed = label.trim();
  if (!trimmed) return store;
  const items = store.items.map((item) => {
    const cleared = withoutObstacle(item, lifeAreaId, trimmed);
    if (item.id !== itemId) return cleared;
    return {
      ...cleared,
      linkedObstacles: [...cleared.linkedObstacles, { lifeAreaId, label: trimmed }],
      sourceObstacleId: cleared.sourceObstacleId ?? healObstacleKey(lifeAreaId, trimmed),
      updatedAt: nowIso(),
    };
  });
  return { ...store, items };
}

export function unlinkObstacle(store: HealStoreV1, lifeAreaId: string, label: string): HealStoreV1 {
  const items = store.items.map((item) => withoutObstacle(item, lifeAreaId, label.trim()));
  return { ...store, items };
}

/** Drop links whose labels are no longer on this life area. The Heal item stays. */
export function pruneObstacleLinks(store: HealStoreV1, lifeAreaId: string, keep: Iterable<string>): HealStoreV1 {
  const kept = new Set([...keep].map((label) => label.trim()).filter(Boolean));
  let changed = false;
  const items = store.items.map((item) => {
    const drop = item.linkedObstacles.filter((link) => link.lifeAreaId === lifeAreaId && !kept.has(link.label));
    if (!drop.length) return item;
    changed = true;
    return drop.reduce((row, link) => withoutObstacle(row, link.lifeAreaId, link.label), item);
  });
  return changed ? { ...store, items } : store;
}

export const FALLBACK_EXERCISES = [
  "What do you keep telling yourself about this?",
  "What would you say to a friend who told you the same thing?",
  "What part of this was in your control, and what wasn't?",
  "If you had a part in it, what would it take to forgive yourself for it?",
  "What has this taught you that you'd want to keep?",
  "What would accepting this look like on an ordinary day?",
];

export function fallbackExerciseQuestions(canDo: HealCanDo | null): string[] {
  const rows = [...FALLBACK_EXERCISES];
  if (canDo === "yes") {
    rows.splice(1, 0, "What's one small thing you could do about this in the next week?");
  }
  return rows;
}

export function healRelative(iso: string): string {
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return "";
  const days = Math.round((Date.now() - then) / (24 * 60 * 60 * 1000));
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 14) return `${days} days ago`;
  return formatHealDate(iso);
}

export function healItemsForLifeArea(store: HealStoreV1, lifeAreaId: string): HealItem[] {
  return store.items.filter(
    (item) =>
      item.linkedLifeAreaIds.includes(lifeAreaId) &&
      Boolean(item.valuesAction?.trim()),
  );
}

export function formatHealDate(iso: string | null, withYear = false): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    ...(withYear || !sameYear ? { year: "numeric" } : {}),
  });
}

export function formatHealMonth(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-GB", { month: "long", year: "numeric" });
}

/* ─── What helps (consciously-heal-what-helps) ─── */

export function helpThingsForItem(
  store: HealStoreV1,
  itemId: string,
): HealHelpThing[] {
  return (store.helpThings ?? [])
    .filter((t) => t.itemId === itemId)
    .slice()
    .sort(
      (a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt),
    );
}

export function helpThingById(
  store: HealStoreV1,
  thingId: string,
): HealHelpThing | null {
  return (store.helpThings ?? []).find((t) => t.id === thingId) ?? null;
}

export function helpTriesForThing(
  store: HealStoreV1,
  thingId: string,
): HealHelpTry[] {
  return (store.helpTries ?? [])
    .filter((t) => t.thingId === thingId)
    .slice()
    .sort(
      (a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt),
    );
}

export function helpTryById(
  store: HealStoreV1,
  tryId: string,
): HealHelpTry | null {
  return (store.helpTries ?? []).find((t) => t.id === tryId) ?? null;
}

export function addHealHelpThing(
  store: HealStoreV1,
  itemId: string,
  input: { text: string; feelingIds?: string[]; createdAt?: string },
): HealStoreV1 {
  const text = input.text.trim();
  if (!text) return store;
  const siblings = helpThingsForItem(store, itemId);
  const thing: HealHelpThing = {
    id: newHealId("help"),
    itemId,
    text,
    feelingIds: input.feelingIds?.filter(Boolean) ?? [],
    createdAt: input.createdAt?.trim() || nowIso(),
    sortOrder: siblings.length
      ? Math.max(...siblings.map((s) => s.sortOrder)) + 1
      : 0,
  };
  return { ...store, helpThings: [...(store.helpThings ?? []), thing] };
}

export function patchHealHelpThing(
  store: HealStoreV1,
  thingId: string,
  patch: Partial<Pick<HealHelpThing, "text" | "feelingIds" | "sortOrder">>,
): HealStoreV1 {
  return {
    ...store,
    helpThings: (store.helpThings ?? []).map((t) =>
      t.id === thingId ? { ...t, ...patch } : t,
    ),
  };
}

export function deleteHealHelpThing(
  store: HealStoreV1,
  thingId: string,
): HealStoreV1 {
  return {
    ...store,
    helpThings: (store.helpThings ?? []).filter((t) => t.id !== thingId),
    helpTries: (store.helpTries ?? []).filter((t) => t.thingId !== thingId),
  };
}

export function addHealHelpTry(
  store: HealStoreV1,
  input: {
    itemId: string;
    thingId: string;
    text: string;
    when?: HealHelpTryWhen;
    createdAt?: string;
  },
): HealStoreV1 {
  const text = input.text.trim();
  if (!text) return store;
  const siblings = helpTriesForThing(store, input.thingId);
  const row: HealHelpTry = {
    id: newHealId("htry"),
    itemId: input.itemId,
    thingId: input.thingId,
    text,
    when: input.when ?? "none",
    status: "to_try",
    triedAt: null,
    createdAt: input.createdAt?.trim() || nowIso(),
    sortOrder: siblings.length
      ? Math.max(...siblings.map((s) => s.sortOrder)) + 1
      : 0,
    pendingDidItHelp: false,
  };
  return { ...store, helpTries: [...(store.helpTries ?? []), row] };
}

export function patchHealHelpTry(
  store: HealStoreV1,
  tryId: string,
  patch: Partial<
    Pick<
      HealHelpTry,
      | "text"
      | "when"
      | "status"
      | "triedAt"
      | "sortOrder"
      | "pendingDidItHelp"
    >
  >,
): HealStoreV1 {
  return {
    ...store,
    helpTries: (store.helpTries ?? []).map((t) =>
      t.id === tryId ? { ...t, ...patch } : t,
    ),
  };
}

export function deleteHealHelpTry(
  store: HealStoreV1,
  tryId: string,
): HealStoreV1 {
  return {
    ...store,
    helpTries: (store.helpTries ?? []).filter((t) => t.id !== tryId),
  };
}

/** Tick a to-try — opens inline "Did it help?" and drafts a small win. */
export function tickHealHelpTry(
  store: HealStoreV1,
  tryId: string,
): HealStoreV1 {
  const row = helpTryById(store, tryId);
  if (!row || row.status !== "to_try") return store;
  const at = nowIso();
  let next = patchHealHelpTry(store, tryId, {
    pendingDidItHelp: true,
    triedAt: at,
  });
  // Draft win now; Yes/No both keep it (pack: either way → small wins).
  const exists = (next.smallWins ?? []).some(
    (w) => w.fromFindingId === tryId || (w.text === row.text && w.itemId === row.itemId),
  );
  if (!exists) {
    next = {
      ...next,
      smallWins: [
        ...(next.smallWins ?? []),
        {
          id: newHealId("win"),
          itemId: row.itemId,
          text: row.text,
          at,
          fromActionId: null,
          fromFindingId: tryId,
          createdAt: at,
        },
      ],
    };
  }
  return next;
}

/** Yes / No after ticking a to-try. */
export function answerHealHelpTry(
  store: HealStoreV1,
  tryId: string,
  helped: boolean,
): HealStoreV1 {
  const row = helpTryById(store, tryId);
  if (!row) return store;
  const at = row.triedAt || nowIso();
  let next = patchHealHelpTry(store, tryId, {
    status: helped ? "helped" : "didnt_help",
    pendingDidItHelp: false,
    triedAt: at,
  });
  const exists = (next.smallWins ?? []).some(
    (w) => w.fromFindingId === tryId || (w.text === row.text && w.itemId === row.itemId),
  );
  if (!exists) {
    next = {
      ...next,
      smallWins: [
        ...(next.smallWins ?? []),
        {
          id: newHealId("win"),
          itemId: row.itemId,
          text: row.text,
          at,
          fromActionId: null,
          fromFindingId: tryId,
          createdAt: at,
        },
      ],
    };
  }
  return next;
}

export function helpTryWhenLabel(when: HealHelpTryWhen): string {
  if (when === "this_week") return "This week";
  if (when === "this_month") return "This month";
  return "";
}
