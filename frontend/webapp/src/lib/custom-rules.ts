/**
 * Per-user custom meditation rules (consciously-custom-rules-vb-collapse).
 * Plain sentences every meditation can follow.
 * Per-rule Always add: consciously-custom-rules-always-add.
 */

import {
  accountStorageScope,
  readAccountLocalStorage,
  writeAccountLocalStorage,
} from "@/lib/account-scoped-storage";

const LS_KEY = "mm_custom_rules_v1";

export type CustomRule = {
  id: string;
  text: string;
  createdAt: string;
  updatedAt: string;
  /** Attach automatically to every new Create meditation. */
  alwaysAdd: boolean;
};

export type CustomRulesStoreV1 = {
  v: 1;
  rules: CustomRule[];
  /**
   * Legacy global toggle (consciously-custom-rules-vb-collapse).
   * Kept for one-shot migration into per-rule `alwaysAdd`; UI commented out
   * (consciously-custom-rules-always-add).
   */
  useInEveryNewMeditation: boolean;
};

const listeners = new Set<() => void>();

/** Stable snapshot for useSyncExternalStore (was: new object every load → crash). */
let memoryStore: CustomRulesStoreV1 | null = null;
let memoryScope: string | null = null;

function safeIso(): string {
  try {
    return new Date().toISOString();
  } catch {
    return "1970-01-01T00:00:00.000Z";
  }
}

function newId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `rule_${crypto.randomUUID()}`;
  }
  return `rule_${Math.random().toString(16).slice(2)}_${Date.now().toString(16)}`;
}

export function emptyCustomRulesStore(): CustomRulesStoreV1 {
  return { v: 1, rules: [], useInEveryNewMeditation: true };
}

function parseCustomRulesStore(raw: string | null): CustomRulesStoreV1 {
  if (!raw) return emptyCustomRulesStore();
  try {
    const parsed = JSON.parse(raw) as Partial<CustomRulesStoreV1> & {
      rules?: Array<Partial<CustomRule> & { alwaysAdd?: unknown }>;
    };
    if (parsed?.v !== 1 || !Array.isArray(parsed.rules)) {
      return emptyCustomRulesStore();
    }
    const legacyEvery = parsed.useInEveryNewMeditation !== false;
    const hasAlwaysAddField = parsed.rules.some(
      (row) => row && typeof row === "object" && "alwaysAdd" in row,
    );
    const rules: CustomRule[] = [];
    for (const row of parsed.rules) {
      if (!row || typeof row !== "object") continue;
      if (typeof row.id !== "string" || typeof row.text !== "string") continue;
      const text = row.text.trim();
      if (!text) continue;
      const alwaysAdd =
        typeof row.alwaysAdd === "boolean"
          ? row.alwaysAdd
          : hasAlwaysAddField
            ? false
            : legacyEvery;
      rules.push({
        id: row.id,
        text,
        createdAt: typeof row.createdAt === "string" ? row.createdAt : safeIso(),
        updatedAt: typeof row.updatedAt === "string" ? row.updatedAt : safeIso(),
        alwaysAdd,
      });
    }
    return {
      v: 1,
      rules,
      useInEveryNewMeditation: legacyEvery,
    };
  } catch {
    return emptyCustomRulesStore();
  }
}

export function loadCustomRulesStore(): CustomRulesStoreV1 {
  const scope = accountStorageScope();
  if (memoryStore && memoryScope === scope) return memoryStore;
  const next = parseCustomRulesStore(readAccountLocalStorage(LS_KEY));
  memoryStore = next;
  memoryScope = scope;
  return next;
}

export function saveCustomRulesStore(store: CustomRulesStoreV1): void {
  memoryStore = store;
  memoryScope = accountStorageScope();
  writeAccountLocalStorage(LS_KEY, JSON.stringify(store));
  for (const fn of listeners) fn();
}

