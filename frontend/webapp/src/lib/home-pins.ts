/**
 * Home pinned shortcuts (consciously-home-pinned). Account-scoped + Ideate cloud.
 */

import {
  readAccountLocalStorage,
  writeAccountLocalStorage,
} from "@/lib/account-scoped-storage";
import { pushAppToast } from "@/lib/app-toast";
/* scheduleIdeateCloudPush imported lazily in persist() to avoid a cycle
   with ideate-cloud.ts (which reads homePins into the Manifest bundle). */

const LS_KEY = "mm_home_pins_v1";
const EVENT = "mm-home-pins-changed";
export const HOME_PIN_MAX = 3;

export type HomePinKind =
  | "story"
  | "affirmations"
  | "meditation"
  | "life_area"
  | "heal"
  | "vision_board"
  | "journal_shortcut"
  /* Foundations pins (consciously-home-hero-pins) */
  | "daily_quote"
  | "daily_question"
  | "values";

export type HomePin =
  | { id: string; kind: "story"; pinnedAt: string }
  | { id: string; kind: "affirmations"; pinnedAt: string }
  | { id: string; kind: "vision_board"; pinnedAt: string }
  | { id: string; kind: "daily_quote"; pinnedAt: string }
  | { id: string; kind: "daily_question"; pinnedAt: string }
  | { id: string; kind: "values"; pinnedAt: string }
  | {
      id: string;
      kind: "meditation";
      pinnedAt: string;
      meditationKey: string;
      title: string;
      coverImageUrl?: string | null;
      speakerName?: string | null;
      durationSeconds?: number | null;
    }
  | {
      id: string;
      kind: "life_area";
      pinnedAt: string;
      dreamId: string;
    }
  | {
      id: string;
      kind: "heal";
      pinnedAt: string;
      healItemId: string;
    }
  | {
      id: string;
      kind: "journal_shortcut";
      pinnedAt: string;
      writingType: "journal" | "gratitude" | "morning_pages" | "thought";
    };

export type HomePinsStore = {
  v: 1;
  pins: HomePin[];
};

function emptyStore(): HomePinsStore {
  return { v: 1, pins: [] };
}

function newPinId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `pin_${crypto.randomUUID()}`;
  }
  return `pin_${Date.now().toString(36)}`;
}

function asPin(raw: unknown): HomePin | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const kind = o.kind;
  const pinnedAt =
    typeof o.pinnedAt === "string" ? o.pinnedAt : new Date().toISOString();
  const id = typeof o.id === "string" && o.id ? o.id : newPinId();
  if (
    kind === "story" ||
    kind === "affirmations" ||
    kind === "vision_board" ||
    kind === "daily_quote" ||
    kind === "daily_question" ||
    kind === "values"
  ) {
    return { id, kind, pinnedAt };
  }
  if (kind === "meditation") {
    const meditationKey =
      typeof o.meditationKey === "string" ? o.meditationKey.trim() : "";
    if (!meditationKey) return null;
    return {
      id,
      kind,
      pinnedAt,
      meditationKey,
      title: typeof o.title === "string" ? o.title : "Meditation",
      coverImageUrl:
        typeof o.coverImageUrl === "string" ? o.coverImageUrl : null,
      speakerName: typeof o.speakerName === "string" ? o.speakerName : null,
      durationSeconds:
        typeof o.durationSeconds === "number" ? o.durationSeconds : null,
    };
  }
  if (kind === "life_area") {
    const dreamId = typeof o.dreamId === "string" ? o.dreamId.trim() : "";
    if (!dreamId) return null;
    return { id, kind, pinnedAt, dreamId };
  }
  if (kind === "heal") {
    const healItemId =
      typeof o.healItemId === "string" ? o.healItemId.trim() : "";
    if (!healItemId) return null;
    return { id, kind, pinnedAt, healItemId };
  }
  if (kind === "journal_shortcut") {
    const writingType = o.writingType;
    if (
      writingType !== "journal" &&
      writingType !== "gratitude" &&
      writingType !== "morning_pages" &&
      writingType !== "thought"
    ) {
      return null;
    }
    return { id, kind, pinnedAt, writingType };
  }
  return null;
}

