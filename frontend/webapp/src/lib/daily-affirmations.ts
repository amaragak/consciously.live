/**
 * Today's thirty-three affirmations for Manifest.
 * Off until the user turns them on. While on, generated on the first signed-in
 * open of the local day (midnight to midnight on the device). Near-duplicates
 * and the occasional kept-line swap happen here.
 */

import { readAccountLocalStorage, writeAccountLocalStorage } from "@/lib/account-scoped-storage";
import { isMedimadeSessionActive } from "@/lib/auth-session";
import { wasIdeateStorePulledThisSession } from "@/lib/ideate-cloud";
import { loadIdeateManifestoStore } from "@/lib/ideate-manifesto";
import { loadIdeateReflectionQuestionsStore } from "@/lib/ideate-reflection-questions";
import { loadIdeateValuesStore } from "@/lib/ideate-values";
import { currentView, loadHealStore } from "@/lib/heal-store";
import {
  draftPlainText,
  loadManifestoStoryStore,
} from "@/lib/manifesto-story";
import { getMedimadeApiBase, medimadeApiAuthHeaders, medimadeFetch } from "@/lib/medimade-api";
import { loadIdeateStore } from "@/lib/plan-ideate-store";
import { goalsForAreaTracker } from "@/lib/tracker-items";

const LS_KEY = "mm_daily_affirmations_v1";
const EVENT = "mm-affirmations-changed";
export const AFFIRMATION_LINE_COUNT = 33;
const LINE_COUNT = AFFIRMATION_LINE_COUNT;
/** "Under about 15 words." */
const MAX_WORDS = 15;
const PAUSE_AFTER_DAYS = 7;

/** Where a line in the daily mix comes from. General lines have no tag. */
export type AffirmationKind =
  | "general"
  | "value"
  | "foundation"
  | "area"
  | "story"
  | "manifesto"
  | "block";

export type AffirmationLine = {
  id: string;
  text: string;
  source: string | null;
  kept: boolean;
  removed: boolean;
  keptAt: string | null;
  /** Missing on lines written before the balanced mix. */
  kind?: AffirmationKind;
};

export type SavedAffirmation = {
  id: string;
  text: string;
  source: string | null;
  keptAt: string;
};

export type AffirmationDay = {
  dateKey: string;
  lines: AffirmationLine[];
  regenerated: boolean;
  generatedAt: string;
  /** 2 = balanced mix (general, values, life areas, blocks). 3 = 33-line mix. */
  mix?: 2 | 3;
  /** An older set already had its one rewrite into the balanced mix attempted. */
  mixTried?: boolean;
};

/** Today's narration (clips live in IndexedDB; this is the light meta). */
export type AffirmationNarrationMeta = {
  dateKey: string;
  status: "idle" | "narrating" | "ready";
  credits: number;
  /** ISO when narration finished. */
  readyAt: string | null;
  soundscapeKey: string | null;
  soundscapeName: string | null;
  /** "until" | "5" | "10" | "20" */
  repeatFor: "until" | "5" | "10" | "20";
};

export type AffirmationsStore = {
  v: 1;
  /** Opt-in. Missing or false for everyone until they turn it on. */
  enabled: boolean;
  /** Generation stopped after a week without opening or listening. */
  paused: boolean;
  /** Last expand, Listen, or dashboard open. */
  lastEngagedAt: string | null;
  /** Local day we already decided not to write, so later edits wait until tomorrow. */
  settledOn: string | null;
  expanded: boolean;
  useHeal: boolean;
  showOnDashboard: boolean;
  today: AffirmationDay | null;
  shown: { dateKey: string; text: string }[];
  saved: SavedAffirmation[];
  rejected: { dateKey: string; text: string }[];
  narration: AffirmationNarrationMeta | null;
};

export type AffirmationContext = {
  dreams: {
    name: string;
    dream: string;
    moment: string;
    goal: string | null;
    obstacle: string | null;
  }[];
  values: string[];
  foundations: { question: string; answer: string }[];
  manifesto: string | null;
  story: string | null;
  /** Heal items — only the positive destination they point towards. */
  working_through: { name: string; towards: string }[];
  recent: { shown: string[]; kept: string[]; not_for_me: string[] };
};

let memory: AffirmationsStore | null = null;
let inflight: Promise<AffirmationsStore> | null = null;

function emptyStore(): AffirmationsStore {
  return {
    v: 1,
    enabled: false,
    paused: false,
    lastEngagedAt: null,
    settledOn: null,
    expanded: false,
    useHeal: true,
    showOnDashboard: true,
    today: null,
    shown: [],
    saved: [],
    rejected: [],
    narration: null,
  };
}

