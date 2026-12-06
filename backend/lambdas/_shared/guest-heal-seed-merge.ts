/**
 * Merge guest-heal-seed-additions.json into the base guest Heal seed
 * (consciously-heal-small-wins-seed).
 * Place check-in history: guest-heal-checkins.json (consciously-guest-heal-checkins).
 */

import { readFileSync } from "fs";
import { join } from "path";
import type { GuestHealSeedFile } from "./guest-heal-seed-convert";

type DestSeed = {
  life_area?: string;
  tracker_item?: string;
};

type StepSeed = {
  text: string;
  when?: string;
  done_days_ago?: number | null;
  destination?: DestSeed;
};

type AdditionsFile = {
  journal_links?: Record<
    string,
    {
      linked?: string;
      might_be_related?: Array<{ days_ago: number; title: string }>;
    }
  >;
  next_steps?: Record<
    string,
    {
      default_destination?: DestSeed;
      steps?: StepSeed[];
    }
  >;
  hard_day_letters?: Record<
    string,
    {
      written_by: "user" | "ai";
      written_days_ago: number;
      text: string;
    } | null
  >;
  new_items?: Array<Record<string, unknown>>;
  small_wins?: Record<
    string,
    Array<{ text: string; days_ago: number }> | undefined
  > & { _about?: string };
};

function resolveGuestDataFile(name: string): string {
  const candidates = [
    join(__dirname, "guest-data", name),
    join(__dirname, "../../guest-data", name),
  ];
  for (const p of candidates) {
    try {
      readFileSync(p, "utf8");
      return p;
    } catch {
      /* try next */
    }
  }
  return candidates[0]!;
}

export function loadGuestHealSeedAdditions(): AdditionsFile | null {
  try {
    const path = resolveGuestDataFile("guest-heal-seed-additions.json");
    return JSON.parse(readFileSync(path, "utf8")) as AdditionsFile;
  } catch {
    return null;
  }
}

function mapWhen(raw?: string): "this_week" | "this_month" {
  const s = (raw || "").toLowerCase();
  if (s.includes("week")) return "this_week";
  return "this_month";
}

/** Keep life_area only; ignore tracker_item (steps-tracker-fix-v2). */
function lifeAreaOnlyDest(d: DestSeed | null | undefined): DestSeed | null {
  if (!d) return null;
  if (!d.life_area) return null;
  // Was: also pass through tracker_item.
  return { life_area: d.life_area };
}

/** Flatten nested next_steps object → array shape convert already understands (+ extras). */
function flattenNextSteps(
  nested: {
    default_destination?: DestSeed;
    steps?: StepSeed[];
  } | undefined,
): {
  steps: Array<Record<string, unknown>>;
  default_destination?: DestSeed;
} {
  if (!nested) return { steps: [] };
  const default_destination =
    lifeAreaOnlyDest(nested.default_destination) ?? undefined;
  return {
    default_destination,
    steps: (nested.steps ?? []).map((s) => ({
      text: s.text,
      when: mapWhen(s.when),
      done_days_ago: s.done_days_ago ?? null,
      destination: lifeAreaOnlyDest(s.destination),
    })),
  };
}

/**
 * Apply additions onto a loaded guest-heal-seed.json object (mutates + returns).
 */