export function normalizeHomePinsStore(raw: unknown): HomePinsStore {
  if (!raw || typeof raw !== "object") return emptyStore();
  const o = raw as Record<string, unknown>;
  const pins = Array.isArray(o.pins)
    ? o.pins.map(asPin).filter((p): p is HomePin => Boolean(p)).slice(0, HOME_PIN_MAX)
    : [];
  return { v: 1, pins };
}

let memory: HomePinsStore | null = null;

function emit() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(EVENT));
}

export function subscribeHomePins(cb: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
}

export function loadHomePinsStore(): HomePinsStore {
  if (memory) return memory;
  const raw = readAccountLocalStorage(LS_KEY);
  if (!raw) {
    memory = emptyStore();
    return memory;
  }
  try {
    memory = normalizeHomePinsStore(JSON.parse(raw));
    return memory;
  } catch {
    memory = emptyStore();
    return memory;
  }
}

function persist(next: HomePinsStore, opts?: { cloud?: boolean }) {
  memory = next;
  writeAccountLocalStorage(LS_KEY, JSON.stringify(next));
  emit();
  if (opts?.cloud !== false) {
    void import("@/lib/ideate-cloud")
      .then((m) => {
        try {
          m.scheduleIdeateCloudPush();
        } catch {
          /* */
        }
      })
      .catch(() => {
        /* */
      });
  }
}

/** Apply cloud / device snapshot without scheduling another push. */
export function applyHomePinsStore(raw: unknown): void {
  memory = normalizeHomePinsStore(raw);
  writeAccountLocalStorage(LS_KEY, JSON.stringify(memory));
  emit();
}

export function homePinsSnapshot(): HomePinsStore {
  return loadHomePinsStore();
}

export function isSingletonPinned(
  kind:
    | "story"
    | "affirmations"
    | "vision_board"
    | "daily_quote"
    | "daily_question"
    | "values",
): boolean {
  return loadHomePinsStore().pins.some((p) => p.kind === kind);
}

export function isMeditationPinned(meditationKey: string): boolean {
  return loadHomePinsStore().pins.some(
    (p) => p.kind === "meditation" && p.meditationKey === meditationKey,
  );
}

export function isLifeAreaPinned(dreamId: string): boolean {
  return loadHomePinsStore().pins.some(
    (p) => p.kind === "life_area" && p.dreamId === dreamId,
  );
}

export function isHealPinned(healItemId: string): boolean {
  return loadHomePinsStore().pins.some(
    (p) => p.kind === "heal" && p.healItemId === healItemId,
  );
}

export function isJournalShortcutPinned(
  writingType: "journal" | "gratitude" | "morning_pages" | "thought",
): boolean {
  return loadHomePinsStore().pins.some(
    (p) => p.kind === "journal_shortcut" && p.writingType === writingType,
  );
}

function canAdd(): boolean {
  return loadHomePinsStore().pins.length < HOME_PIN_MAX;
}

/** Draft pin before id / pinnedAt are assigned. */
export type HomePinDraft = {
  [K in HomePin["kind"]]: Omit<Extract<HomePin, { kind: K }>, "id" | "pinnedAt"> & {
    id?: string;
    pinnedAt?: string;
  };
}[HomePin["kind"]];

