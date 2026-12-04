/**
 * Life area colour palette (consciously-lifearea-colours-heal-guides-v2).
 * Eight fixed colours — light card + deep partner + horizontal gradient.
 * Was: navy variations assigned by creation order (unused).
 */

export const LIFE_AREA_COLOR_IDS = [
  "mist",
  "sage",
  "blush",
  "lavender",
  "clay",
  "teal",
  "butter",
  "stone",
] as const;

export type LifeAreaColorId = (typeof LIFE_AREA_COLOR_IDS)[number];

export type LifeAreaColorToken = {
  id: LifeAreaColorId;
  label: string;
  /** Soft card fill (flat chips / mid of gradient). */
  light: string;
  /** Slightly deeper than light — gradient left edge. */
  lightDeep: string;
  /** Slightly lighter than light — gradient right edge. */
  lightLift: string;
  /** Deep partner for text, dots, progress, icons on the light colour. */
  deep: string;
  /** Paisley / pattern tint (deeper than card, low opacity). */
  pattern: string;
};

export const LIFE_AREA_COLORS: Record<LifeAreaColorId, LifeAreaColorToken> = {
  mist: {
    id: "mist",
    label: "Mist",
    light: "#D5E0EC",
    lightDeep: "#C5D4E4",
    lightLift: "#E2EAF2",
    deep: "#3D5A73",
    pattern: "#9BB0C4",
  },
  sage: {
    id: "sage",
    label: "Sage",
    light: "#D6E2D7",
    lightDeep: "#C5D6C7",
    lightLift: "#E3EDE4",
    deep: "#3F5C45",
    pattern: "#9BB4A0",
  },
  blush: {
    id: "blush",
    label: "Blush",
    light: "#E8D6D9",
    lightDeep: "#DCC6CA",
    lightLift: "#F0E4E6",
    deep: "#6B454C",
    pattern: "#C4A0A6",
  },
  lavender: {
    id: "lavender",
    label: "Lavender",
    light: "#DDD6E8",
    lightDeep: "#CFC5DE",
    lightLift: "#E9E4F0",
    deep: "#5A4A72",
    pattern: "#B0A3C4",
  },
  clay: {
    id: "clay",
    label: "Clay",
    light: "#E8D6C8",
    lightDeep: "#DCC6B4",
    lightLift: "#F0E5DA",
    deep: "#6B4E3A",
    pattern: "#C4A890",
  },
  teal: {
    id: "teal",
    label: "Teal",
    light: "#D0E2DF",
    lightDeep: "#BCD4D0",
    lightLift: "#DFECEA",
    deep: "#3A5F5A",
    pattern: "#92B4AE",
  },
  butter: {
    id: "butter",
    label: "Butter",
    light: "#EBE2C8",
    lightDeep: "#E0D4B4",
    lightLift: "#F3ECD8",
    deep: "#6B5C32",
    pattern: "#C4B888",
  },
  stone: {
    id: "stone",
    label: "Stone",
    light: "#DED9D2",
    lightDeep: "#D0C9C0",
    lightLift: "#E8E4DE",
    deep: "#5A554E",
    pattern: "#B0AAA2",
  },
};

export const LIFE_AREA_COLOR_LIST: LifeAreaColorToken[] = LIFE_AREA_COLOR_IDS.map(
  (id) => LIFE_AREA_COLORS[id],
);

/** @deprecated Prefer LIFE_AREA_COLORS / lifeAreaColorToken. */
export const LIFE_AREA_CARD_PALETTE_LIGHT = LIFE_AREA_COLOR_LIST.map(
  (c) => c.light,
);
/** @deprecated */
export const LIFE_AREA_CARD_PALETTE_DARK = LIFE_AREA_COLOR_LIST.map(
  (c) => c.deep,
);
/** @deprecated */
export const LIFE_AREA_CARD_PALETTE = LIFE_AREA_CARD_PALETTE_LIGHT;

export function isLifeAreaColorId(raw: unknown): raw is LifeAreaColorId {
  return (
    typeof raw === "string" &&
    (LIFE_AREA_COLOR_IDS as readonly string[]).includes(raw)
  );
}

