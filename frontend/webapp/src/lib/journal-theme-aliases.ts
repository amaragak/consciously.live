/**
 * Theme alias map (alias → canonical). Merges/renames never rewrite entries.
 */

import { canonicalizeThemeKey } from "@/lib/journal-theme-normalize";

const KEY = "mm_journal_theme_aliases_v1";
export const JOURNAL_THEME_ALIASES_CHANGED = "mm-journal-theme-aliases-changed";

type AliasStore = {
  version: 1;
  /** alias canonical key → target canonical key */
  aliases: Record<string, string>;
  /** optional display renames for canonical keys */
  renames: Record<string, string>;
  /** linked item labels keyed by canonical theme */
  linked: Record<string, string>;
};

function empty(): AliasStore {
  return { version: 1, aliases: {}, renames: {}, linked: {} };
}

function read(): AliasStore {
  if (typeof window === "undefined") return empty();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return empty();
    const o = JSON.parse(raw) as Partial<AliasStore>;
    if (o?.version !== 1) return empty();
    return {
      version: 1,
      aliases: o.aliases && typeof o.aliases === "object" ? o.aliases : {},
      renames: o.renames && typeof o.renames === "object" ? o.renames : {},
      linked: o.linked && typeof o.linked === "object" ? o.linked : {},
    };
  } catch {
    return empty();
  }
}

function write(store: AliasStore): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
    window.dispatchEvent(new CustomEvent(JOURNAL_THEME_ALIASES_CHANGED));
  } catch {
    /* */
  }
}

export function resolveThemeCanonical(raw: string): string {
  const key = canonicalizeThemeKey(raw);
  if (!key) return "";
  const store = read();
  let cur = key;
  const seen = new Set<string>();
  while (store.aliases[cur] && !seen.has(cur)) {
    seen.add(cur);
    cur = store.aliases[cur]!;
  }
  return store.renames[cur] ? canonicalizeThemeKey(store.renames[cur]!) : cur;
}

export function themeDisplayOverride(canonical: string): string | null {
  const store = read();
  const key = canonicalizeThemeKey(canonical);
  const renamed = store.renames[key];
  return renamed?.trim() || null;
}

export function listThemeAliasesFor(canonical: string): string[] {
  const target = canonicalizeThemeKey(canonical);
  const store = read();
  return Object.entries(store.aliases)
    .filter(([, to]) => canonicalizeThemeKey(to) === target)
    .map(([from]) => from);
}

export function mergeThemeAlias(fromRaw: string, intoRaw: string): void {
  const from = canonicalizeThemeKey(fromRaw);
  const into = canonicalizeThemeKey(intoRaw);
  if (!from || !into || from === into) return;
  const store = read();
  store.aliases[from] = into;
  // Repoint aliases that pointed at `from`
  for (const [k, v] of Object.entries(store.aliases)) {
    if (canonicalizeThemeKey(v) === from) store.aliases[k] = into;
  }
  write(store);
}

export function renameTheme(canonicalRaw: string, newDisplay: string): void {
  const key = canonicalizeThemeKey(canonicalRaw);
  const next = canonicalizeThemeKey(newDisplay);
  if (!key || !next) return;
  const store = read();
  if (next === key) {
    delete store.renames[key];
  } else {
    store.renames[key] = next;
  }
  write(store);
}

export function setThemeLinkedItem(canonicalRaw: string, label: string | null): void {
  const key = canonicalizeThemeKey(canonicalRaw);
  if (!key) return;
  const store = read();
  if (!label?.trim()) delete store.linked[key];
  else store.linked[key] = label.trim();
  write(store);
}

export function getThemeLinkedItem(canonicalRaw: string): string | null {
  const key = canonicalizeThemeKey(canonicalRaw);
  return read().linked[key] ?? null;
}

export function readThemeAliasStore(): AliasStore {
  return read();
}