function emptyNarration(dateKey: string): AffirmationNarrationMeta {
  return {
    dateKey,
    status: "idle",
    credits: 0,
    readyAt: null,
    soundscapeKey: null,
    soundscapeName: null,
    repeatFor: "until",
  };
}

function asKind(raw: unknown): AffirmationKind | undefined {
  if (
    raw === "general" ||
    raw === "value" ||
    raw === "foundation" ||
    raw === "area" ||
    raw === "story" ||
    raw === "manifesto" ||
    raw === "block"
  ) {
    return raw;
  }
  return undefined;
}

export function localDateKey(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function affirmationDateLabel(now = new Date()): string {
  const date = now.toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  return `Today · ${date}`;
}

function emit() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(EVENT));
}

export function subscribeAffirmations(cb: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
}

function persist(next: AffirmationsStore) {
  memory = next;
  writeAccountLocalStorage(LS_KEY, JSON.stringify(next));
  emit();
}

function asLine(raw: unknown): AffirmationLine | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const text = typeof o.text === "string" ? o.text.trim() : "";
  if (!text) return null;
  return {
    id: typeof o.id === "string" && o.id ? o.id : `aff_${Math.random().toString(36).slice(2, 10)}`,
    text,
    source: typeof o.source === "string" && o.source.trim() ? o.source.trim() : null,
    kept: o.kept === true,
    removed: o.removed === true,
    keptAt: typeof o.keptAt === "string" ? o.keptAt : null,
    ...(asKind(o.kind) ? { kind: asKind(o.kind) } : {}),
  };
}

function asNarration(raw: unknown): AffirmationNarrationMeta | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.dateKey !== "string" || !o.dateKey) return null;
  /* Narrating doesn't survive a reload — in-memory job is gone. */
  const status = o.status === "ready" ? "ready" : "idle";
  const repeatFor =
    o.repeatFor === "5" || o.repeatFor === "10" || o.repeatFor === "20"
      ? o.repeatFor
      : "until";
  return {
    dateKey: o.dateKey,
    status,
    credits:
      typeof o.credits === "number" && Number.isFinite(o.credits)
        ? Math.max(0, Math.round(o.credits))
        : 0,
    readyAt: typeof o.readyAt === "string" ? o.readyAt : null,
    soundscapeKey:
      typeof o.soundscapeKey === "string" && o.soundscapeKey.trim()
        ? o.soundscapeKey.trim()
        : null,
    soundscapeName:
      typeof o.soundscapeName === "string" && o.soundscapeName.trim()
        ? o.soundscapeName.trim()
        : null,
    repeatFor,
  };
}

export function loadAffirmations(): AffirmationsStore {
  if (memory) return memory;
  const raw = readAccountLocalStorage(LS_KEY);
  if (!raw) {
    memory = emptyStore();
    return memory;
  }
  try {
    const o = JSON.parse(raw) as Record<string, unknown>;
    const todayRaw = o.today && typeof o.today === "object" ? (o.today as Record<string, unknown>) : null;
    const lines = Array.isArray(todayRaw?.lines)
      ? todayRaw.lines.map(asLine).filter((row): row is AffirmationLine => Boolean(row))
      : [];
    memory = {
      v: 1,
      enabled: o.enabled === true,
      paused: o.paused === true,
      lastEngagedAt: typeof o.lastEngagedAt === "string" ? o.lastEngagedAt : null,
      settledOn: typeof o.settledOn === "string" ? o.settledOn : null,
      expanded: o.expanded === true,
      useHeal: o.useHeal !== false,
      showOnDashboard: o.showOnDashboard !== false,
      today:
        todayRaw && typeof todayRaw.dateKey === "string" && lines.length
          ? {
              dateKey: todayRaw.dateKey,
              lines,
              regenerated: todayRaw.regenerated === true,
              generatedAt: typeof todayRaw.generatedAt === "string" ? todayRaw.generatedAt : "",
              ...(todayRaw.mix === 3
                ? { mix: 3 as const }
                : todayRaw.mix === 2
                  ? { mix: 2 as const }
                  : {}),
              ...(todayRaw.mixTried === true ? { mixTried: true } : {}),
            }
          : null,
      narration: asNarration(o.narration),
      shown: Array.isArray(o.shown)
        ? o.shown.flatMap((row) => {
            if (!row || typeof row !== "object") return [];
            const r = row as Record<string, unknown>;
            if (typeof r.dateKey !== "string" || typeof r.text !== "string") return [];
            return [{ dateKey: r.dateKey, text: r.text }];
          })
        : [],
      saved: Array.isArray(o.saved)
        ? o.saved.flatMap((row) => {
            if (!row || typeof row !== "object") return [];
            const r = row as Record<string, unknown>;
            if (typeof r.text !== "string" || !r.text.trim()) return [];
            return [
              {
                id: typeof r.id === "string" ? r.id : `saved_${Math.random().toString(36).slice(2, 8)}`,
                text: r.text.trim(),
                source: typeof r.source === "string" && r.source.trim() ? r.source.trim() : null,
                keptAt: typeof r.keptAt === "string" ? r.keptAt : new Date().toISOString(),
              },
            ];
          })
        : [],
      rejected: Array.isArray(o.rejected)
        ? o.rejected.flatMap((row) => {
            if (!row || typeof row !== "object") return [];
            const r = row as Record<string, unknown>;
            if (typeof r.dateKey !== "string" || typeof r.text !== "string") return [];
            return [{ dateKey: r.dateKey, text: r.text }];
          })
        : [],
    };
    return memory;
  } catch {
    memory = emptyStore();
    return memory;
  }
}

