/**
 * Manifest hero foundation pins (consciously-manifest-hero-pins-v2).
 * Account-scoped + Ideate cloud (`manifestPins`).
 */

import {
  readAccountLocalStorage,
  writeAccountLocalStorage,
} from "@/lib/account-scoped-storage";

const LS_KEY = "mm_manifest_pins_v1";
const EVENT = "mm-manifest-pins-changed";
export const MANIFEST_PIN_MAX = 2;

export type ManifestPinKind =
  | "daily_quote"
  | "fixed_quote"
  | "daily_question"
  | "values";

export type ManifestPin =
  | { id: string; kind: "daily_quote"; pinnedAt: string }
  | { id: string; kind: "daily_question"; pinnedAt: string }
  | { id: string; kind: "values"; pinnedAt: string }
  | {
      id: string;
      kind: "fixed_quote";
      pinnedAt: string;
      quoteId: string;
    };

export type ManifestPinsStore = {
  v: 1;
  pins: ManifestPin[];
};

function emptyStore(): ManifestPinsStore {
  return { v: 1, pins: [] };
}

function newPinId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `mpin_${crypto.randomUUID()}`;
  }
  return `mpin_${Date.now().toString(36)}`;
}

function asPin(raw: unknown): ManifestPin | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const kind = o.kind;
  const pinnedAt =
    typeof o.pinnedAt === "string" ? o.pinnedAt : new Date().toISOString();
  const id = typeof o.id === "string" && o.id ? o.id : newPinId();
  if (
    kind === "daily_quote" ||
    kind === "daily_question" ||
    kind === "values"
  ) {
    return { id, kind, pinnedAt };
  }
  if (kind === "fixed_quote") {
    const quoteId = typeof o.quoteId === "string" ? o.quoteId.trim() : "";
    if (!quoteId) return null;
    return { id, kind, pinnedAt, quoteId };
  }
  return null;
}

export function normalizeManifestPinsStore(raw: unknown): ManifestPinsStore {
  if (!raw || typeof raw !== "object") return emptyStore();
  const o = raw as Record<string, unknown>;
  const pins = Array.isArray(o.pins)
    ? o.pins
        .map(asPin)
        .filter((p): p is ManifestPin => Boolean(p))
        .slice(0, MANIFEST_PIN_MAX)
    : [];
  return { v: 1, pins };
}

let memory: ManifestPinsStore | null = null;

function emit() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(EVENT));
}

export function subscribeManifestPins(cb: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
}

export function loadManifestPinsStore(): ManifestPinsStore {
  if (memory) return memory;
  const raw = readAccountLocalStorage(LS_KEY);
  if (!raw) {
    memory = emptyStore();
    return memory;
  }
  try {
    memory = normalizeManifestPinsStore(JSON.parse(raw));
    return memory;
  } catch {
    memory = emptyStore();
    return memory;
  }
}

function persist(next: ManifestPinsStore, opts?: { cloud?: boolean }) {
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

export function applyManifestPinsStore(raw: unknown): void {
  memory = normalizeManifestPinsStore(raw);
  writeAccountLocalStorage(LS_KEY, JSON.stringify(memory));
  emit();
}

export function manifestPinsSnapshot(): ManifestPinsStore {
  return loadManifestPinsStore();
}

export function isManifestKindPinned(
  kind: "daily_quote" | "daily_question" | "values",
): boolean {
  return loadManifestPinsStore().pins.some((p) => p.kind === kind);
}

export function isManifestFixedQuotePinned(quoteId: string): boolean {
  return loadManifestPinsStore().pins.some(
    (p) => p.kind === "fixed_quote" && p.quoteId === quoteId,
  );
}

export type ManifestPinDraft = {
  [K in ManifestPin["kind"]]: Omit<
    Extract<ManifestPin, { kind: K }>,
    "id" | "pinnedAt"
  > & {
    id?: string;
    pinnedAt?: string;
  };
}[ManifestPin["kind"]];

export function pinManifestItem(
  pin: ManifestPinDraft,
): { ok: true } | { ok: false; reason: "full" | "duplicate" } {
  const store = loadManifestPinsStore();
  if (store.pins.length >= MANIFEST_PIN_MAX) {
    return { ok: false, reason: "full" };
  }
  const nextPin = {
    ...pin,
    id: pin.id ?? newPinId(),
    pinnedAt: pin.pinnedAt ?? new Date().toISOString(),
  } as ManifestPin;
  if (
    nextPin.kind === "daily_quote" ||
    nextPin.kind === "daily_question" ||
    nextPin.kind === "values"
  ) {
    if (store.pins.some((p) => p.kind === nextPin.kind)) {
      return { ok: false, reason: "duplicate" };
    }
  } else if (nextPin.kind === "fixed_quote") {
    if (
      store.pins.some(
        (p) => p.kind === "fixed_quote" && p.quoteId === nextPin.quoteId,
      )
    ) {
      return { ok: false, reason: "duplicate" };
    }
  }
  persist({ v: 1, pins: [...store.pins, nextPin] });
  return { ok: true };
}

export function unpinManifestById(pinId: string): void {
  const store = loadManifestPinsStore();
  persist({ v: 1, pins: store.pins.filter((p) => p.id !== pinId) });
}

/** Drop pins whose foundations targets are gone. */
export function pruneManifestPins(opts: {
  quoteIds: Set<string>;
  hasQuotes: boolean;
  hasQuestions: boolean;
  hasValues: boolean;
}): void {
  const store = loadManifestPinsStore();
  const next = store.pins.filter((p) => {
    if (p.kind === "fixed_quote") return opts.quoteIds.has(p.quoteId);
    if (p.kind === "daily_quote") return opts.hasQuotes;
    if (p.kind === "daily_question") return opts.hasQuestions;
    if (p.kind === "values") return opts.hasValues;
    return true;
  });
  if (next.length !== store.pins.length) {
    persist({ v: 1, pins: next });
  }
}
