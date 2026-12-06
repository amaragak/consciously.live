/**
 * Heal setup kinds: progress pieces + daily check-in labels
 * (consciously-heal-setup-update-v4 + heal-kinds-chip).
 */

import type { HealType } from "@/lib/heal-store";

/** Product-facing setup kind (maps onto HealType). */
export type HealSetupKind =
  | "regret"
  | "breakup"
  | "loss"
  | "pattern"
  | "self_doubt"
  | "worry"
  /** Kindless — not offered as a chip; AI leaves kind empty. Was: "other". */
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
  pattern: [
    {
      key: "whatHappened",
      label: "What keeps happening",
      ask: "What keeps happening, in your words? If they didn't say how often, ask roughly how often it happens.",
    },
    {
      key: "whenItHits",
      label: "What it sets off",
      ask: "What does it set off in you — the feeling, where you feel it in your body, and what you tell yourself about it?",
    },
    {
      key: "whatItMeant",
      label: "How you'd like to meet it",
      ask: "How would you like to meet it instead? Suggest two or three short qualities, like Calm, Curious, or Able to let it go, and let them edit them.",
    },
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
  worry: CORE,
};

/** Chips shown in find-thought — no "Other" / "Anything else" (heal-kinds-chip). */
export const HEAL_SETUP_KIND_CHIPS: HealSetupKind[] = [
  "regret",
  "breakup",
  "loss",
  "pattern",
  "self_doubt",
  "worry",
];

export function piecesForSetupKind(kind: HealSetupKind): HealSetupPieceDef[] {
  return BY_KIND[kind] ?? CORE;
}

export function setupKindFromChip(label: string): HealSetupKind {
  const t = label.trim().toLowerCase();
  if (t.includes("break")) return "breakup";
  if (t.includes("loss") || t.includes("grief")) return "loss";
  if (
    t.includes("pattern") ||
    t.includes("keep happening") ||
    t.includes("same thing")
  ) {
    return "pattern";
  }
  if (t.includes("doubt") || t.includes("belief") || t.includes("enough"))
    return "self_doubt";
  if (t.includes("worry") || t.includes("money") || t.includes("anxious"))
    return "worry";
  if (t.includes("regret")) return "regret";
  // Was: return "other" — leave kindless only when AI cannot pick.
  return "other";
}

export function setupKindFromHealType(type: HealType): HealSetupKind {
  switch (type) {
    case "regret":
      return "regret";
    case "heartbreak":
      return "breakup";
    case "grief":
    case "loss":
      return "loss";
    case "pattern":
      return "pattern";
    case "self_doubt":
    case "belief":
    case "pattern":
    case "recurring_thought":
    case "shame":
    case "fear":
      return "self_doubt";
    case "worry":
      return "worry";
    case "assault":
    case "abuse":
    case "illness":
    case "other":
      return "other";
    default:
      return "other";
  }
}

/** Mood slider ends for carrying-it items (consciously-heal-carrying-it-v2). */
/** Left = mood 1 (worst), right = mood 5 (best). Higher is always better. */
export const CARRYING_CHECKIN_LABELS = {
  left: "Overwhelmed by it",
  right: "It has less hold on me",
  values: [
    "Overwhelmed by it",
    "Still heavy",
    "Mixed",
    "Lighter hold",
    "It has less hold on me",
  ] as [string, string, string, string, string],
};

export function healTypeFromSetupKind(kind: HealSetupKind): HealType {
  switch (kind) {
    case "regret":
      return "regret";
    case "breakup":
      return "heartbreak";
    case "loss":
      return "grief";
    case "pattern":
      return "pattern";
    case "self_doubt":
      return "self_doubt";
    case "worry":
      return "worry";
    default:
      // Kindless — was "other" as a visible kind.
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
    case "pattern":
      return "Pattern";
    case "self_doubt":
      return "Self-doubt";
    case "worry":
      return "Worry";
    default:
      // Was: "Other"
      return "";
  }
}

/**
 * Continuum end + mid labels (consciously-heal-mood-slider + heal-kinds-chip).
 * values[0] = mood 1 (left/worst); values[4] = mood 5 (right/best).
 */
