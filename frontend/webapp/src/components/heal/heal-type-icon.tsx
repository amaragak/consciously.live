import {
  Circle,
  CloudRain,
  Cross,
  Heart,
  HeartCrack,
  KeyRound,
  Leaf,
  Lock,
  MessageCircle,
  Repeat,
  ShieldAlert,
  ShieldOff,
  Sprout,
  Wind,
} from "lucide-react";
import type { HealItem } from "@/lib/heal-store";

/** Type glyph for Heal — never a first-letter circle or question mark. */
export function HealTypeIcon({
  type,
  size = 14,
}: {
  type: HealItem["type"];
  size?: number;
}) {
  const props = {
    "aria-hidden": true as const,
    strokeWidth: 1.8 as const,
    style: { width: size, height: size },
  };
  if (type === "regret") return <Leaf {...props} />;
  if (type === "heartbreak") return <HeartCrack {...props} />;
  if (type === "grief" || type === "loss") return <CloudRain {...props} />;
  if (type === "resentment") return <Heart {...props} />;
  if (type === "shame") return <Lock {...props} />;
  if (type === "self_doubt") return <Sprout {...props} />;
  if (type === "worry") return <Wind {...props} />;
  if (type === "belief" || type === "fear") return <KeyRound {...props} />;
  if (type === "recurring_thought") return <MessageCircle {...props} />;
  if (type === "pattern") return <Repeat {...props} />;
  if (type === "assault") return <ShieldAlert {...props} />;
  if (type === "abuse") return <ShieldOff {...props} />;
  if (type === "illness") return <Cross {...props} />;
  // Kindless (was HelpCircle / "Other") — one neutral icon for every empty kind.
  return <Circle {...props} />;
}
