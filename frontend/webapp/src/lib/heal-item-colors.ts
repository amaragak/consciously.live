/**
 * Heal item colour presets (consciously-heal-item-colours-v2 + colour-order).
 * Same eight life-area tokens; assignment order differs from life areas.
 * Item heroes: flat dark gradient (consciously-heal-item-hero-flat) — no paisley.
 */

import {
  isLifeAreaColorId,
  lifeAreaColorToken,
  lifeAreaHeroFlatGradient,
  type LifeAreaColorId,
} from "@/lib/ideate-life-area-colors";

/** Assignment / display order (colour-order pack). */
export const HEAL_ITEM_COLOR_ORDER = [
  "mist",
  "lavender",
  "teal",
  "blush",
  "clay",
  "butter",
  "stone",
  "sage",
] as const satisfies readonly LifeAreaColorId[];

export type HealItemColorId = (typeof HEAL_ITEM_COLOR_ORDER)[number];

/* Was: solid base under paisley tile (consciously-heal-item-colours-v2).
   Replaced by life-area heroDark tokens + flat gradient (item-hero-flat).
const HEAL_ITEM_HERO_BASE: Record<LifeAreaColorId, string> = {
  mist: "#1E232E",
  lavender: "#2D2636",
  teal: "#162D2C",
  blush: "#37231F",
  clay: "#36231B",
  butter: "#2E2815",
  stone: "#292824",
  sage: "#1D2D1C",
};
*/

/**
 * Flat linear hero background for a Heal item (no paisley).
 * Mist included — same treatment as other colours.
 */
export function healItemHeroGradient(
  id: LifeAreaColorId | string | null | undefined,
): string {
  return lifeAreaHeroFlatGradient(id);
}

/** Fallback / solid left-edge tone (also used under the gradient). */
export function healItemHeroBase(
  id: LifeAreaColorId | string | null | undefined,
): string {
  return lifeAreaColorToken(id).heroDark;
}

/* Was: per-colour dark paisley tiles (consciously-heal-item-colours-v2).
   Item heroes no longer use paisley (consciously-heal-item-hero-flat).
   Files under /patterns/paisley-dark/ left unused; overview navy paisley stays.
export function healItemPaisleyUrl(
  id: LifeAreaColorId | string | null | undefined,
): string {
  const color = isLifeAreaColorId(id) ? id : "mist";
  if (color === "mist") return "/patterns/paisley-dark-duotone.webp";
  return `/patterns/paisley-dark/paisley-dark-${color}.webp`;
}
*/

export function healItemColorLabel(
  id: LifeAreaColorId | string | null | undefined,
): string {
  return lifeAreaColorToken(id).label;
}

export function healItemColorDeep(
  id: LifeAreaColorId | string | null | undefined,
): string {
  return lifeAreaColorToken(id).deep;
}

export function normalizeHealItemColorId(
  raw: unknown,
): LifeAreaColorId | null {
  return isLifeAreaColorId(raw) ? raw : null;
}

type ColorBearing = {
  colorId?: LifeAreaColorId | string | null;
  status?: string;
};

/** Colours in use by active items only (resting don’t count). */
export function activeHealColorCounts(
  items: readonly ColorBearing[],
): Map<LifeAreaColorId, number> {
  const counts = new Map<LifeAreaColorId, number>();
  for (const id of HEAL_ITEM_COLOR_ORDER) counts.set(id, 0);
  for (const item of items) {
    if (item.status !== "active") continue;
    const id = normalizeHealItemColorId(item.colorId);
    if (!id) continue;
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return counts;
}

/**
 * Next colour for a new / unassigned item:
 * first unused among active, else fewest active (earliest in order on a tie).
 */
export function nextHealItemColorId(
  items: readonly ColorBearing[],
): LifeAreaColorId {
  const counts = activeHealColorCounts(items);
  for (const id of HEAL_ITEM_COLOR_ORDER) {
    if ((counts.get(id) ?? 0) === 0) return id;
  }
  let best: LifeAreaColorId = HEAL_ITEM_COLOR_ORDER[0];
  let bestCount = Number.POSITIVE_INFINITY;
  for (const id of HEAL_ITEM_COLOR_ORDER) {
    const n = counts.get(id) ?? 0;
    if (n < bestCount) {
      best = id;
      bestCount = n;
    }
  }
  return best;
}

/**
 * One-off: assign colourId to items missing it, oldest first, same rule.
 * Items that already have a colour keep it (including user picks).
 */
export function ensureHealItemColors<
  T extends {
    colorId?: LifeAreaColorId | string | null;
    status?: string;
    createdAt?: string;
  },
>(items: T[]): T[] {
  const missing = items
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => !normalizeHealItemColorId(item.colorId))
    .sort((a, b) =>
      (a.item.createdAt ?? "").localeCompare(b.item.createdAt ?? ""),
    );
  if (!missing.length) return items;

  const working = items.map((item) => ({ ...item }));
  let changed = false;
  for (const { index } of missing) {
    const id = nextHealItemColorId(working);
    working[index] = { ...working[index]!, colorId: id };
    changed = true;
  }
  return changed ? working : items;
}
