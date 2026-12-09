/**
 * Manifest overview “Next step” + quiet “for now” lines
 * (consciously-manifest-getting-started).
 */

import { loadIdeateManifestoStore } from "@/lib/ideate-manifesto";
import { loadIdeateReflectionQuestionsStore } from "@/lib/ideate-reflection-questions";
import { loadIdeateValuesStore } from "@/lib/ideate-values";
import { loadIdeateStore } from "@/lib/plan-ideate-store";

export type ManifestNextStepId =
  | "life_area"
  | "values"
  | "foundations"
  | "manifesto";

export type ManifestNextStep = {
  id: ManifestNextStepId;
  title: string;
  feeds: string;
  /** Deep link / query. Callers may also open modals for life_area. */
  href: string;
};

export type ManifestFilledBits = {
  lifeAreas: boolean;
  values: boolean;
  foundations: boolean;
  manifesto: boolean;
};

export function loadManifestFilledBits(): ManifestFilledBits {
  const dreams = loadIdeateStore().dreams.filter((d) => !d.completedAt);
  const values = loadIdeateValuesStore().values.filter((v) => v.text.trim());
  const foundations = loadIdeateReflectionQuestionsStore().questions.filter(
    (q) => q.text.trim() && q.answer.trim(),
  );
  const manifesto = Boolean(loadIdeateManifestoStore().text.trim());
  return {
    lifeAreas: dreams.length > 0,
    values: values.length > 0,
    foundations: foundations.length > 0,
    manifesto,
  };
}

/** First incomplete setup step, or null when all four are done. */
export function manifestNextStep(
  bits = loadManifestFilledBits(),
): ManifestNextStep | null {
  if (!bits.lifeAreas) {
    return {
      id: "life_area",
      title: "Add your first life area",
      feeds: "Your story, vision board and affirmations are built from these",
      href: "/manifest?new=1",
    };
  }
  if (!bits.values) {
    return {
      id: "values",
      title: "Add your values",
      feeds: "Shapes your story and affirmations",
      href: "/manifest#manifest-foundations-mobile-heading",
    };
  }
  if (!bits.foundations) {
    return {
      id: "foundations",
      title: "Add your foundations",
      feeds: "Makes your affirmations more personal",
      href: "/manifest#manifest-foundations-mobile-heading",
    };
  }
  if (!bits.manifesto) {
    return {
      id: "manifesto",
      title: "Write your manifesto",
      feeds: "Shapes your story and affirmations",
      href: "/manifest?write=1",
    };
  }
  return null;
}

function joinMissing(parts: string[]): string {
  if (parts.length === 0) return "";
  if (parts.length === 1) return parts[0]!;
  if (parts.length === 2) return `${parts[0]} and ${parts[1]}`;
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

/**
 * Affirmations list banner. Null once foundations, manifesto and life areas
 * are all present. "Foundations" here means values and/or answered questions.
 */
export function affirmationsForNowLine(
  bits = loadManifestFilledBits(),
): { text: string; href: string } | null {
  const hasFoundationsSection = bits.values || bits.foundations;
  const nothing =
    !bits.lifeAreas && !hasFoundationsSection && !bits.manifesto;

  const firstHref = !bits.lifeAreas
    ? "/manifest?new=1"
    : !hasFoundationsSection
      ? "/manifest#manifest-foundations-mobile-heading"
      : "/manifest?write=1";

  if (nothing) {
    return {
      text: "These are general for now. Fill in your foundations, manifesto and life areas to make them about you.",
      href: firstHref,
    };
  }

  const packMissing: string[] = [];
  if (!hasFoundationsSection) packMissing.push("foundations");
  if (!bits.manifesto) packMissing.push("manifesto");
  if (!bits.lifeAreas) packMissing.push("life areas");
  if (packMissing.length === 0) return null;

  return {
    text: `Add your ${joinMissing(packMissing)} to make these more about you.`,
    href: firstHref,
  };
}

/** Story page banner when there are no life areas (and manifesto/values can feed it). */
export function storyForNowLine(
  bits = loadManifestFilledBits(),
): { text: string; href: string } | null {
  if (bits.lifeAreas) return null;
  if (!bits.manifesto && !bits.values) return null;
  return {
    text: "Written from your manifesto for now. Add life areas to make it more specific.",
    href: "/manifest?new=1",
  };
}

/** Vision board banner when there are no life areas (and manifesto can feed it). */
export function visionBoardForNowLine(
  bits = loadManifestFilledBits(),
): { text: string; href: string } | null {
  if (bits.lifeAreas) return null;
  if (!bits.manifesto) return null;
  return {
    text: "Made from your manifesto for now. Add life areas to get a picture for each one.",
    href: "/manifest?new=1",
  };
}