export function checkInLabelsForKind(kind: HealSetupKind): {
  left: string;
  right: string;
  values: [string, string, string, string, string];
} {
  switch (kind) {
    case "regret":
      return {
        left: "Can't forgive myself",
        right: "Understand why",
        values: [
          "Can't forgive myself",
          "Still hard on myself",
          "Mixed",
          "Mostly understanding",
          "Understand why",
        ],
      };
    case "loss":
      return {
        left: "Overwhelmed by it",
        right: "At peace with it",
        values: [
          "Overwhelmed by it",
          "Still heavy",
          "Mixed",
          "Mostly at peace",
          "At peace with it",
        ],
      };
    case "pattern":
      return {
        left: "Happening a lot",
        right: "Hardly happening",
        values: [
          "Happening a lot",
          "Still happening often",
          "Mixed",
          "Less often",
          "Hardly happening",
        ],
      };
    case "breakup":
      return {
        left: "Still hurts a lot",
        right: "Moved on",
        values: [
          "Still hurts a lot",
          "Hurts often",
          "Mixed",
          "Mostly moved on",
          "Moved on",
        ],
      };
    case "self_doubt":
      return {
        left: "Doubting myself",
        right: "Trusting myself",
        values: [
          "Doubting myself",
          "Often doubt",
          "Mixed",
          "Mostly trusting",
          "Trusting myself",
        ],
      };
    case "worry":
      return {
        left: "It takes over",
        right: "It doesn't run my day",
        values: [
          "It takes over",
          "Often takes over",
          "Mixed",
          "Mostly contained",
          "It doesn't run my day",
        ],
      };
    case "other":
    default:
      // Kindless ends (heal-kinds-chip).
      return {
        left: "Struggling with it",
        right: "At peace with it",
        values: [
          "Struggling with it",
          "Still hard",
          "Mixed",
          "Mostly at peace",
          "At peace with it",
        ],
      };
  }
}

/** Hurt-by-someone ends (resentment) — not a setup-kind chip. */
const HURT_LABELS = {
  left: "Still angry",
  right: "Let it go",
  values: [
    "Still angry",
    "Often angry",
    "Mixed",
    "Mostly let go",
    "Let it go",
  ] as [string, string, string, string, string],
};

/** Labels from stored item type (maps resentment → hurt-by-someone). */
export function checkInLabelsForHealType(type: HealType): {
  left: string;
  right: string;
  values: [string, string, string, string, string];
} {
  if (type === "resentment") return HURT_LABELS;
  return checkInLabelsForKind(setupKindFromHealType(type));
}

/** Build full continuum labels from custom slider ends (+ optional mids). */
export function checkInLabelsFromEnds(
  left: string,
  right: string,
  mids?: [string, string, string] | null,
): {
  left: string;
  right: string;
  values: [string, string, string, string, string];
} {
  const L = left.trim() || "Struggling with it";
  const R = right.trim() || "At peace with it";
  const mid =
    mids && mids.every((m) => m.trim())
      ? ([mids[0].trim(), mids[1].trim(), mids[2].trim()] as [
          string,
          string,
          string,
        ])
      : (["Still often", "Mixed", "Less often"] as [
          string,
          string,
          string,
        ]);
  return {
    left: L,
    right: R,
    values: [L, mid[0], mid[1], mid[2], R],
  };
}

/** Carrying-it items always use the heavy/hold ends, whatever the kind. */
export function checkInLabelsForItem(item: {
  type: HealType;
  sensitive?: boolean;
  checkInLeft?: string | null;
  checkInRight?: string | null;
  checkInMids?: [string, string, string] | null;
}): {
  left: string;
  right: string;
  values: [string, string, string, string, string];
} {
  if (item.sensitive) return CARRYING_CHECKIN_LABELS;
  const customL = item.checkInLeft?.trim();
  const customR = item.checkInRight?.trim();
  const mids = item.checkInMids ?? null;
  if (customL || customR || mids) {
    const base = checkInLabelsForHealType(item.type);
    return checkInLabelsFromEnds(
      customL || base.left,
      customR || base.right,
      mids ??
        ([base.values[1], base.values[2], base.values[3]] as [
          string,
          string,
          string,
        ]),
    );
  }
  return checkInLabelsForHealType(item.type);
}

/** Gold used for Heal setup progress (not heal-accent blue). */
export const HEAL_SETUP_GOLD = "#C8A46A";