export function lifeAreaColorToken(
  id: LifeAreaColorId | string | null | undefined,
): LifeAreaColorToken {
  if (isLifeAreaColorId(id)) return LIFE_AREA_COLORS[id];
  return LIFE_AREA_COLORS.mist;
}

/** Horizontal card/tile gradient: deeper left → light mid → slight lift right. */
export function lifeAreaCardGradient(
  id: LifeAreaColorId | string | null | undefined,
): string {
  const c = lifeAreaColorToken(id);
  return `linear-gradient(90deg, ${c.lightDeep} 0%, ${c.light} 55%, ${c.lightLift} 100%)`;
}

export function lifeAreaCardBackground(creationIndex: number): string {
  const i =
    ((creationIndex % LIFE_AREA_COLOR_IDS.length) +
      LIFE_AREA_COLOR_IDS.length) %
    LIFE_AREA_COLOR_IDS.length;
  return LIFE_AREA_COLORS[LIFE_AREA_COLOR_IDS[i]!].light;
}

export function lifeAreaCardBackgroundDark(creationIndex: number): string {
  const i =
    ((creationIndex % LIFE_AREA_COLOR_IDS.length) +
      LIFE_AREA_COLOR_IDS.length) %
    LIFE_AREA_COLOR_IDS.length;
  return LIFE_AREA_COLORS[LIFE_AREA_COLOR_IDS[i]!].deep;
}

export function lifeAreaCardBgVars(creationIndex: number): React.CSSProperties {
  const id = LIFE_AREA_COLOR_IDS[
    ((creationIndex % LIFE_AREA_COLOR_IDS.length) +
      LIFE_AREA_COLOR_IDS.length) %
      LIFE_AREA_COLOR_IDS.length
  ]!;
  const c = LIFE_AREA_COLORS[id];
  return {
    ["--life-area-bg" as string]: c.light,
    ["--life-area-bg-dark" as string]: c.deep,
    ["--life-area-gradient" as string]: lifeAreaCardGradient(id),
    ["--life-area-deep" as string]: c.deep,
  };
}

export function lifeAreaColorCssVars(
  id: LifeAreaColorId | string | null | undefined,
): React.CSSProperties {
  const c = lifeAreaColorToken(id);
  return {
    ["--life-area-bg" as string]: c.light,
    ["--life-area-bg-deep" as string]: c.lightDeep,
    ["--life-area-bg-lift" as string]: c.lightLift,
    ["--life-area-gradient" as string]: lifeAreaCardGradient(id),
    ["--life-area-deep" as string]: c.deep,
    ["--life-area-pattern" as string]: c.pattern,
  };
}

/** Next unused colour for a new life area (cycles after all eight are taken). */
export function nextLifeAreaColorId(
  used: Iterable<string | null | undefined>,
): LifeAreaColorId {
  const taken = new Set<string>();
  for (const u of used) {
    if (isLifeAreaColorId(u)) taken.add(u);
  }
  for (const id of LIFE_AREA_COLOR_IDS) {
    if (!taken.has(id)) return id;
  }
  return LIFE_AREA_COLOR_IDS[taken.size % LIFE_AREA_COLOR_IDS.length]!;
}

/**
 * Assign distinct colours to areas missing colorId, in current order.
 * Returns a new array only when something changed.
 */
export function ensureLifeAreaColors<
  T extends { colorId?: string | null; cardColor?: string | null },
>(dreams: T[]): T[] {
  let changed = false;
  const used = new Set<string>();
  const out = dreams.map((d) => {
    const existing =
      (isLifeAreaColorId(d.colorId) ? d.colorId : null) ||
      (isLifeAreaColorId(d.cardColor) ? d.cardColor : null);
    if (existing && !used.has(existing)) {
      used.add(existing);
      if (d.colorId === existing) return d;
      changed = true;
      return { ...d, colorId: existing };
    }
    const id = nextLifeAreaColorId(used);
    used.add(id);
    changed = true;
    return { ...d, colorId: id };
  });
  return changed ? out : dreams;
}
