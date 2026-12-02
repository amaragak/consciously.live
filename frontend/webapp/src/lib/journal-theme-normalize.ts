/**
 * Theme string cleaning for automatic journal tagging
 * (consciously-journal-themes).
 */

const THEME_STOPLIST = new Set([
  "life",
  "feelings",
  "feeling",
  "work",
  "day",
  "today",
  "things",
  "stuff",
  "thoughts",
  "thinking",
  "everything",
  "nothing",
  "general",
  "misc",
  "miscellaneous",
  "introduction",
  "greeting",
  "hello",
  "test",
  "testing",
]);

/** Very common plural → singular endings (safety net, not a full stemmer). */
const PLURAL_MAP: Array<[RegExp, string]> = [
  [/ies$/i, "y"],
  [/ses$/i, "s"],
  [/xes$/i, "x"],
  [/zes$/i, "z"],
  [/ches$/i, "ch"],
  [/shes$/i, "sh"],
  [/s$/i, ""],
];

function singularizeWord(word: string): string {
  const w = word.trim();
  if (w.length < 4) return w;
  if (/ss$/i.test(w) || /us$/i.test(w) || /is$/i.test(w)) return w;
  for (const [re, rep] of PLURAL_MAP) {
    if (re.test(w)) {
      const next = w.replace(re, rep);
      if (next.length >= 2) return next;
    }
  }
  return w;
}

/**
 * Clean a raw theme for storage: lowercase, trim, drop leading "my",
 * hyphenate multi-word breakups, singularize last word.
 */
export function canonicalizeThemeKey(raw: string): string {
  let s = raw.replace(/\s+/g, " ").trim().toLowerCase();
  if (!s) return "";
  s = s.replace(/^my\s+/i, "");
  // "break up" / "breakup" → "break-up"
  s = s.replace(/\bbreak\s*[- ]?\s*ups?\b/g, "break-up");
  s = s.replace(/\s+/g, " ").trim();
  // Prefer hyphens for short 2-word compounds already hyphenated or jammed
  if (/^[a-z]+[a-z]$/i.test(s.replace(/-/g, "")) && !s.includes(" ") && s.length > 8) {
    /* leave jammed words; model should hyphenate */
  }
  const parts = s.split(" ").map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) return "";
  if (parts.length === 1) {
    const one = singularizeWord(parts[0]!.replace(/_/g, "-"));
    return one;
  }
  // Keep spaces as spaces in canonical key except known compounds handled above
  const last = singularizeWord(parts[parts.length - 1]!);
  return [...parts.slice(0, -1), last].join(" ");
}

export function isStoppedTheme(key: string): boolean {
  const k = canonicalizeThemeKey(key);
  if (!k) return true;
  if (THEME_STOPLIST.has(k)) return true;
  if (THEME_STOPLIST.has(k.replace(/-/g, " "))) return true;
  return false;
}

/** Display form: sentence case ("the album" → "The album"). */
export function themeDisplayName(raw: string): string {
  const key = canonicalizeThemeKey(raw) || raw.trim();
  if (!key) return "";
  return key.replace(/^./, (c) => c.toUpperCase());
}

export function filterAndCanonicalizeThemes(
  themes: Array<{ theme: string; sentences: string[]; tone: number }>,
  max = 5,
): Array<{ theme: string; sentences: string[]; tone: number }> {
  const out: Array<{ theme: string; sentences: string[]; tone: number }> = [];
  const seen = new Set<string>();
  for (const t of themes) {
    const key = canonicalizeThemeKey(t.theme);
    if (!key || isStoppedTheme(key) || seen.has(key)) continue;
    seen.add(key);
    out.push({
      theme: key,
      sentences: t.sentences,
      tone: t.tone,
    });
    if (out.length >= max) break;
  }
  return out;
}

/** Rough text change ratio 0–1 (1 = completely different). */
export function plainTextChangeRatio(prev: string, next: string): number {
  const a = prev.trim().toLowerCase().replace(/\s+/g, " ");
  const b = next.trim().toLowerCase().replace(/\s+/g, " ");
  if (!a && !b) return 0;
  if (!a || !b) return 1;
  if (a === b) return 0;
  const aw = a.split(" ");
  const bw = b.split(" ");
  const setA = new Set(aw);
  let overlap = 0;
  for (const w of bw) if (setA.has(w)) overlap += 1;
  const union = new Set([...aw, ...bw]).size;
  if (union === 0) return 0;
  const jaccard = overlap / union;
  return 1 - jaccard;
}