export function normalizeAffirmation(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function nearDuplicate(a: string, b: string): boolean {
  const left = normalizeAffirmation(a);
  const right = normalizeAffirmation(b);
  if (!left || !right) return false;
  if (left === right) return true;
  const words = (s: string) => new Set(s.split(" ").filter((w) => w.length > 2));
  const A = words(left);
  const B = words(right);
  if (A.size === 0 || B.size === 0) return false;
  let shared = 0;
  for (const word of A) if (B.has(word)) shared += 1;
  const union = A.size + B.size - shared;
  return union > 0 && shared / union >= 0.72;
}

function withinDays(dateKey: string, today: string, days: number): boolean {
  const a = Date.parse(`${dateKey}T12:00:00`);
  const b = Date.parse(`${today}T12:00:00`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  return b - a <= days * 86_400_000 && b >= a;
}

function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function pruneHistory(store: AffirmationsStore, today: string): AffirmationsStore {
  return {
    ...store,
    shown: store.shown.filter((row) => withinDays(row.dateKey, today, 14)),
    rejected: store.rejected.filter((row) => withinDays(row.dateKey, today, 14)),
  };
}

export function buildAffirmationContext(useHeal: boolean, store = loadAffirmations()): AffirmationContext {
  const today = localDateKey();
  const ideate = loadIdeateStore();
  const dreams = ideate.dreams
    .map((dream) => {
      const goal =
        goalsForAreaTracker(ideate, dream.id).find(
          (item) => item.status !== "done",
        ) ?? null;
      const latestObstacle = [...(dream.obstacleEntries ?? [])]
        .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
        .find((entry) => entry.text?.trim());
      return {
        name: dream.title.trim() || "Life area",
        dream: (dream.dreamText || "").trim(),
        moment: (dream.visionText || "").trim(),
        goal: goal?.title.trim() || null,
        obstacle: (dream.obstacleText || "").trim() || latestObstacle?.text.trim() || null,
      };
    })
    .filter((row) => row.dream || row.moment || row.goal);
  const values = loadIdeateValuesStore()
    .values.map((row) => row.text.trim())
    .filter(Boolean);
  const foundations = loadIdeateReflectionQuestionsStore()
    .questions.map((q) => {
      const question = q.text.trim();
      const answer = q.answer.trim();
      if (!question || !answer) return null;
      return { question, answer };
    })
    .filter((row): row is { question: string; answer: string } => Boolean(row));
  const manifesto = loadIdeateManifestoStore().text.trim() || null;
  const storyStore = loadManifestoStoryStore();
  const activeStory =
    (storyStore.activeVersionId
      ? storyStore.versions.find((v) => v.id === storyStore.activeVersionId)
      : null) ??
    storyStore.versions.find((v) => v.thirdPersonText.trim()) ??
    null;
  const storyRaw =
    activeStory?.thirdPersonText.trim() ||
    draftPlainText(storyStore.draft).trim() ||
    "";
  const story = storyRaw ? storyRaw.slice(0, 1200) : null;
  const heal = loadHealStore();
  const working = useHeal
    ? heal.items
        .filter((item) => item.status !== "at_peace")
        .map((item) => {
          const good = currentView(heal, item.id, "good")?.text.trim() || "";
          if (!good) return null;
          return {
            name: item.title.trim() || "Heal",
            towards: good,
          };
        })
        .filter((row): row is { name: string; towards: string } => Boolean(row))
    : [];
  const recentShown = store.shown.filter((row) => withinDays(row.dateKey, today, 14)).map((row) => row.text);
  return {
    dreams,
    values,
    foundations,
    manifesto,
    story,
    working_through: working,
    recent: {
      shown: recentShown,
      kept: store.saved.map((row) => row.text),
      not_for_me: store.rejected.filter((row) => withinDays(row.dateKey, today, 14)).map((row) => row.text),
    },
  };
}

/** True when something personal is available (for “for now” copy). */
export function hasPersonalizedAffirmationContext(
  ctx = buildAffirmationContext(true),
): boolean {
  return Boolean(
    ctx.manifesto ||
      ctx.story ||
      ctx.values.length ||
      ctx.foundations.length ||
      ctx.dreams.length,
  );
}

/**
 * Affirmations always generate — with nothing filled in they are general.
 * Was: required manifesto / values / dreams (consciously-manifest-getting-started).
 */
export function hasAffirmationContext(
  _ctx = buildAffirmationContext(true),
): boolean {
  void _ctx;
  return true;
}

const VALUE_COUNT = 4;
const FOUNDATION_COUNT = 4;
const AREA_COUNT = 10;
const STORY_COUNT = 3;
const MANIFESTO_COUNT = 2;
const BLOCK_COUNT = 4;
const GENERAL_COUNT = 6;

/** One of the day's thirty-three slots, chosen here; the model writes the line. */
export type AffirmationSlot = {
  slot: number;
  kind: AffirmationKind;
  /** Chip shown on the line; null for general lines. */
  tag: string | null;
  value?: string;
  foundation?: { question: string; answer: string };
  area?: { name: string; dream: string; moment: string; goal: string | null };
  angle?: "identity" | "practice";
  storyExcerpt?: string;
  manifestoLine?: string;
  block?: { source: "life_area" | "heal"; name: string; towards: string };
};

/**
 * Written here so a day still has eleven lines when the model's lines repeat
 * recent ones. Openings differ, so any mix of them passes the same-opening rule.
 */
const GENERAL_FALLBACKS = [
  "I am grateful for my life.",
  "I am loved.",
  "I am enough as I am.",
  "I trust myself.",
  "My body carries me through the day.",
  "This breath is enough for now.",
  "Right now, I am safe.",
  "I can take today one step at a time.",
  "Rest is part of how I grow.",
  "My feelings are welcome here.",
  "Small kindnesses matter to me.",
  "Today I notice what is good.",
  "There is room for me here.",
  "I can begin again at any moment.",
  "Calm is something I can return to.",
  "Love comes to me and through me.",
  "I give myself the patience I give others.",
  "Gratitude grounds me.",
  "What I have today is enough.",
  "Being here is enough.",
  "Each day I learn something about myself.",
  "Quiet moments restore me.",
  "My worth is not up for debate.",
  "Good things find their way to me.",
  "Slowing down helps me see clearly.",
  "Kindness towards myself comes first.",
  "Breathing slowly, I settle into now.",
  "People who love me are part of my life.",
];

/** Days since 1970 for a local date key, for rotation across days. */
function dayNumber(dateKey: string): number {
  const ms = Date.parse(`${dateKey}T12:00:00Z`);
  return Number.isFinite(ms) ? Math.floor(ms / 86_400_000) : 0;
}

/** Indices for the day's area lines: at most two per area, rotating across days. */
function areaPicks(count: number, day: number, want: number): number[] {
  if (count <= 0 || want <= 0) return [];
  if (count === 1) return Array.from({ length: Math.min(want, 2) }, () => 0);
  const out: number[] = [];
  const seen = new Map<number, number>();
  let i = 0;
  while (out.length < want) {
    const index = (day * want + i) % count;
    const nth = (seen.get(index) ?? 0) + 1;
    if (nth <= 2) {
      seen.set(index, nth);
      out.push(index);
    }
    i += 1;
    if (i > want * count * 2) break;
  }
  return out;
}

type MixKind = Exclude<AffirmationKind, "general">;

/** Next kind: the one with most left, never the same kind twice running when avoidable. */
function interleave(groups: Partial<Record<MixKind, AffirmationSlot[]>>): AffirmationSlot[] {
  const queues = Object.fromEntries(
    (Object.keys(groups) as MixKind[]).map((k) => [k, [...(groups[k] ?? [])]]),
  ) as Record<MixKind, AffirmationSlot[]>;
  const out: AffirmationSlot[] = [];
  let prev: AffirmationKind | null = null;
  for (;;) {
    const kinds = (Object.keys(queues) as MixKind[])
      .filter((k) => queues[k].length)
      .sort((a, b) => queues[b].length - queues[a].length);
    if (!kinds.length) break;
    const kind = kinds.find((k) => k !== prev) ?? kinds[0];
    out.push(queues[kind].shift()!);
    prev = kind;
  }
  return out;
}

function pickIndices(count: number, want: number, day: number): number[] {
  if (count <= 0 || want <= 0) return [];
  if (count === 1) return Array.from({ length: Math.min(want, count) }, () => 0);
  const out: number[] = [];
  for (let i = 0; i < want; i++) out.push((day * want + i) % count);
  return out;
}

/**
 * The day's thirty-three: general, values, foundations, life areas, story,
 * manifesto, and Heal-positive blocks. Shortfalls become general lines.
 */
export function planAffirmationDay(ctx: AffirmationContext, dateKey: string): AffirmationSlot[] {
  const day = dayNumber(dateKey);
  const slot = (s: Omit<AffirmationSlot, "slot">): AffirmationSlot => ({ slot: 0, ...s });

  const areaSeen = new Map<number, number>();
  const area = areaPicks(ctx.dreams.length, day, AREA_COUNT).map((index) => {
    const d = ctx.dreams[index]!;
    const nth = (areaSeen.get(index) ?? 0) + 1;
    areaSeen.set(index, nth);
    return slot({
      kind: "area",
      tag: d.name,
      area: { name: d.name, dream: d.dream, moment: d.moment, goal: d.goal },
      angle: nth === 1 ? "identity" : "practice",
    });
  });

  const value = pickIndices(ctx.values.length, VALUE_COUNT, day).map((i) => {
    const text = ctx.values[i]!;
    return slot({ kind: "value", tag: text, value: text });
  });

  const foundation = pickIndices(ctx.foundations.length, FOUNDATION_COUNT, day).map((i) => {
    const row = ctx.foundations[i]!;
    const tag = row.question.length > 28 ? `${row.question.slice(0, 26)}…` : row.question;
    return slot({ kind: "foundation", tag, foundation: row });
  });

  const storyExcerpt = ctx.story;
  const story = storyExcerpt
    ? Array.from({ length: STORY_COUNT }, () =>
        slot({ kind: "story", tag: "Story", storyExcerpt }),
      )
    : [];

  const manifestoLine = ctx.manifesto;
  const manifesto = manifestoLine
    ? Array.from({ length: MANIFESTO_COUNT }, () =>
        slot({ kind: "manifesto", tag: "Manifesto", manifestoLine }),
      )
    : [];

  const blocks: NonNullable<AffirmationSlot["block"]>[] = [
    ...ctx.working_through.map((item) => ({
      source: "heal" as const,
      name: item.name,
      towards: item.towards,
    })),
    /* Life-area obstacles: only when we can pass a positive destination via the
       area's dream/moment (never the obstacle text itself). */
    ...ctx.dreams
      .filter((d) => d.obstacle && (d.dream || d.moment || d.goal))
      .map((d) => ({
        source: "life_area" as const,
        name: d.name,
        towards: d.moment || d.dream || d.goal || d.name,
      })),
  ];
  const block = pickIndices(blocks.length, BLOCK_COUNT, day).map((i) => {
    const picked = blocks[i]!;
    return slot({
      kind: "block",
      tag: picked.source === "heal" ? "Heal" : picked.name,
      block: picked,
    });
  });

  const personal = interleave({
    area,
    value,
    foundation,
    story,
    manifesto,
    block,
  });
  const generalWant = Math.max(GENERAL_COUNT, LINE_COUNT - personal.length);
  const generalAt = new Set(
    Array.from({ length: Math.min(generalWant, LINE_COUNT) }, (_, i) =>
      Math.round((i * (LINE_COUNT - 1)) / Math.max(1, generalWant - 1)),
    ),
  );
  const out: AffirmationSlot[] = [];
  for (let i = 0; i < LINE_COUNT; i++) {
    const next = generalAt.has(i) || !personal.length ? null : personal.shift()!;
    out.push({ ...(next ?? slot({ kind: "general", tag: null })), slot: i + 1 });
  }
  return out;
}

/** First three words, for the "no two lines open the same way" rule. */
function opening(text: string): string {
  return normalizeAffirmation(text).split(" ").slice(0, 3).join(" ");
}

function daySwapsKept(dateKey: string): boolean {
  let n = 0;
  for (const ch of dateKey) n += ch.charCodeAt(0);
  return n % 3 === 0;
}

/**
 * One line per slot: the model's line, else its alternative, else a general
 * fallback. Rejects repeats from the last 14 days and same openings within the day.
 */
export function settleMixLines(
  raw: { slot: number; text: string; alt: string | null }[],
  slots: AffirmationSlot[],
  store: AffirmationsStore,
  dateKey: string,
): AffirmationLine[] {
  const recent = [
    ...store.shown.filter((row) => withinDays(row.dateKey, dateKey, 14)).map((row) => row.text),
    ...store.saved.map((row) => row.text),
    ...store.rejected.filter((row) => withinDays(row.dateKey, dateKey, 14)).map((row) => row.text),
  ];
  const lines: AffirmationLine[] = [];
  const openings = new Set<string>();
  const fits = (candidate: string | null | undefined): string | null => {
    const text = candidate?.replace(/\s+/g, " ").trim() ?? "";
    if (!text || wordCount(text) > MAX_WORDS) return null;
    if (openings.has(opening(text))) return null;
    if (recent.some((prev) => nearDuplicate(prev, text))) return null;
    if (lines.some((prev) => nearDuplicate(prev.text, text))) return null;
    return text;
  };
  const day = dayNumber(dateKey);
  const fallbacks = GENERAL_FALLBACKS.map(
    (_, i) => GENERAL_FALLBACKS[(i + day * 5) % GENERAL_FALLBACKS.length],
  );

  for (const slot of slots) {
    const row = raw.find((r) => r.slot === slot.slot);
    let text = fits(row?.text) ?? fits(row?.alt);
    let kind = slot.kind;
    let tag = slot.tag;
    if (!text) {
      text = fallbacks.map(fits).find((t): t is string => Boolean(t)) ?? null;
      kind = "general";
      tag = null;
    }
    if (!text) continue;
    openings.add(opening(text));
    lines.push({
      id: `aff_${Math.random().toString(36).slice(2, 10)}`,
      text,
      source: tag,
      kept: false,
      removed: false,
      keptAt: null,
      kind,
    });
  }

  // Now and then a kept line comes back, in a slot of the same kind and tag.
  if (daySwapsKept(dateKey) && store.saved.length && lines.length) {
    const replacement = store.saved.find(
      (saved) => !lines.some((line) => nearDuplicate(line.text, saved.text)),
    );
    const index = replacement
      ? lines.findIndex((line, i) =>
          replacement.source ? line.source === replacement.source : i > 0 && line.kind === "general",
        )
      : -1;
    if (replacement && index >= 0) {
      lines[index] = {
        id: replacement.id,
        text: replacement.text,
        source: replacement.source,
        kept: true,
        removed: false,
        keptAt: replacement.keptAt,
        kind: lines[index].kind,
      };
    }
  }
  return lines;
}

async function requestMixLines(
  slots: AffirmationSlot[],
  ctx: AffirmationContext,
): Promise<{ slot: number; text: string; alt: string | null }[]> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("API is not configured");
  const plan = {
    slots: slots.map(({ tag: _tag, ...rest }) => rest),
    manifesto: ctx.manifesto,
    story: ctx.story,
    foundations: ctx.foundations,
    recent: ctx.recent,
  };
  const res = await medimadeFetch(`${base}/affirmations/generate`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...medimadeApiAuthHeaders(),
    },
    body: JSON.stringify({ plan }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    affirmations?: { slot?: number; text?: string; alt?: string | null }[];
    error?: string;
  };
  if (!res.ok) throw new Error(data.error || "Couldn't write today's affirmations");
  return (data.affirmations ?? []).flatMap((row) => {
    const text = typeof row.text === "string" ? row.text.trim() : "";
    if (!text || typeof row.slot !== "number") return [];
    const alt = typeof row.alt === "string" && row.alt.trim() ? row.alt.trim() : null;
    return [{ slot: row.slot, text, alt }];
  });
}

function rememberShown(store: AffirmationsStore, day: AffirmationDay): AffirmationsStore {
  const shown = [
    ...store.shown.filter((row) => row.dateKey !== day.dateKey),
    ...day.lines.map((line) => ({ dateKey: day.dateKey, text: line.text })),
  ];
  return pruneHistory({ ...store, shown, today: day }, day.dateKey);
}

async function writeToday(store: AffirmationsStore, regenerated: boolean): Promise<AffirmationsStore> {
  const ctx = buildAffirmationContext(store.useHeal, store);
  const dateKey = localDateKey();
  const slots = planAffirmationDay(ctx, dateKey);
  const raw = await requestMixLines(slots, ctx);
  const lines = settleMixLines(raw, slots, store, dateKey);
  if (!lines.length) throw new Error("No new lines");
  const day: AffirmationDay = {
    dateKey,
    lines,
    regenerated,
    generatedAt: new Date().toISOString(),
    mix: 3,
  };
  const next = rememberShown(
    {
      ...store,
      /* New lines need a fresh Narrate — yesterday's audio is not kept. */
      narration: emptyNarration(dateKey),
    },
    day,
  );
  persist(next);
  return next;
}

function contextIsReady(): boolean {
  if (!isMedimadeSessionActive()) return true;
  return wasIdeateStorePulledThisSession();
}

/** True once seven local midnights have passed since the last open or listen. */
export function affirmationEngagementIsStale(iso: string | null, now = new Date()): boolean {
  if (!iso) return false;
  const then = new Date(iso);
  if (Number.isNaN(then.getTime())) return false;
  const startThen = new Date(then.getFullYear(), then.getMonth(), then.getDate()).getTime();
  const startNow = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return (startNow - startThen) / 86_400_000 >= PAUSE_AFTER_DAYS;
}

function pauseIfStale(store: AffirmationsStore): AffirmationsStore {
  if (!store.enabled || store.paused) return store;
  if (!affirmationEngagementIsStale(store.lastEngagedAt)) return store;
  const next = { ...store, paused: true };
  persist(next);
  return next;
}

/**
 * Today's set from before the current balanced mix, untouched by the user
 * (nothing saved or dismissed today; a kept line swapped in by the app doesn't count).
 */
function canRewriteIntoMix(day: AffirmationDay): boolean {
  if (day.mix === 3 || day.mixTried) return false;
  return !day.lines.some(
    (line) => line.removed || (line.kept && (!line.keptAt || line.keptAt >= day.generatedAt)),
  );
}

/** One attempt only: marked first, so a failure leaves the old set for the rest of the day. */
function rewriteTodayIntoMix(store: AffirmationsStore): Promise<AffirmationsStore> {
  if (inflight) return inflight;
  const day = store.today!;
  const marked = { ...store, today: { ...day, mixTried: true } };
  persist(marked);
  inflight = writeToday(marked, day.regenerated)
    .catch(() => loadAffirmations())
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

export async function ensureTodayAffirmations(): Promise<AffirmationsStore> {
  let store = loadAffirmations();
  if (!isMedimadeSessionActive()) return store;
  if (!store.enabled) return store;
  store = pauseIfStale(store);
  if (store.paused) return store;
  const today = localDateKey();
  if (store.today?.dateKey === today && store.today.lines.length) {
    return canRewriteIntoMix(store.today) && contextIsReady() ? rewriteTodayIntoMix(store) : store;
  }
  if (store.settledOn === today) return store;
  if (!contextIsReady()) return store;
  if (inflight) return inflight;
  inflight = writeToday({ ...store, today: null, settledOn: today }, false).finally(() => {
    inflight = null;
  });
  return inflight;
}

export async function turnOnAffirmations(): Promise<AffirmationsStore> {
  const previous = loadAffirmations();
  const now = new Date().toISOString();
  const store = {
    ...previous,
    enabled: true,
    paused: false,
    expanded: false,
    lastEngagedAt: now,
    settledOn: null,
  };
  persist(store);
  try {
    const next = await writeToday(store, false);
    const today = localDateKey();
    if (!next.today || next.today.dateKey !== today || next.today.lines.length === 0) {
      throw new Error("Couldn't write today's affirmations");
    }
    return next;
  } catch (error) {
    persist(previous);
    throw error;
  }
}

export async function resumeAffirmations(): Promise<AffirmationsStore> {
  return turnOnAffirmations();
}

export function turnOffAffirmations() {
  persist({
    ...loadAffirmations(),
    enabled: false,
    paused: false,
    expanded: false,
  });
}

export function noteAffirmationEngagement() {
  const store = loadAffirmations();
  if (!store.enabled || store.paused) return;
  persist({ ...store, lastEngagedAt: new Date().toISOString() });
}

export async function regenerateTodayAffirmations(): Promise<AffirmationsStore> {
  const store = loadAffirmations();
  const today = localDateKey();
  if (store.today?.dateKey === today && store.today.regenerated) return store;
  const next = await writeToday(store, true);
  return next;
}

export function setAffirmationsExpanded(expanded: boolean) {
  const store = loadAffirmations();
  persist({
    ...store,
    expanded,
    lastEngagedAt:
      expanded && store.enabled && !store.paused
        ? new Date().toISOString()
        : store.lastEngagedAt,
  });
}

export function setAffirmationsUseHeal(useHeal: boolean) {
  persist({ ...loadAffirmations(), useHeal });
}

export function setAffirmationsOnDashboard(showOnDashboard: boolean) {
  persist({ ...loadAffirmations(), showOnDashboard });
}

export function toggleKeepAffirmation(lineId: string) {
  const store = loadAffirmations();
  const today = store.today;
  if (!today) return;
  const line = today.lines.find((row) => row.id === lineId);
  if (!line || line.removed) return;
  const now = new Date().toISOString();
  const kept = !line.kept;
  const lines = today.lines.map((row) =>
    row.id === lineId ? { ...row, kept, keptAt: kept ? now : null } : row,
  );
  const saved = kept
    ? [
        { id: line.id, text: line.text, source: line.source, keptAt: now },
        ...store.saved.filter((row) => !nearDuplicate(row.text, line.text)),
      ]
    : store.saved.filter((row) => row.id !== line.id && !nearDuplicate(row.text, line.text));
  persist({ ...store, today: { ...today, lines }, saved });
}

export function removeSavedAffirmation(savedId: string) {
  const store = loadAffirmations();
  const hit = store.saved.find((row) => row.id === savedId);
  const saved = store.saved.filter((row) => row.id !== savedId);
  const today = store.today
    ? {
        ...store.today,
        lines: store.today.lines.map((line) =>
          hit && (line.id === savedId || nearDuplicate(line.text, hit.text))
            ? { ...line, kept: false, keptAt: null }
            : line,
        ),
      }
    : store.today;
  persist({ ...store, saved, today });
}

/** Re-add a kept line (Undo after un-keeping on the Kept page). */
export function restoreSavedAffirmation(row: SavedAffirmation) {
  const store = loadAffirmations();
  const saved = [
    row,
    ...store.saved.filter(
      (s) => s.id !== row.id && !nearDuplicate(s.text, row.text),
    ),
  ];
  const today = store.today
    ? {
        ...store.today,
        lines: store.today.lines.map((line) =>
          line.id === row.id || nearDuplicate(line.text, row.text)
            ? { ...line, kept: true, keptAt: row.keptAt }
            : line,
        ),
      }
    : store.today;
  persist({ ...store, saved, today });
}

/** "Kept today" / "Kept 3 Dec" for the Kept page. */
export function formatKeptAffirmationLabel(iso: string, now = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Kept";
  if (localDateKey(date) === localDateKey(now)) return "Kept today";
  return `Kept ${date.toLocaleDateString(undefined, { day: "numeric", month: "short" })}`;
}

export function dismissAffirmation(lineId: string) {
  const store = loadAffirmations();
  const today = store.today;
  if (!today) return;
  const line = today.lines.find((row) => row.id === lineId);
  if (!line || line.removed) return;
  const lines = today.lines.map((row) =>
    row.id === lineId ? { ...row, removed: true, kept: false } : row,
  );
  const rejected = [{ dateKey: today.dateKey, text: line.text }, ...store.rejected];
  const saved = store.saved.filter((row) => !nearDuplicate(row.text, line.text));
  persist({ ...store, today: { ...today, lines }, rejected, saved });
}

export function undoDismissAffirmation(lineId: string) {
  const store = loadAffirmations();
  const today = store.today;
  if (!today) return;
  const line = today.lines.find((row) => row.id === lineId);
  if (!line) return;
  const lines = today.lines.map((row) => (row.id === lineId ? { ...row, removed: false } : row));
  const rejected = store.rejected.filter(
    (row) => !(row.dateKey === today.dateKey && nearDuplicate(row.text, line.text)),
  );
  persist({ ...store, today: { ...today, lines }, rejected });
}

export function visibleAffirmationLines(store = loadAffirmations()): AffirmationLine[] {
  const today = localDateKey();
  if (!store.today || store.today.dateKey !== today) return [];
  return store.today.lines;
}

export function todayNarration(store = loadAffirmations()): AffirmationNarrationMeta {
  const today = localDateKey();
  if (store.narration?.dateKey === today) return store.narration;
  return emptyNarration(today);
}

export function patchAffirmationNarration(
  patch: Partial<AffirmationNarrationMeta>,
): AffirmationNarrationMeta {
  const store = loadAffirmations();
  const today = localDateKey();
  const base =
    store.narration?.dateKey === today ? store.narration : emptyNarration(today);
  const next: AffirmationNarrationMeta = {
    ...base,
    ...patch,
    dateKey: today,
  };
  persist({ ...store, narration: next });
  return next;
}

export function estimateAffirmationNarrationCredits(texts: string[]): number {
  const chars = texts
    .map((t) => t.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join(" ")
    .length;
  if (!chars) return 0;
  /* Same chars-per-credit as Standard (Speechify) meditation voice. */
  const CHARS_PER_CREDIT = 1800;
  return Math.max(1, Math.ceil(chars / CHARS_PER_CREDIT));
}

export const AFFIRMATIONS_CREATE_KEY = "mm_affirmations_create_v1";

export function armAffirmationMeditation(lines: string[]) {
  if (typeof window === "undefined") return;
  sessionStorage.setItem(
    AFFIRMATIONS_CREATE_KEY,
    JSON.stringify({ lines: lines.map((line) => line.trim()).filter(Boolean) }),
  );
}

export function readAffirmationMeditation(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = sessionStorage.getItem(AFFIRMATIONS_CREATE_KEY);
    const parsed = raw ? (JSON.parse(raw) as { lines?: unknown }) : null;
    sessionStorage.removeItem(AFFIRMATIONS_CREATE_KEY);
    return Array.isArray(parsed?.lines)
      ? parsed.lines.filter((line): line is string => typeof line === "string" && Boolean(line.trim()))
      : [];
  } catch {
    return [];
  }
}