export function subscribeCustomRules(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function customRulesCountLabel(n: number): string {
  if (n <= 0) return "No rules yet";
  return n === 1 ? "1 rule" : `${n} rules`;
}

export function alwaysAddCustomRuleIds(
  store: CustomRulesStoreV1 = loadCustomRulesStore(),
): string[] {
  return store.rules.filter((r) => r.alwaysAdd).map((r) => r.id);
}

export function addCustomRule(
  text: string,
  opts?: { alwaysAdd?: boolean },
): CustomRulesStoreV1 {
  const trimmed = text.trim();
  const store = loadCustomRulesStore();
  if (!trimmed) return store;
  const now = safeIso();
  const next: CustomRulesStoreV1 = {
    ...store,
    rules: [
      ...store.rules,
      {
        id: newId(),
        text: trimmed,
        createdAt: now,
        updatedAt: now,
        alwaysAdd: opts?.alwaysAdd === true,
      },
    ],
  };
  saveCustomRulesStore(next);
  return next;
}

export function updateCustomRule(
  id: string,
  text: string,
): CustomRulesStoreV1 {
  const trimmed = text.trim();
  const store = loadCustomRulesStore();
  if (!trimmed) return deleteCustomRule(id);
  const next: CustomRulesStoreV1 = {
    ...store,
    rules: store.rules.map((r) =>
      r.id === id ? { ...r, text: trimmed, updatedAt: safeIso() } : r,
    ),
  };
  saveCustomRulesStore(next);
  return next;
}

export function setCustomRuleAlwaysAdd(
  id: string,
  alwaysAdd: boolean,
): CustomRulesStoreV1 {
  const store = loadCustomRulesStore();
  const next: CustomRulesStoreV1 = {
    ...store,
    rules: store.rules.map((r) =>
      r.id === id ? { ...r, alwaysAdd, updatedAt: safeIso() } : r,
    ),
  };
  saveCustomRulesStore(next);
  return next;
}

export function deleteCustomRule(id: string): CustomRulesStoreV1 {
  const store = loadCustomRulesStore();
  const next = {
    ...store,
    rules: store.rules.filter((r) => r.id !== id),
  };
  saveCustomRulesStore(next);
  return next;
}

/** @deprecated Prefer per-rule Always add (consciously-custom-rules-always-add). */
export function setUseCustomRulesInEveryNew(on: boolean): CustomRulesStoreV1 {
  const store = loadCustomRulesStore();
  const next = { ...store, useInEveryNewMeditation: on };
  saveCustomRulesStore(next);
  return next;
}

export function customRulesPromptBlock(
  store: CustomRulesStoreV1 = loadCustomRulesStore(),
  ruleIds?: readonly string[] | null,
): string | null {
  const selected =
    ruleIds && ruleIds.length > 0
      ? store.rules.filter((r) => ruleIds.includes(r.id))
      : ruleIds
        ? []
        : store.rules;
  if (!selected.length) return null;
  const lines = selected.map((r, i) => `${i + 1}. ${r.text}`);
  return [
    "Custom rules (follow every one in the script and any movement / posture instructions):",
    ...lines,
  ].join("\n");
}

/** Lasting personal constraint heuristic for Shape chat offer. */
export function extractCustomRuleCandidate(
  text: string,
): string | null {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length < 12 || t.length > 180) return null;
  if (
    !/\b(i (can't|cannot|won't|dont|don't|never)|no breath|asthma|knee|back|pregnant|dizziness|vertigo|blood pressure|injury|disabled|disability|wheelchair|chronic)\b/i.test(
      t,
    )
  ) {
    return null;
  }
  // Prefer a short clause if there's a clear sentence.
  const sentence = t.split(/(?<=[.!?])\s+/)[0]?.trim() || t;
  return sentence.slice(0, 160);
}

/** Debug: storage scope so tests can assert account isolation. */
export function customRulesStorageScope(): string {
  return accountStorageScope();
}

export function sameCustomRuleIdSet(
  a: readonly string[],
  b: readonly string[],
): boolean {
  if (a.length !== b.length) return false;
  const sb = new Set(b);
  return a.every((id) => sb.has(id));
}