export function pinHomeItem(
  pin: HomePinDraft,
): { ok: true } | { ok: false; reason: "full" | "duplicate" } {
  const store = loadHomePinsStore();
  if (store.pins.length >= HOME_PIN_MAX) return { ok: false, reason: "full" };
  const nextPin = {
    ...pin,
    id: pin.id ?? newPinId(),
    pinnedAt: pin.pinnedAt ?? new Date().toISOString(),
  } as HomePin;
  if (
    nextPin.kind === "story" ||
    nextPin.kind === "affirmations" ||
    nextPin.kind === "vision_board" ||
    nextPin.kind === "daily_quote" ||
    nextPin.kind === "daily_question" ||
    nextPin.kind === "values"
  ) {
    if (store.pins.some((p) => p.kind === nextPin.kind)) {
      return { ok: false, reason: "duplicate" };
    }
  } else if (nextPin.kind === "meditation") {
    if (store.pins.some((p) => p.kind === "meditation" && p.meditationKey === nextPin.meditationKey)) {
      return { ok: false, reason: "duplicate" };
    }
  } else if (nextPin.kind === "life_area") {
    if (store.pins.some((p) => p.kind === "life_area" && p.dreamId === nextPin.dreamId)) {
      return { ok: false, reason: "duplicate" };
    }
  } else if (nextPin.kind === "heal") {
    if (store.pins.some((p) => p.kind === "heal" && p.healItemId === nextPin.healItemId)) {
      return { ok: false, reason: "duplicate" };
    }
  } else if (nextPin.kind === "journal_shortcut") {
    if (
      store.pins.some(
        (p) =>
          p.kind === "journal_shortcut" && p.writingType === nextPin.writingType,
      )
    ) {
      return { ok: false, reason: "duplicate" };
    }
  }
  if (!canAdd()) return { ok: false, reason: "full" };
  persist({ v: 1, pins: [...store.pins, nextPin] });
  return { ok: true };
}

export function unpinHomeById(pinId: string): void {
  const store = loadHomePinsStore();
  persist({ v: 1, pins: store.pins.filter((p) => p.id !== pinId) });
}

export function unpinMeditation(meditationKey: string): void {
  const store = loadHomePinsStore();
  persist({
    v: 1,
    pins: store.pins.filter(
      (p) => !(p.kind === "meditation" && p.meditationKey === meditationKey),
    ),
  });
}

export function unpinLifeArea(dreamId: string): void {
  const store = loadHomePinsStore();
  persist({
    v: 1,
    pins: store.pins.filter(
      (p) => !(p.kind === "life_area" && p.dreamId === dreamId),
    ),
  });
}

export function unpinHeal(healItemId: string): void {
  const store = loadHomePinsStore();
  persist({
    v: 1,
    pins: store.pins.filter(
      (p) => !(p.kind === "heal" && p.healItemId === healItemId),
    ),
  });
}

/** Drop pins whose targets no longer exist. */
export function pruneHomePins(opts: {
  dreamIds: Set<string>;
  healIds: Set<string>;
  meditationKeys?: Set<string>;
  hasQuotes?: boolean;
  hasQuestions?: boolean;
  hasValues?: boolean;
}): void {
  const store = loadHomePinsStore();
  const next = store.pins.filter((p) => {
    if (p.kind === "life_area") return opts.dreamIds.has(p.dreamId);
    if (p.kind === "heal") return opts.healIds.has(p.healItemId);
    if (p.kind === "meditation" && opts.meditationKeys) {
      return opts.meditationKeys.has(p.meditationKey);
    }
    if (p.kind === "daily_quote") return opts.hasQuotes !== false;
    if (p.kind === "daily_question") return opts.hasQuestions !== false;
    if (p.kind === "values") return opts.hasValues !== false;
    return true;
  });
  if (next.length !== store.pins.length) {
    persist({ v: 1, pins: next });
  }
}

/** Pin from an item menu; toast when already at the cap. */
export function tryPinHomeOrToast(pin: HomePinDraft): boolean {
  const result = pinHomeItem(pin);
  if (result.ok) return true;
  if (result.reason === "full") {
    pushAppToast("You can pin up to 3. Remove one from Home first.");
  }
  return false;
}
