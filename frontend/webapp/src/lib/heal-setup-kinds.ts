/**
 * Heal setup kinds: progress pieces + daily check-in labels
 * (consciously-heal-setup-update-v4).
 */

import type { HealType } from "@/lib/heal-store";

/** Product-facing setup kind (maps onto HealType). */
export type HealSetupKind =
  | "regret"
  | "breakup"
  | "loss"
  | "self_doubt"
  | "other";

export type HealSetupPieceKey =
  | "whatHappened"
  | "howYouFeel"
  | "whenItHits"
  | "whatItStops"
  | "whoYouWereThen"
  // Was setup piece; now Then-and-now practice only (heal-qualities).
  | "whatYouDidntKnow"
  | "whatItMeant"
  /** Optional last piece for regret/loss (heal-strip-match). */
  | "aWayToFillIt"
  | "whatYouMiss"
  | "whatYouDont"
  | "whatYouWantToKeep"
  | "whereBeliefFrom";

export type HealSetupPieceDef = {
  key: HealSetupPieceKey;
  label: string;
  /** Prefer this question wording when asking for the gap. */
  ask: string;
  /** Optional piece — skip counts as done (muted dash on strip). */
  optional?: boolean;
};

const CORE: HealSetupPieceDef[] = [
  {
    key: "whatHappened",
    label: "What happened",
    ask: "Tell me what happened. If they didn't say when, ask: Roughly when was that?",
  },
  {
    key: "howYouFeel",
    label: "How you feel",
    ask: "How do you feel about it now, most days?",
  },
  {
    key: "whenItHits",
    label: "When it hits",
    ask: "When does it hit you most?",
  },
  {
    key: "whatItStops",
    label: "What it stops",
    ask: "Is it stopping you from doing anything?",
  },
];

const BY_KIND: Record<HealSetupKind, HealSetupPieceDef[]> = {
  other: CORE,
  regret: [
    ...CORE,
    {
      key: "whoYouWereThen",
      label: "Who you were then",
      ask: "Thinking back, who were you then? What was going on for you?",
    },
    {
      key: "whatItMeant",
      label: "What it meant",
      // Prefer naming the concrete opportunity/event from their story.
      ask: "What did that mean to you, deep down — the specific thing, not the broad category?",
    },
    {
      key: "aWayToFillIt",
      label: "Where you're finding these feelings",
      ask: "Has anything since given you even a bit of that feeling?",
      optional: true,
    },
    // whatYouDidntKnow — commented out of setup; Then and now practice asks it.
  ],
  breakup: [
    ...CORE,
    {
      key: "whatYouMiss",
      label: "What you miss",
      ask: "What do you miss?",
    },
    {
      key: "whatYouDont",
      label: "What you don't",
      ask: "And what don't you miss?",
    },
  ],
  loss: [
    ...CORE,
    {
      key: "whatItMeant",
      label: "What it meant",
      ask: "What did having them in your life mean to you, deep down?",
    },
    {
      key: "aWayToFillIt",
      label: "Where you're finding these feelings",
      ask: "Has anything since given you even a bit of that feeling?",
      optional: true,
    },
  ],
  self_doubt: [
    ...CORE,
    {
      key: "whereBeliefFrom",
      label: "Where it comes from",
      ask: "Where does that belief come from — who or what taught you this?",
    },
  ],
};

export function piecesForSetupKind(kind: HealSetupKind): HealSetupPieceDef[] {
  return BY_KIND[kind] ?? CORE;
}

export function setupKindFromChip(label: string): HealSetupKind {
  const t = label.trim().toLowerCase();
  if (t.includes("break")) return "breakup";
  if (t.includes("loss") || t.includes("grief")) return "loss";
  if (t.includes("doubt") || t.includes("belief")) return "self_doubt";
  if (t.includes("regret")) return "regret";
  return "other";
}

export function setupKindFromHealType(type: HealType): HealSetupKind {
  switch (type) {
    case "regret":
      return "regret";
    case "heartbreak":
      return "breakup";
    case "grief":
      return "loss";
    case "belief":
    case "pattern":
    case "recurring_thought":
    case "shame":
    case "fear":
      return "self_doubt";
    default:
      return "other";
  }
}

export function healTypeFromSetupKind(kind: HealSetupKind): HealType {
  switch (kind) {
    case "regret":
      return "regret";
    case "breakup":
      return "heartbreak";
    case "loss":
      return "grief";
    case "self_doubt":
      return "belief";
    default:
      return "other";
  }
}

export function setupKindLabel(kind: HealSetupKind): string {
  switch (kind) {
    case "regret":
      return "Regret";
    case "breakup":
      return "Break-up";
    case "loss":
      return "Loss";
    case "self_doubt":
      return "Self-doubt";
    default:
      return "Other";
  }
}

/** Continuum end labels + mid value labels for the Today slider. */
export function checkInLabelsForKind(kind: HealSetupKind): {
  left: string;
  right: string;
  values: [string, string, string, string, string];
} {
  switch (kind) {
    case "regret":
      return {
        left: "I can't forgive myself",
        right: "I understand why I did it",
        values: [
          "Can't forgive myself",
          "Still hard on myself",
          "Mixed",
          "Mostly understanding",
          "I understand why I did it",
        ],
      };
    case "self_doubt":
      return {
        left: "I believe it completely",
        right: "I don't believe it",
        values: [
          "Believe it completely",
          "Mostly believe it",
          "Mixed",
          "Mostly don't believe it",
          "Don't believe it",
        ],
      };
    case "breakup":
    case "loss":
    case "other":
    default:
      return {
        left: "Bad day",
        right: "Good day",
        values: ["Bad day", "Mostly bad", "Mixed", "Mostly good", "Good day"],
      };
  }
}

/** Gold used for Heal setup progress (not heal-accent blue). */
export const HEAL_SETUP_GOLD = "#C8A46A";
