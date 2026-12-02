import {
  CloudRain,
  Heart,
  HeartCrack,
  HelpCircle,
  KeyRound,
  Leaf,
  Lock,
  MessageCircle,
  Repeat,
} from "lucide-react";
import type { HealItem } from "@/lib/heal-store";

/** Type glyph for Heal — never a first-letter circle. Distinct per kind. */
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
  if (type === "grief") return <CloudRain {...props} />;
  if (type === "resentment") return <Heart {...props} />;
  if (type === "shame") return <Lock {...props} />;
  if (type === "belief" || type === "fear") return <KeyRound {...props} />;
  if (type === "recurring_thought") return <MessageCircle {...props} />;
  if (type === "pattern") return <Repeat {...props} />;
  return <HelpCircle {...props} />;
}
