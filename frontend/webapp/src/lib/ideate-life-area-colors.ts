/**
 * Life area colour palette — same eight as Heal items.
 * Cards/chips use `deep` circles; heroes use `heroDark*` (consciously-lifeareas-dark-palette).
 * Was: light pastel card fills (consciously-lifearea-colours-heal-guides-v2).
 * Light tokens kept for legacy rows / comment-out call sites only.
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
  /**
   * Flat dark hero fills (Heal item heroes — no paisley).
   * Sampled from each colour’s `paisley-dark` tile tone, lifted slightly
   * so the hue still reads without the pattern (consciously-heal-item-hero-flat).
   */
  heroDark: string;
  /** ~60% stop — a little lighter than heroDark. */
  heroDarkMid: string;
  /** Right edge — lighter again, still clearly dark. */
  heroDarkLift: string;
};

/** Card fills: nudged lighter than the v2 pack (deep + pattern unchanged). */
export const LIFE_AREA_COLORS: Record<LifeAreaColorId, LifeAreaColorToken> = {
  mist: {
    id: "mist",
    label: "Mist",
    light: "#E0E8F2",
    lightDeep: "#D2DEEA",
    lightLift: "#EBF1F7",
    deep: "#3D5A73",
    pattern: "#9BB0C4",
    heroDark: "#232B3B",
    heroDarkMid: "#2A3345",
    heroDarkLift: "#333C51",
  },
  sage: {
    id: "sage",
    label: "Sage",
    light: "#E1EAE2",
    lightDeep: "#D2E0D4",
    lightLift: "#ECF3ED",
    deep: "#3F5C45",
    pattern: "#9BB4A0",
    heroDark: "#223A21",
    heroDarkMid: "#2A4528",
    heroDarkLift: "#325130",
  },
  blush: {
    id: "blush",
    label: "Blush",
    light: "#F0E2E4",
    lightDeep: "#E6D5D8",
    lightLift: "#F6EEF0",
    deep: "#6B454C",
    pattern: "#C4A0A6",
    heroDark: "#442923",
    heroDarkMid: "#50302A",
    heroDarkLift: "#5C3932",
  },
  lavender: {
    id: "lavender",
    label: "Lavender",
    light: "#E7E1F0",
    lightDeep: "#DBD4E8",
    lightLift: "#F1EDF6",
    deep: "#5A4A72",
    pattern: "#B0A3C4",
    heroDark: "#352B43",
    heroDarkMid: "#3E334D",
    heroDarkLift: "#483C58",
  },
  clay: {
    id: "clay",
    label: "Clay",
    light: "#F0E2D8",
    lightDeep: "#E6D5C6",
    lightLift: "#F6EEE6",
    deep: "#6B4E3A",
    pattern: "#C4A890",
    heroDark: "#442A1F",
    heroDarkMid: "#503225",
    heroDarkLift: "#5D3B2C",
  },
  teal: {
    id: "teal",
    label: "Teal",
    light: "#DCEAE8",
    lightDeep: "#CBDED9",
    lightLift: "#E8F2F0",
    deep: "#3A5F5A",
    pattern: "#92B4AE",
    heroDark: "#1A3B39",
    heroDarkMid: "#204745",
    heroDarkLift: "#275452",
  },
  butter: {
    id: "butter",
    label: "Butter",
    light: "#F2EBD8",
    lightDeep: "#E9DFC6",
    lightLift: "#F7F3E6",
    deep: "#6B5C32",
    pattern: "#C4B888",
    heroDark: "#3C3419",
    heroDarkMid: "#483E1F",
    heroDarkLift: "#564A25",
  },
  stone: {
    id: "stone",
    label: "Stone",
    light: "#E7E3DE",
    lightDeep: "#DCD6CF",
    lightLift: "#F0EDE9",
    deep: "#5A554E",
    pattern: "#B0AAA2",
    heroDark: "#35332A",
    heroDarkMid: "#3F3C32",
    heroDarkLift: "#4B473B",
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

/**
 * @deprecated Light pastel card fill — retired by consciously-lifeareas-dark-palette.
 * Prefer white cards + deep colour circle / heroDark heroes.
 */
export function lifeAreaCardGradient(
  id: LifeAreaColorId | string | null | undefined,
): string {
  const c = lifeAreaColorToken(id);
  return `linear-gradient(90deg, ${c.lightDeep} 0%, ${c.light} 55%, ${c.lightLift} 100%)`;
}

/**
 * Flat dark Heal item hero gradient (no paisley).
 * Same horizontal treatment as light cards: left → ~60% mid → right lift.
 */
export function lifeAreaHeroFlatGradient(
  id: LifeAreaColorId | string | null | undefined,
): string {
  const c = lifeAreaColorToken(id);
  return `linear-gradient(90deg, ${c.heroDark} 0%, ${c.heroDarkMid} 60%, ${c.heroDarkLift} 100%)`;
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
