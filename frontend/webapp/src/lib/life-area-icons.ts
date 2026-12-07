/**
 * Life area icons (consciously-lifeareas-dark-palette).
 * Lucide set + title heuristic for create / seed.
 */

import type { LucideIcon } from "lucide-react";
import {
  Briefcase,
  Dumbbell,
  Heart,
  Home,
  Leaf,
  Palette,
  Sparkles,
  Star,
  Users,
  Wallet,
} from "lucide-react";

export const LIFE_AREA_ICON_IDS = [
  "briefcase",
  "dumbbell",
  "users",
  "home",
  "heart",
  "palette",
  "wallet",
  "leaf",
  "star",
  "sparkles",
] as const;

export type LifeAreaIconId = (typeof LIFE_AREA_ICON_IDS)[number];

const ICONS: Record<LifeAreaIconId, LucideIcon> = {
  briefcase: Briefcase,
  dumbbell: Dumbbell,
  users: Users,
  home: Home,
  heart: Heart,
  palette: Palette,
  wallet: Wallet,
  leaf: Leaf,
  star: Star,
  sparkles: Sparkles,
};

export const LIFE_AREA_ICON_LIST: {
  id: LifeAreaIconId;
  label: string;
  Icon: LucideIcon;
}[] = [
  { id: "briefcase", label: "Work", Icon: Briefcase },
  { id: "dumbbell", label: "Health", Icon: Dumbbell },
  { id: "users", label: "People", Icon: Users },
  { id: "home", label: "Home", Icon: Home },
  { id: "heart", label: "Heart", Icon: Heart },
  { id: "palette", label: "Craft", Icon: Palette },
  { id: "wallet", label: "Money", Icon: Wallet },
  { id: "leaf", label: "Growth", Icon: Leaf },
  { id: "star", label: "Focus", Icon: Star },
  { id: "sparkles", label: "Vision", Icon: Sparkles },
];

export function isLifeAreaIconId(raw: unknown): raw is LifeAreaIconId {
  return (
    typeof raw === "string" &&
    (LIFE_AREA_ICON_IDS as readonly string[]).includes(raw)
  );
}

export function lifeAreaIconComponent(
  id: LifeAreaIconId | string | null | undefined,
): LucideIcon {
  if (isLifeAreaIconId(id)) return ICONS[id];
  return Sparkles;
}

/** Pick once from title keywords (create + seed). */
export function suggestLifeAreaIconId(
  title: string | null | undefined,
): LifeAreaIconId {
  const t = (title ?? "").trim().toLowerCase();
  if (!t) return "sparkles";
  if (
    /\b(business|work|career|job|studio|company|shop|retail)\b/.test(t)
  ) {
    return "briefcase";
  }
  if (/\b(health|fitness|gym|sleep|body|train)\b/.test(t)) {
    return "dumbbell";
  }
  if (
    /\b(relationship|friend|family|partner|love|people)\b/.test(t)
  ) {
    return "users";
  }
  if (/\b(home|house|flat|apartment|room)\b/.test(t)) return "home";
  if (/\b(money|finance|wealth|income|bank)\b/.test(t)) return "wallet";
  if (/\b(art|craft|ceram|creat|design|music)\b/.test(t)) {
    return "palette";
  }
  if (/\b(nature|garden|green|grow)\b/.test(t)) return "leaf";
  if (/\b(heart|care|wellbeing|well-being)\b/.test(t)) return "heart";
  return "sparkles";
}

export function normalizeLifeAreaIconId(
  raw: unknown,
  titleFallback?: string | null,
): LifeAreaIconId {
  if (isLifeAreaIconId(raw)) return raw;
  return suggestLifeAreaIconId(titleFallback);
}
