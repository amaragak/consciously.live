/**
 * Per-user custom meditation rules (consciously-custom-rules-vb-collapse).
 * Plain sentences every meditation can follow.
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
};

export type CustomRulesStoreV1 = {
  v: 1;
  rules: CustomRule[];
  /** Attach rules to every new Create draft (default on). */
  useInEveryNewMeditation: boolean;
};

const listeners = new Set<() => void>();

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

export function loadCustomRulesStore(): CustomRulesStoreV1 {
  const raw = readAccountLocalStorage(LS_KEY);
  if (!raw) return emptyCustomRulesStore();
  try {
    const parsed = JSON.parse(raw) as Partial<CustomRulesStoreV1>;
    if (parsed?.v !== 1 || !Array.isArray(parsed.rules)) {
      return emptyCustomRulesStore();
    }
    const rules: CustomRule[] = [];
    for (const row of parsed.rules) {
      if (!row || typeof row !== "object") continue;
      const r = row as Partial<CustomRule>;
      if (typeof r.id !== "string" || typeof r.text !== "string") continue;
      const text = r.text.trim();
      if (!text) continue;
      rules.push({
        id: r.id,
        text,
        createdAt: typeof r.createdAt === "string" ? r.createdAt : safeIso(),
        updatedAt: typeof r.updatedAt === "string" ? r.updatedAt : safeIso(),
      });
    }
    return {
      v: 1,
      rules,
      useInEveryNewMeditation: parsed.useInEveryNewMeditation !== false,
    };
  } catch {
    return emptyCustomRulesStore();
  }
}

export function saveCustomRulesStore(store: CustomRulesStoreV1): void {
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

export function addCustomRule(text: string): CustomRulesStoreV1 {
  const trimmed = text.trim();
  const store = loadCustomRulesStore();
  if (!trimmed) return store;
  const now = safeIso();
  const next: CustomRulesStoreV1 = {
    ...store,
    rules: [
      ...store.rules,
      { id: newId(), text: trimmed, createdAt: now, updatedAt: now },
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

export function deleteCustomRule(id: string): CustomRulesStoreV1 {
  const store = loadCustomRulesStore();
  const next = {
    ...store,
    rules: store.rules.filter((r) => r.id !== id),
  };
  saveCustomRulesStore(next);
  return next;
}

export function setUseCustomRulesInEveryNew(on: boolean): CustomRulesStoreV1 {
  const store = loadCustomRulesStore();
  const next = { ...store, useInEveryNewMeditation: on };
  saveCustomRulesStore(next);
  return next;
}

export function customRulesPromptBlock(
  store: CustomRulesStoreV1 = loadCustomRulesStore(),
): string | null {
  if (!store.rules.length) return null;
  const lines = store.rules.map((r, i) => `${i + 1}. ${r.text}`);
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