export function applyGuestHealSeedAdditions(
  seed: GuestHealSeedFile,
  additions: AdditionsFile,
): GuestHealSeedFile {
  const items = [...(seed.heal_items ?? [])];
  const byId = new Map(items.map((h) => [h.id, h] as const));

  // --- next_steps replacements ---
  for (const [itemId, block] of Object.entries(additions.next_steps ?? {})) {
    const item = byId.get(itemId) as Record<string, unknown> | undefined;
    if (!item) continue;
    const flat = flattenNextSteps(block);
    item.next_steps = flat.steps;
    if (flat.default_destination) {
      item.default_destination = flat.default_destination;
    }
  }

  // --- hard day letters ---
  for (const [itemId, letter] of Object.entries(
    additions.hard_day_letters ?? {},
  )) {
    const item = byId.get(itemId) as Record<string, unknown> | undefined;
    if (!item) continue;
    if (!letter) {
      item.hard_day_letter = null;
      continue;
    }
    item.hard_day_letter = {
      written_by: letter.written_by,
      written_days_ago: letter.written_days_ago,
      text: letter.text,
    };
  }

  // --- journal theme keys + might_be_related notes for convert ---
  const themeByItem: Record<string, string> = {
    "heal-jamie": "jamie",
    "heal-notgood": "not good enough",
    "heal-dad": "dad",
    "heal-priya": "priya",
    "heal-kiln": "kiln",
  };
  for (const [itemId, theme] of Object.entries(themeByItem)) {
    const item = byId.get(itemId) as Record<string, unknown> | undefined;
    if (item) item.journal_theme_key = theme;
  }

  // Collect theme patches for might_be_related + kiln came-up-again
  const themePatches: Array<{
    days_ago: number;
    title: string;
    theme: string;
  }> = [];
  for (const [itemId, block] of Object.entries(additions.journal_links ?? {})) {
    const theme = themeByItem[itemId];
    if (!theme) continue;
    for (const row of block.might_be_related ?? []) {
      themePatches.push({
        days_ago: row.days_ago,
        title: row.title,
        theme,
      });
    }
  }

  // --- new resting items ---
  for (const raw of additions.new_items ?? []) {
    const id = String(raw.id || "");
    if (!id || byId.has(id)) continue;
    const nested = raw.next_steps as
      | { default_destination?: DestSeed; steps?: StepSeed[] }
      | undefined;
    const flat = flattenNextSteps(nested);
    const theme =
      themeByItem[id] ||
      String(raw.title || "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, " ")
        .trim();
    const item: Record<string, unknown> = {
      id,
      title: raw.title,
      kind: raw.kind,
      when_label: raw.when_label,
      created_days_ago: raw.created_days_ago,
      sensitive: raw.sensitive === true,
      status: "resting",
      rested_days_ago: raw.rested_days_ago,
      line_to_keep: raw.line_to_keep ?? null,
      what_you_said: raw.what_you_said,
      thought: raw.thought,
      mood: raw.mood,
      feelings_to_find_again: raw.feelings_to_find_again,
      found_again_in: raw.found_again_in,
      next_steps: flat.steps,
      default_destination: flat.default_destination,
      talk_it_through: raw.talk_it_through,
      journal_theme_key: theme,
    };
    items.push(item as GuestHealSeedFile["heal_items"][number]);
    byId.set(id, item as GuestHealSeedFile["heal_items"][number]);

    const journals = Array.isArray(raw.new_journal_entries)
      ? (raw.new_journal_entries as Array<Record<string, unknown>>)
      : [];
    seed.journal_entries_add = [
      ...(seed.journal_entries_add ?? []),
      ...journals.map((e, i) => ({
        id: `entry-${id}-${i}`,
        days_ago: Number(e.days_ago) || 0,
        time: typeof e.time === "string" ? e.time : "20:00",
        mood: typeof e.mood === "string" ? e.mood : undefined,
        title: typeof e.title === "string" ? e.title : "",
        body: typeof e.body === "string" ? e.body : "",
        life_areas: Array.isArray(e.life_areas)
          ? (e.life_areas as string[])
          : [],
        heal: Array.isArray(e.heal) ? (e.heal as string[]) : [],
        expected_themes: [theme],
      })),
    ];

    const matches = Array.isArray(raw.theme_matches_since_resting)
      ? (raw.theme_matches_since_resting as Array<{
          days_ago: number;
          title: string;
        }>)
      : [];
    for (const m of matches) {
      themePatches.push({
        days_ago: m.days_ago,
        title: m.title,
        theme,
      });
    }
  }

  // --- small wins (user-added only) ---
  for (const [itemId, wins] of Object.entries(additions.small_wins ?? {})) {
    if (itemId.startsWith("_") || !Array.isArray(wins)) continue;
    const item = byId.get(itemId) as Record<string, unknown> | undefined;
    if (!item) continue;
    item.small_wins = wins;
  }

  seed.heal_items = items;
  (seed as GuestHealSeedFile & { _theme_patches?: typeof themePatches })._theme_patches =
    themePatches;
  return seed;
}

type PlaceCheckinSeed = {
  days_ago: number;
  answers: Record<string, string>;
  note?: string | null;
};

type PlaceSeed = {
  text: string;
  kind: "have" | "try" | string;
  checkins?: PlaceCheckinSeed[];
};

type GuestHealCheckinsFile = Record<
  string,
  { found_again_in?: PlaceSeed[]; _expect?: string } | string | undefined
>;

export function loadGuestHealCheckins(): GuestHealCheckinsFile | null {
  try {
    const path = resolveGuestDataFile("guest-heal-checkins.json");
    return JSON.parse(readFileSync(path, "utf8")) as GuestHealCheckinsFile;
  } catch {
    return null;
  }
}

/**
 * Replace / add place check-ins from guest-heal-checkins.json.
 * Feeling states are left alone (mismatch on Me and Jamie is deliberate).
 */
export function applyGuestHealCheckins(
  seed: GuestHealSeedFile,
  checkinsFile: GuestHealCheckinsFile,
): GuestHealSeedFile {
  const items = [...(seed.heal_items ?? [])];
  const byId = new Map(items.map((h) => [h.id, h] as const));

  for (const [itemId, block] of Object.entries(checkinsFile)) {
    if (itemId.startsWith("_") || !block || typeof block !== "object") continue;
    const item = byId.get(itemId) as
      | (GuestHealSeedFile["heal_items"][number] & {
          found_again_in?: PlaceSeed[];
        })
      | undefined;
    if (!item) continue;
    const overlay = Array.isArray(block.found_again_in)
      ? block.found_again_in
      : [];
    if (!overlay.length) continue;

    const existing = [...(item.found_again_in ?? [])];
    const byText = new Map(
      existing.map((p) => [p.text.trim().toLowerCase(), p] as const),
    );

    for (const place of overlay) {
      const key = place.text.trim().toLowerCase();
      if (!key) continue;
      const next: PlaceSeed = {
        text: place.text,
        kind: place.kind === "try" ? "try" : "have",
        checkins: Array.isArray(place.checkins) ? place.checkins : [],
      };
      const prev = byText.get(key);
      if (prev) {
        const idx = existing.indexOf(prev);
        if (idx >= 0) existing[idx] = next;
        byText.set(key, next);
      } else {
        existing.push(next);
        byText.set(key, next);
      }
    }

    item.found_again_in = existing;
  }

  seed.heal_items = items;
  return seed;
}

type FindingAgainAdd = {
  text: string;
  status?: string;
  done_days_ago?: number;
  checkins?: PlaceCheckinSeed[];
};

type GuestHealFindingAgainFile = Record<
  string,
  { add_entries?: FindingAgainAdd[]; _about?: string } | string | undefined
>;

export function loadGuestHealFindingAgain(): GuestHealFindingAgainFile | null {
  try {
    const path = resolveGuestDataFile("guest-heal-finding-again.json");
    return JSON.parse(readFileSync(path, "utf8")) as GuestHealFindingAgainFile;
  } catch {
    return null;
  }
}

/**
 * Append Didn't work / extra finding entries onto found_again_in
 * (consciously-heal-finding-again).
 */
export function applyGuestHealFindingAgain(
  seed: GuestHealSeedFile,
  file: GuestHealFindingAgainFile,
): GuestHealSeedFile {
  const items = [...(seed.heal_items ?? [])];
  const byId = new Map(items.map((h) => [h.id, h] as const));

  for (const [itemId, block] of Object.entries(file)) {
    if (itemId.startsWith("_") || !block || typeof block !== "object") continue;
    const item = byId.get(itemId) as
      | (GuestHealSeedFile["heal_items"][number] & {
          found_again_in?: PlaceSeed[];
        })
      | undefined;
    if (!item) continue;
    const adds = Array.isArray(block.add_entries) ? block.add_entries : [];
    if (!adds.length) continue;
    const existing = [...(item.found_again_in ?? [])];
    for (const row of adds) {
      const text = (row.text || "").trim();
      if (!text) continue;
      if (
        existing.some((p) => p.text.trim().toLowerCase() === text.toLowerCase())
      ) {
        continue;
      }
      existing.push({
        text,
        kind: "have",
        checkins: Array.isArray(row.checkins) ? row.checkins : [],
      });
    }
    item.found_again_in = existing;
  }

  seed.heal_items = items;
  return seed;
}
