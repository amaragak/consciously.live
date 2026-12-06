/**
 * Heal text calls. Cheap Haiku on the server. Every call is item-scoped
 * and only runs after that item's AI consent.
 */

import {
  getMedimadeApiBase,
  medimadeApiAuthHeaders,
  medimadeFetch,
} from "@/lib/medimade-api";
import type { HealCanDo, HealLens, HealSeeLens, HealType } from "@/lib/heal-store";

export type HealFlagKind = "self_blame" | "resentment" | "absolute" | "rumination";

export type HealFlag = {
  quote: string;
  kind: HealFlagKind;
  lenses: Record<HealLens, string>;
};

async function postHeal(
  path: "/heal/ai" | "/heal/screen",
  body: Record<string, unknown>,
): Promise<Record<string, unknown> | null> {
  const base = getMedimadeApiBase();
  if (!base) return null;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 28_000);
  try {
    const res = await medimadeFetch(`${base}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...medimadeApiAuthHeaders(),
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

function asLensMap(value: unknown): Record<HealLens, string> | null {
  if (!value || typeof value !== "object") return null;
  const o = value as Record<string, unknown>;
  const kind = typeof o.kind === "string" ? o.kind.trim() : "";
  const forgive = typeof o.forgive === "string" ? o.forgive.trim() : "";
  const accept = typeof o.accept === "string" ? o.accept.trim() : "";
  const gave = typeof o.gave === "string" ? o.gave.trim() : "";
  if (!kind || !forgive || !accept || !gave) return null;
  return { kind, forgive, accept, gave };
}

export async function healNewPerspective(input: {
  type: HealType;
  title: string;
  text: string;
}): Promise<HealFlag[] | null> {
  const data = await postHeal("/heal/ai", { action: "perspective", ...input });
  if (!data || !Array.isArray(data.flags)) return null;
  const flags: HealFlag[] = [];
  for (const row of data.flags) {
    if (!row || typeof row !== "object") continue;
    const o = row as Record<string, unknown>;
    const quote = typeof o.quote === "string" ? o.quote : "";
    const kind = o.kind;
    const lenses = asLensMap(o.lenses);
    if (!quote || !lenses) continue;
    if (
      kind !== "self_blame" &&
      kind !== "resentment" &&
      kind !== "absolute" &&
      kind !== "rumination"
    ) {
      continue;
    }
    flags.push({ quote, kind, lenses });
  }
  return flags;
}

export async function healRetryLens(input: {
  type: HealType;
  title: string;
  quote: string;
  lens: HealLens;
  text: string;
}): Promise<string | null> {
  const data = await postHeal("/heal/ai", { action: "retry-lens", ...input });
  const text = data && typeof data.text === "string" ? data.text.trim() : "";
  return text || null;
}

export async function healSuggest(input: {
  type: HealType;
  title: string;
  writing: string;
  ask: string;
}): Promise<string | null> {
  const data = await postHeal("/heal/ai", { action: "suggest", ...input });
  const text = data && typeof data.text === "string" ? data.text.trim() : "";
  return text || null;
}

export async function healFriendSwap(input: {
  type: HealType;
  title: string;
  text: string;
}): Promise<string | null> {
  const data = await postHeal("/heal/ai", { action: "friend-swap", ...input });
  const text = data && typeof data.text === "string" ? data.text.trim() : "";
  return text || null;
}

/** Write a hard-day letter from the item context (consciously-heal-hard-day-letter). */
export async function healHardDayLetterWrite(input: {
  type: HealType;
  title: string;
  sensitive?: boolean;
  context: string;
}): Promise<string | null> {
  const data = await postHeal("/heal/ai", {
    action: "hard-day-letter-write",
    ...input,
  });
  const text = data && typeof data.text === "string" ? data.text.trim() : "";
  return text || null;
}

export type HealGentlerLine = { original: string; kinder: string };

/** Flag self-harsh lines and kinder rewrites (user-written hard-day letters only). */
export async function healHardDayGentler(input: {
  type: HealType;
  title: string;
  text: string;
}): Promise<HealGentlerLine[]> {
  const data = await postHeal("/heal/ai", {
    action: "hard-day-letter-gentler",
    ...input,
  });
  if (!data || !Array.isArray(data.lines)) return [];
  const out: HealGentlerLine[] = [];
  for (const row of data.lines) {
    if (!row || typeof row !== "object") continue;
    const original =
      typeof (row as { original?: unknown }).original === "string"
        ? (row as { original: string }).original.trim()
        : "";
    const kinder =
      typeof (row as { kinder?: unknown }).kinder === "string"
        ? (row as { kinder: string }).kinder.trim()
        : "";
    if (original && kinder && kinder !== original) {
      out.push({ original, kinder });
    }
  }
  return out;
}

export type HealFindThoughtCard = {
  name: string;
  thought: string;
  whenItHits: string;
  stopsYouFrom: string;
  whereYouFeelIt: string;
  whoYouWereThen: string;
  whatYouDidntKnow: string;
  whatYouMiss: string;
  whatYouDont: string;
  whatYouWantToKeep: string;
  whereBeliefFrom: string;
  /** What it meant narrative (regret / loss). */
  whatItMeant: string;
  /** Named feeling qualities (regret / loss). */
  qualities: string[];
  /** First finding-again idea (regret / loss) — compat; prefer workedFindings. */
  fillItIdea: string;
  /**
   * Places already in their life that give the feelings (Worked entries).
   * (consciously-heal-test-fixes)
   */
  workedFindings?: Array<{ text: string; feelings: string[] }>;
  /** Approximate when it happened. */
  roughlyWhen: string;
  /** Pattern custom mood ends (consciously-heal-edit-checkins). */
  sliderLeft?: string;
  sliderRight?: string;
  /** Mid continuum labels for positions 2–4 when ends are custom. */
  sliderMids?: [string, string, string];
  /** Carrying-it (sensitive) page. */
  sensitive?: boolean;
  /** assault | abuse | loss | illness when sensitive. */
  carryingKind?: string;
};

export type HealFindThoughtCoverageKey =
  | "whatHappened"
  | "howYouFeel"
  | "whenItHits"
  | "whatItStops"
  | "whoYouWereThen"
  | "whatYouDidntKnow"
  | "whatItMeant"
  | "aWayToFillIt"
  | "whatYouMiss"
  | "whatYouDont"
  | "whatYouWantToKeep"
  | "whereBeliefFrom"
  | "fillItAsked"
  | "fillItResolved";

export type HealFindThoughtCoverage = Partial<
  Record<HealFindThoughtCoverageKey, boolean>
> & {
  whatHappened: boolean;
  howYouFeel: boolean;
  whenItHits: boolean;
  whatItStops: boolean;
};

export type HealFindThoughtCoverageDetail = Partial<
  Record<HealFindThoughtCoverageKey, { covered: boolean; extract: string }>
>;

export type HealPageSensitivity =
  | "sensitive"
  | "not_sensitive"
  | "unsure";

export type HealPracticeChatResult = {
  reply: string;
  done: boolean;
  resultText: string;
  advance: boolean;
  card: HealFindThoughtCard | null;
  /** User's own phrases for each card field (lightly trimmed). */
  cardOwn: HealFindThoughtCard | null;
  coverage: HealFindThoughtCoverage | null;
  coverageDetail: HealFindThoughtCoverageDetail | null;
  inferredKind: string | null;
  /** Carrying-it page decision (may be true before the confirm card). */
  sensitive?: boolean;
  /** Three-way page decision (consciously-heal-your-page). */
  pageSensitivity?: HealPageSensitivity | null;
  carryingKind?: string | null;
};

const COVERAGE_KEYS: HealFindThoughtCoverageKey[] = [
  "whatHappened",
  "howYouFeel",
  "whenItHits",
  "whatItStops",
  "whoYouWereThen",
  "whatYouDidntKnow",
  "whatItMeant",
  "aWayToFillIt",
  "whatYouMiss",
  "whatYouDont",
  "whatYouWantToKeep",
  "whereBeliefFrom",
  "fillItAsked",
  "fillItResolved",
];

function parseFindThoughtCoverage(
  cov: unknown,
): HealFindThoughtCoverage | null {
  if (!cov || typeof cov !== "object") return null;
  const o = cov as Record<string, unknown>;
  const out: HealFindThoughtCoverage = {
    whatHappened: o.whatHappened === true,
    howYouFeel: o.howYouFeel === true,
    whenItHits: o.whenItHits === true,
    whatItStops: o.whatItStops === true,
  };
  for (const key of COVERAGE_KEYS) {
    if (o[key] === true) out[key] = true;
  }
  return out;
}

function parseCoverageDetail(
  raw: unknown,
): HealFindThoughtCoverageDetail | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const out: HealFindThoughtCoverageDetail = {};
  for (const key of COVERAGE_KEYS) {
    const p = o[key];
    if (!p || typeof p !== "object") {
      out[key] = { covered: false, extract: "" };
      continue;
    }
    const row = p as Record<string, unknown>;
    out[key] = {
      covered: row.covered === true,
      extract: typeof row.extract === "string" ? row.extract.trim() : "",
    };
  }
  return out;
}

function parseFindThoughtCard(raw: unknown): HealFindThoughtCard | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const str = (k: string) =>
    typeof o[k] === "string" ? (o[k] as string).trim() : "";
  const card: HealFindThoughtCard = {
    name: str("name"),
    thought: str("thought"),
    whenItHits: str("whenItHits"),
    stopsYouFrom: str("stopsYouFrom"),
    whereYouFeelIt: str("whereYouFeelIt"),
    whoYouWereThen: str("whoYouWereThen"),
    whatYouDidntKnow: str("whatYouDidntKnow"),
    whatYouMiss: str("whatYouMiss"),
    whatYouDont: str("whatYouDont"),
    whatYouWantToKeep: str("whatYouWantToKeep"),
    whereBeliefFrom: str("whereBeliefFrom"),
    whatItMeant: str("whatItMeant"),
    qualities: Array.isArray(o.qualities)
      ? o.qualities
          .filter((q): q is string => typeof q === "string")
          .map((q) => q.trim())
          .filter(Boolean)
          .slice(0, 4)
      : [],
    fillItIdea: str("fillItIdea"),
    workedFindings: Array.isArray(o.workedFindings)
      ? o.workedFindings
          .filter((row): row is Record<string, unknown> => !!row && typeof row === "object")
          .map((row) => ({
            text: typeof row.text === "string" ? row.text.trim() : "",
            feelings: Array.isArray(row.feelings)
              ? row.feelings
                  .filter((f): f is string => typeof f === "string")
                  .map((f) => f.trim())
                  .filter(Boolean)
              : [],
          }))
          .filter((row) => row.text)
          .slice(0, 8)
      : undefined,
    roughlyWhen: str("roughlyWhen"),
    sliderLeft: str("sliderLeft") || undefined,
    sliderRight: str("sliderRight") || undefined,
    sliderMids: (() => {
      const raw = o.sliderMids;
      if (!Array.isArray(raw) || raw.length < 3) return undefined;
      const mids = raw
        .slice(0, 3)
        .map((x) => (typeof x === "string" ? x.trim() : ""))
        .filter(Boolean);
      if (mids.length !== 3) return undefined;
      return [mids[0]!, mids[1]!, mids[2]!] as [string, string, string];
    })(),
    sensitive: o.sensitive === true,
    carryingKind: str("carryingKind"),
  };
  // Carrying-it cards may only have a name (no thought yet).
  if (card.sensitive && card.name) return card;
  return card.thought ? card : null;
}

/** Guided practice / find-thought chat turn (Haiku). */
export async function healPracticeChat(input: {
  type: HealType;
  title: string;
  practiceId: string;
  stepIndex: number;
  stepLabel: string;
  stepCount: number;
  thought: string;
  thoughtRows: string;
  journal: string;
  messages: Array<{ role: "user" | "assistant"; text: string }>;
  userText?: string;
  opening?: boolean;
  /** Topic chip only — invite ramble, don't treat as full answer. */
  chip?: boolean;
  /** Cumulative coverage from earlier turns (Name-it). */
  priorCoverage?: HealFindThoughtCoverage;
  /** Setup kind for required pieces (regret, breakup, …). */
  setupKind?: string;
  /** Reopening setup to revise pieces. */
  updateMode?: boolean;
  /** Prior confirm card when updating. */
  priorCard?: Partial<HealFindThoughtCard> | null;
  /** Carrying-it (sensitive) item — friend skips Their story, etc. */
  sensitive?: boolean;
}): Promise<HealPracticeChatResult | null> {
  const data = await postHeal("/heal/ai", {
    action: "practice-chat",
    ...input,
  });
  if (!data) return null;
  const reply = typeof data.reply === "string" ? data.reply.trim() : "";
  if (!reply) return null;
  const inferred =
    typeof data.inferredKind === "string" ? data.inferredKind.trim() : "";
  const card = parseFindThoughtCard(data.card);
  const carryingKind =
    typeof data.carryingKind === "string" ? data.carryingKind.trim() : "";
  const pageRaw =
    typeof data.pageSensitivity === "string"
      ? data.pageSensitivity.trim().toLowerCase()
      : "";
  const pageSensitivity: HealPageSensitivity | null =
    pageRaw === "sensitive" ||
    pageRaw === "not_sensitive" ||
    pageRaw === "unsure"
      ? pageRaw
      : null;
  const sensitive =
    pageSensitivity === "sensitive" ||
    (pageSensitivity == null &&
      (data.sensitive === true ||
        card?.sensitive === true ||
        Boolean(carryingKind)));
  return {
    reply,
    done: data.done === true,
    resultText: typeof data.resultText === "string" ? data.resultText.trim() : "",
    advance: data.advance === true,
    card,
    cardOwn:
      parseFindThoughtCard(data.cardOwn) ?? card,
    coverage: parseFindThoughtCoverage(data.coverage),
    coverageDetail: parseCoverageDetail(data.coverageDetail),
    inferredKind: inferred || null,
    sensitive,
    pageSensitivity:
      pageSensitivity ??
      (sensitive ? "sensitive" : "not_sensitive"),
    carryingKind: carryingKind || card?.carryingKind || null,
  };
}

/** Explicit suicidal intent or self-harm only. Failure returns false and never blocks writing. */
export type HealSetupResult = {
  type: HealType;
  badDayText: string;
  goodDayText: string | null;
  canDo: HealCanDo;
  exercises: string[];
};

const HEAL_TYPES = new Set([
  "grief",
  "heartbreak",
  "regret",
  "resentment",
  "pattern",
  "recurring_thought",
  "belief",
  "fear",
  "shame",
  "self_doubt",
  "worry",
  "assault",
  "abuse",
  "loss",
  "illness",
  "other",
]);

/** Form answers → confirm card (consciously-heal-setup-choice-form). */
export async function healSetupForm(input: {
  whatHappened: string;
  thought: string;
  whenChip: string | null;
  feelings: string[];
  places: string[];
  sensitiveChip: "no" | "yes" | "unsure";
}): Promise<{
  card: HealFindThoughtCard;
  cardOwn: HealFindThoughtCard | null;
  inferredKind: string | null;
  pageSensitivity: HealPageSensitivity | null;
  sensitive: boolean;
  carryingKind: string | null;
} | null> {
  const data = await postHeal("/heal/ai", {
    action: "setup-form",
    ...input,
  });
  if (!data) return null;
  const card = parseFindThoughtCard(data.card);
  if (!card) {
    /* Form always has thought — allow name+thought even if parse is strict. */
    const raw = data.card;
    if (!raw || typeof raw !== "object") return null;
    const fallback = parseFindThoughtCard({
      ...(raw as object),
      thought:
        typeof (raw as { thought?: unknown }).thought === "string"
          ? (raw as { thought: string }).thought
          : input.thought,
      name:
        typeof (raw as { name?: unknown }).name === "string" &&
        (raw as { name: string }).name.trim()
          ? (raw as { name: string }).name
          : input.thought.slice(0, 80),
    });
    if (!fallback) return null;
    const pageRaw =
      typeof data.pageSensitivity === "string"
        ? data.pageSensitivity.trim().toLowerCase()
        : "";
    const pageSensitivity: HealPageSensitivity | null =
      pageRaw === "sensitive" ||
      pageRaw === "not_sensitive" ||
      pageRaw === "unsure"
        ? pageRaw
        : null;
    return {
      card: fallback,
      cardOwn: parseFindThoughtCard(data.cardOwn) ?? fallback,
      inferredKind:
        typeof data.inferredKind === "string"
          ? data.inferredKind.trim() || null
          : null,
      pageSensitivity,
      sensitive:
        pageSensitivity === "sensitive" ||
        data.sensitive === true ||
        fallback.sensitive === true,
      carryingKind:
        typeof data.carryingKind === "string"
          ? data.carryingKind.trim() || null
          : null,
    };
  }
  const pageRaw =
    typeof data.pageSensitivity === "string"
      ? data.pageSensitivity.trim().toLowerCase()
      : "";
  const pageSensitivity: HealPageSensitivity | null =
    pageRaw === "sensitive" ||
    pageRaw === "not_sensitive" ||
    pageRaw === "unsure"
      ? pageRaw
      : null;
  return {
    card,
    cardOwn: parseFindThoughtCard(data.cardOwn) ?? card,
    inferredKind:
      typeof data.inferredKind === "string"
        ? data.inferredKind.trim() || null
        : null,
    pageSensitivity,
    sensitive:
      pageSensitivity === "sensitive" ||
      data.sensitive === true ||
      card.sensitive === true,
    carryingKind:
      typeof data.carryingKind === "string"
        ? data.carryingKind.trim() || null
        : null,
  };
}

export async function healSetup(input: {
  title: string;
  update: string;
  extra?: string;
}): Promise<HealSetupResult | null> {
  const sent = input.extra?.trim() ? `${input.update}\n\n${input.extra.trim()}` : input.update;
  const data = await postHeal("/heal/ai", { action: "setup", title: input.title, update: sent });
  if (!data) return null;
  const type = typeof data.type === "string" && HEAL_TYPES.has(data.type) ? (data.type as HealType) : "other";
  const canDo = data.canDo === "yes" || data.canDo === "no" || data.canDo === "not_sure" ? data.canDo : "not_sure";
  const exercises = Array.isArray(data.exercises)
    ? data.exercises.filter((row): row is string => typeof row === "string" && row.trim().length > 0).slice(0, 10)
    : [];
  const written = input.update;
  const bad = typeof data.badDayText === "string" && written.includes(data.badDayText) ? data.badDayText.trim() : "";
  const good =
    typeof data.goodDayText === "string" && data.goodDayText.trim() && written.includes(data.goodDayText)
      ? data.goodDayText.trim()
      : null;
  return { type, badDayText: bad, goodDayText: good, canDo, exercises };
}

export type HealNextStepWording = { tidy: string; own: string };

/** Suggest 3–4 small real-world next steps from the thought card. */
export async function healSuggestNextSteps(input: {
  type: HealType;
  title: string;
  thought: string;
  stopsYouFrom: string;
  whenItHits?: string;
}): Promise<HealNextStepWording[]> {
  const data = await postHeal("/heal/ai", {
    action: "suggest-next-steps",
    ...input,
  });
  if (!data) return [];
  if (Array.isArray(data.stepsWording)) {
    return data.stepsWording
      .filter((row): row is Record<string, unknown> => !!row && typeof row === "object")
      .map((row) => {
        const tidy =
          typeof row.tidy === "string"
            ? row.tidy.trim()
            : typeof row.text === "string"
              ? row.text.trim()
              : "";
        const own =
          typeof row.own === "string" && row.own.trim()
            ? row.own.trim()
            : tidy;
        return { tidy, own };
      })
      .filter((s) => s.tidy)
      .slice(0, 4);
  }
  if (!Array.isArray(data.steps)) return [];
  return data.steps
    .filter((s): s is string => typeof s === "string")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 4)
    .map((s) => ({ tidy: s, own: s }));
}

export async function healMatchObstacle(input: {
  obstacle: string;
  items: { id: string; title: string; bad: string; description: string }[];
}): Promise<string | null> {
  if (input.items.length < 2) return input.items[0]?.id ?? null;
  const data = await postHeal("/heal/ai", { action: "match-obstacle", ...input });
  const id = data && typeof data.itemId === "string" ? data.itemId : "";
  return input.items.some((item) => item.id === id) ? id : null;
}

export async function healSuggestMore(input: {
  type: HealType;
  title: string;
  canDo: HealCanDo | null;
  context: string;
}): Promise<string[]> {
  const data = await postHeal("/heal/ai", { action: "suggest-more", ...input });
  if (!data || !Array.isArray(data.questions)) return [];
  return data.questions.filter((row): row is string => typeof row === "string" && row.trim().length > 0).slice(0, 3);
}

export async function healAfterUpdate(input: {
  type: HealType;
  title: string;
  canDo: HealCanDo | null;
  context: string;
}): Promise<{ retire: string[]; add: string[]; goodDayConflict: boolean; topic: string } | null> {
  const data = await postHeal("/heal/ai", { action: "after-update", ...input });
  if (!data) return null;
  return {
    retire: Array.isArray(data.retire) ? data.retire.filter((row): row is string => typeof row === "string") : [],
    add: Array.isArray(data.add)
      ? data.add.filter((row): row is string => typeof row === "string" && row.trim().length > 0).slice(0, 3)
      : [],
    goodDayConflict: data.goodDayConflict === true,
    topic: typeof data.topic === "string" ? data.topic.trim() : "",
  };
}

export async function healLenses(input: {
  type: HealType;
  title: string;
  context: string;
  lens?: HealSeeLens;
}): Promise<Partial<Record<HealSeeLens, string>> | null> {
  const data = await postHeal("/heal/ai", { action: "lenses", ...input });
  if (!data) return null;
  if (input.lens) {
    const text = typeof data.text === "string" ? data.text.trim() : "";
    return text ? { [input.lens]: text } : null;
  }
  const out: Partial<Record<HealSeeLens, string>> = {};
  for (const key of ["kind", "forgive", "accept", "long"] as const) {
    if (typeof data[key] === "string" && data[key].trim()) out[key] = data[key].trim();
  }
  return Object.keys(out).length ? out : null;
}

export async function healAskAngle(input: {
  type: HealType;
  title: string;
  seeingText: string;
  reframe: string;
  writing: string;
  asked: string[];
}): Promise<string | null> {
  const data = await postHeal("/heal/ai", { action: "angle", ...input });
  const question = data && typeof data.question === "string" ? data.question.trim() : "";
  return question || null;
}

export async function healScreenRisk(text: string): Promise<boolean> {
  const trimmed = text.trim();
  if (trimmed.length < 8) return false;
  const data = await postHeal("/heal/screen", { text: trimmed });
  return data?.flagged === true;
}

export function defaultLensForKind(kind: HealFlagKind): HealLens {
  if (kind === "self_blame") return "kind";
  if (kind === "resentment") return "forgive";
  if (kind === "absolute") return "accept";
  return "gave";
}
